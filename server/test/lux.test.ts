import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import { GameRoom } from '../src/gameRoom.js';
import lux from '../src/config/lux.json' with {type:'json'};
import { executeCast } from '../src/skills.js';
import { DT, BRIDGE_TOP } from '../src/constants.js';
import { abilitySnapshot } from '../src/heroRuntime.js';
import { applyDamage } from '../src/combat.js';
import { getSkillGeometry,type ChampionId } from '../src/champions.js';
import type { PlayerEntity } from '../src/types.js';
import { luxKit } from '../src/luxSkills.js';

function player(room: GameRoom, id: ChampionId, team: 'blue'|'red', x: number, y=560): PlayerEntity {
  const ws = { readyState: 1, send() {} } as unknown as WebSocket;
  const pid = room.handleConnect(ws);
  room.handleMessage(pid, JSON.stringify({type:'join',username:id,championId:id,team}));
  const p = room.players.get(pid)!;
  assert.equal(p.championId, id);
  p.level=6;
  p.ranks={Q:1,W:1,E:1,R:1};
  p.mp=1000;
  p.x=x;p.y=y;
  return p;
}

function step(room: GameRoom, duration: number): void {
  for(let i=0;i<Math.ceil(duration/DT);i++)room.step(DT);
}

test('Lux Q hits only the first two opponents in path order and roots them; AA consumes one mark', () => {
  const room=new GameRoom(),p=player(room,'lux','blue',3000);
  const third=player(room,'vayne','red',3350);
  const second=player(room,'vayne','red',3240);
  const first=player(room,'vayne','red',3130);
  assert.ok(executeCast(room,p,'Q',3500,560));
  room.handleMessage(p.id,JSON.stringify({type:'stop'})); // isolate mark mechanic, cancel auto follow
  step(room,.65);
  assert.ok(first.rootRemaining>0);assert.ok(second.rootRemaining>0);
  assert.equal(third.rootRemaining,0);
  assert.ok(p.heroMarks.has(first.id));
  assert.ok(p.heroMarks.has(second.id));
  assert.ok(!p.heroMarks.has(third.id));
  const hp=first.hp;
  luxKit.onAttack?.(room,p,first)?.onHit?.(first);
  assert.ok(first.hp<hp);
  assert.ok(!p.heroMarks.has(first.id));
  const after=first.hp;
  luxKit.onAttack?.(room,p,first)?.onHit?.(first);
  assert.equal(first.hp,after);
});

test('Lux W shields allies in each direction without shielding an opponent', () => {
  const room=new GameRoom(),p=player(room,'lux','blue',3000);
  const ally=player(room,'vayne','blue',3180);
  const enemy=player(room,'vayne','red',3200);
  const expected=lux.skills.W.params.shield[0]*2;
  assert.ok(executeCast(room,p,'W',3400,560));
  const w=lux.skills.W.params;
  const total=(u:PlayerEntity)=>u.shields.reduce((a,b)=>a+b.amount,0);
  assert.equal(total(p),w.shield[0]);
  step(room,.27);
  assert.equal(total(ally),w.shield[0]);
  assert.equal(total(p),w.shield[0]);
  step(room,.83);
  assert.equal(ally.shields.reduce((a,b)=>a+b.amount,0),expected);
  assert.equal(p.shields.reduce((a,b)=>a+b.amount,0),expected);
  assert.equal(enemy.shields.length,0);
});

test('Lux E slows in its zone; recast detonates without paying twice, excludes distant enemies', () => {
  const room=new GameRoom(),p=player(room,'lux','blue',3000);
  const inside=player(room,'vayne','red',3250),outside=player(room,'vayne','red',3500);
  assert.ok(executeCast(room,p,'E',3250,560));
  const e=lux.skills.E.params;
  const hpBefore=inside.hp;
  const mpBefore=p.mp, cdBefore=p.cooldowns.E;
  assert.equal(abilitySnapshot(room,'blue').zones.length,0);
  const shot=abilitySnapshot(room,'blue').projectiles.find(s=>s.visual==='lux_e_flight');
  assert.ok(shot);assert.equal(shot.x,p.x);
  assert.equal(luxKit.skillState?.(p,'E').waitingConsume,undefined);
  assert.ok(!executeCast(room,p,'E',3250,560));
  assert.equal(p.mp,mpBefore);assert.equal(p.cooldowns.E,cdBefore);
  step(room,.15);
  const flying=abilitySnapshot(room,'blue').projectiles.find(s=>s.visual==='lux_e_flight');
  assert.ok(flying && flying.x>p.x && flying.x<3250);
  assert.equal(inside.slowRemaining,0);assert.ok(inside.hp>=hpBefore);
  assert.ok(!executeCast(room,p,'E',3250,560));
  step(room,250/e.missileSpeed);
  assert.equal(abilitySnapshot(room,'blue').projectiles.filter(s=>s.visual==='lux_e_flight').length,0);
  const zone=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='lux_e');
  assert.ok(zone);assert.ok(Math.abs(zone.x-3250)<.01);
  assert.equal(luxKit.skillState?.(p,'E').waitingConsume,true);
  assert.ok(inside.slowRemaining>0);assert.equal(outside.slowRemaining,0);
  const before=inside.hp, outsideBefore=outside.hp, mp=p.mp, cd=p.cooldowns.E;
  assert.ok(executeCast(room,p,'E',3000,560));
  assert.ok(inside.hp<before);assert.equal(outside.hp,outsideBefore);
  assert.equal(p.mp,mp);assert.equal(p.cooldowns.E,cd);
  assert.ok(!executeCast(room,p,'E',3250,560));
  assert.ok(p.heroMarks.has(inside.id));
});

test('Lux E automatically detonates at expiry and R damages only after telegraph delay', () => {
  const room=new GameRoom(),p=player(room,'lux','blue',3000);
  const inside=player(room,'vayne','red',3250);
  const offAxis=player(room,'vayne','red',3250,700);
  assert.ok(executeCast(room,p,'E',3250,560));
  step(room,lux.skills.E.params.duration+250/lux.skills.E.params.missileSpeed+.1);
  assert.ok(p.heroMarks.has(inside.id));
  const hp=inside.hp, offHP=offAxis.hp;
  assert.ok(executeCast(room,p,'R',3650,560));
  step(room,.3);
  assert.ok(inside.hp>=hp);
  step(room,lux.skills.R.params.castSeconds);
  assert.ok(inside.hp<hp);
  assert.ok(offAxis.hp>=offHP);
  assert.ok(p.heroMarks.has(inside.id));
});


test('Lux W follows moving caster and grants allies one shield each way across a changing return path', () => {
  const room=new GameRoom(),p=player(room,'lux','blue',3000);
  const ally=player(room,'vayne','blue',3100);
  const returnOnly=player(room,'vayne','blue',3150,660);
  const total=(u:PlayerEntity)=>u.shields.reduce((a,b)=>a+b.amount,0);
  const shield=lux.skills.W.params.shield[0];
  assert.ok(executeCast(room,p,'W',3500,560));
  // Move perpendicular to the cast, well away from the original start.
  room.handleMessage(p.id,JSON.stringify({type:'move',x:3000,y:890}));
  step(room,.25);
  assert.ok(p.y>560);
  assert.equal(total(ally),shield);
  assert.equal(total(p),shield);
  step(room,1.0);
  // Outgoing-only ally stays near the original caster; the returning
  // path crosses the other ally even at the configured lower walk speed.
  assert.ok(p.y>560+p.stats.ms*.8);
  assert.equal(total(p),shield*2);
  assert.equal(total(ally),shield);
  assert.equal(total(returnOnly),shield);
  assert.equal(abilitySnapshot(room,'blue').projectiles.filter(s=>s.visual==='lux_w_return').length,0);
});

test('Lux W and E stop when caster dies; delayed E never explodes or marks after death', () => {
  const room=new GameRoom(),p=player(room,'lux','blue',3000);
  const ally=player(room,'vayne','blue',3380);
  const enemy=player(room,'vayne','red',3350);
  const initial=enemy.hp;
  assert.ok(executeCast(room,p,'W',3400,560));
  assert.ok(executeCast(room,p,'E',3350,560));
  step(room,.1);
  applyDamage(room,enemy,p,100000,'true','skill');
  assert.equal(p.alive,false);
  step(room,1.0);
  assert.equal(ally.shields.length,0);
  assert.ok(enemy.hp>=initial);
  assert.equal(p.heroMarks.size,0);
  const snapshot=abilitySnapshot(room,'blue');
  assert.equal(snapshot.projectiles.filter(s=>s.visual?.startsWith('lux_')).length,0);
  assert.equal(snapshot.zones.filter(z=>z.visual==='lux_e').length,0);
});

test('Lux E lands at actual wall stop and disappears without damage if caster dies after landing', () => {
  const room=new GameRoom(),p=player(room,'lux','blue',3000,BRIDGE_TOP+90);
  const enemy=player(room,'vayne','red',3000,BRIDGE_TOP+50);
  assert.ok(executeCast(room,p,'E',3000,BRIDGE_TOP-250));
  step(room,.3);
  const zone=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='lux_e');
  assert.ok(zone);
  assert.ok(Math.abs(zone.y-(BRIDGE_TOP+lux.skills.E.params.missileRadius))<.01);
  assert.ok(enemy.slowRemaining>0);
  const hp=enemy.hp;
  applyDamage(room,enemy,p,100000,'true','skill');
  step(room,.2);
  assert.equal(abilitySnapshot(room,'blue').zones.filter(z=>z.visual==='lux_e').length,0);
  assert.ok(enemy.hp>=hp);
  assert.equal(p.heroMarks.size,0);
});

test('Lux W reaches a caster hugging the bridge edge after turning at a wall', () => {
  const room=new GameRoom(),p=player(room,'lux','blue',3000,BRIDGE_TOP+80);
  assert.ok(executeCast(room,p,'W',3400,BRIDGE_TOP-20));
  // Simulate a displacement all the way to the legal movement edge.
  p.y=BRIDGE_TOP+p.radius;
  step(room,1.3);
  assert.ok(p.y <= BRIDGE_TOP+p.radius+.1);
  assert.equal(p.shields.reduce((a,b)=>a+b.amount,0),lux.skills.W.params.shield[0]*2);
});

test('Lux E ignores a prior active zone after player reset and casts a new projectile', () => {
  const room=new GameRoom(),p=player(room,'lux','blue',3000);
  const enemy=player(room,'vayne','red',3250);
  assert.ok(executeCast(room,p,'E',3250,560));
  step(room,.6);
  assert.ok(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='lux_e'));
  const initial=enemy.hp;
  room.resetPlayerForMatch(p);
  p.x=3000;p.y=560;p.mp=1000;
  // No intervening runtime tick: the old zone must not become a free recast.
  assert.ok(executeCast(room,p,'E',2800,560));
  assert.ok(p.cooldowns.E>0);
  assert.equal(abilitySnapshot(room,'blue').zones.length,0);
  assert.ok(abilitySnapshot(room,'blue').projectiles.some(s=>s.visual==='lux_e_flight'));
  assert.equal(enemy.hp,initial);
  step(room,.5);
  assert.ok(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='lux_e'&&Math.abs(z.x-2800)<.01));
  assert.ok(enemy.hp>=initial);
});

test('Lux R reduces late-game artillery uptime without changing early cooldown or beam damage', () => {
  const room=new GameRoom(),p=player(room,'lux','blue',3000);
  assert.deepEqual(lux.skills.R.params.cd,[80,70,60]);
  assert.deepEqual(lux.skills.R.params.damage,[230,340,450]);
  p.level=18;p.ranks.R=3;
  assert.ok(executeCast(room,p,'R',3650,560));
  assert.equal(p.cooldowns.R,60);
  step(room,lux.skills.R.params.castSeconds+.1);
  const before=p.cooldowns.R;
  assert.ok(!executeCast(room,p,'R',3650,560));
  assert.equal(p.cooldowns.R,before);
});


test('Lux R uses doubled range and further 10% narrower hit corridor for the aim, telegraph and impact',()=>{
  const room=new GameRoom(),p=player(room,'lux','blue',2600,560);
  const params=lux.skills.R.params;
  assert.equal(params.range,1300);assert.equal(params.corridorRadius,36.45);
  const geometry=getSkillGeometry('lux','R')!;
  assert.equal(geometry.range,1300);assert.equal(geometry.corridorRadius,36.45);
  const far=player(room,'vayne','red',p.x+1100,560);
  const inside=player(room,'vayne','red',3000,560);
  inside.y=560+params.corridorRadius+inside.radius-1;
  const outside=player(room,'vayne','red',3000,560);
  outside.y=560-params.corridorRadius-outside.radius-1;
  const beyond=player(room,'vayne','red',p.x+params.range+80,560);
  const farHp=far.hp,insideHp=inside.hp,outsideHp=outside.hp,beyondHp=beyond.hp;
  assert.ok(executeCast(room,p,'R',2800,560));
  const guide=room.effects.find(e=>e.visual==='lux_r'&&e.telegraph);
  assert.ok(guide);assert.equal(guide.x2,p.x+1300);assert.equal(guide.y2,p.y);assert.equal(guide.radius,36.45);
  for(let i=0;i<Math.ceil(params.castSeconds/DT)+2;i++)room.step(DT,false);
  const impact=room.effects.find(e=>e.visual==='lux_r'&&!e.telegraph);
  assert.ok(impact);assert.equal(impact.x2,guide.x2);assert.equal(impact.y2,guide.y2);assert.equal(impact.radius,guide.radius);
  assert.ok(far.hp<farHp);assert.ok(inside.hp<insideHp);
  assert.ok(outside.hp>=outsideHp);assert.ok(beyond.hp>=beyondHp);
});
