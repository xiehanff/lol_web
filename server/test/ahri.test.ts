import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import config from '../src/config/ahri.json' with { type: 'json' };
import { ahriKit } from '../src/ahriSkills.js';
import { GameRoom } from '../src/gameRoom.js';
import { applyDamage } from '../src/combat.js';
import { spawnMinionWave, updateProjectiles } from '../src/roomWorld.js';
import { updateAbilityRuntime } from '../src/heroRuntime.js';
import { executeCast } from '../src/skillCasts.js';
import { updatePlayerDash } from '../src/skillDashes.js';
import { BRIDGE_TOP, DT, LANE_Y } from '../src/constants.js';
import type { ChampionId } from '../src/champions.js';
import type { PlayerEntity } from '../src/types.js';

const { P:pConfig, Q:qConfig, W:wConfig, E:eConfig, R:rConfig } = config.skills;
const P=pConfig.params, Q=qConfig.params, W=wConfig.params, E=eConfig.params, R=rConfig.params;

function player(room: GameRoom, id: ChampionId, team: 'blue'|'red'='blue'):PlayerEntity {
  const ws = {readyState:1,send(){}} as unknown as WebSocket;
  const pid = room.handleConnect(ws);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;
  assert.equal(p.championId,id);
  p.level=6;
  p.ranks={Q:1,W:1,E:1,R:1};
  p.mp=1000;
  p.x=3000;
  p.y=LANE_Y;
  return p;
}

function advanceAbilities(room:GameRoom,seconds:number,p?:PlayerEntity) {
  for(let i=0;i<Math.ceil(seconds/DT);i++){
    room.time+=DT;
    if(p)ahriKit.tick!(room,p,DT);
    updateAbilityRuntime(room,DT);
    updateProjectiles(room,DT);
  }
}

function drainDash(room:GameRoom,p:PlayerEntity) {
  for(let i=0;i<100 && p.dash;i++)updatePlayerDash(room,p,DT);
  assert.equal(p.dash,null);
}

const near=(actual:number,expected:number,tolerance=.001)=>
  assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);

test('Ahri passive rewards real minion last hits once, champion kill and recent damaging assist',()=>{
  const room=new GameRoom(),p=player(room,'ahri'),ally=player(room,'vayne');
  for(let i=0;i<3;i++)spawnMinionWave(room);
  const minions=[...room.minions.values()].filter(x=>x.team==='red');
  p.hp=100;
  for(let i=0;i<P.minionStacks;i++){
    const oldHp=p.hp,oldMax=p.stats.maxHp;
    applyDamage(room,p,minions[i],10000,'true','skill');
    const stacks=(i+1)%P.minionStacks;
    assert.equal(ahriKit.passive!(p).stacks,stacks);
    const extra=stacks===0?P.minionBaseHeal+p.stats.maxHp*P.minionHealMaxHpRatio:0;
    near(p.hp,oldHp+Math.max(0,p.stats.maxHp-oldMax)+extra);
  }
  assert.equal(room.effects.filter(e=>e.visual==='ahri_p').length,1,'minion passive heal visual only upon threshold');
  const fresh=player(room,'vayne','red');
  const oldHp=p.hp,oldMax=p.stats.maxHp;
  applyDamage(room,p,fresh,10000,'true','skill');
  const killHeal=p.hp-oldHp-Math.max(0,p.stats.maxHp-oldMax);
  // Nearby XP can level up after the heal callback; the heal uses max HP at its own event.
  assert.ok(killHeal>=P.takedownBaseHeal+oldMax*P.takedownHealMaxHpRatio-.001);
  assert.ok(killHeal<=P.takedownBaseHeal+p.stats.maxHp*P.takedownHealMaxHpRatio+.001);
  const recent=player(room,'vayne','red');
  applyDamage(room,p,recent,10,'true','skill');
  const hpBeforeAssist=p.hp,maxBeforeAssist=p.stats.maxHp;
  applyDamage(room,ally,recent,10000,'true','skill');
  const assistHeal=p.hp-hpBeforeAssist-Math.max(0,p.stats.maxHp-maxBeforeAssist);
  assert.ok(assistHeal>=P.takedownBaseHeal+maxBeforeAssist*P.takedownHealMaxHpRatio-.001);
  assert.ok(assistHeal<=P.takedownBaseHeal+p.stats.maxHp*P.takedownHealMaxHpRatio+.001);
  assert.equal(room.effects.filter(e=>e.visual==='ahri_p').length,3,'kill and assist healing both cue essence');
  const stale=player(room,'vayne','red');
  applyDamage(room,p,stale,10,'true','skill');
  room.time+=P.takedownWindow+.1;
  const staleHp=p.hp,staleMax=p.stats.maxHp;
  applyDamage(room,ally,stale,10000,'true','skill');
  near(p.hp,staleHp+Math.max(0,p.stats.maxHp-staleMax));
  assert.equal(room.effects.filter(e=>e.visual==='ahri_p').length,3,'expired assist cannot emit visual heal');
});

test('Ahri Q pierces targets once outbound (magic) and once returning (true)',()=>{
  const room=new GameRoom(),p=player(room,'ahri'),a=player(room,'vayne','red'),b=player(room,'vayne','red'),off=player(room,'vayne','red');
  a.x=p.x+150;a.y=p.y+a.radius+Q.corridorRadius-1;b.x=p.x+300;off.x=b.x;off.y=p.y+off.radius+Q.corridorRadius+1;
  const hpA=a.hp,hpB=b.hp,hpOff=off.hp;
  const magic=(t:PlayerEntity)=>Q.damage[0]*(1+p.stats.skillAmpPct)*100/(100+t.stats.mr);
  assert.ok(executeCast(room,p,'Q',p.x+Q.range,p.y));
  advanceAbilities(room,Q.range/Q.missileSpeed-.06);
  near(a.hp,hpA-magic(a));
  near(b.hp,hpB-magic(b));
  advanceAbilities(room,Q.range/Q.missileSpeed+Q.range/Q.returnSpeed+.1);
  near(a.hp,hpA-magic(a)-Q.damage[0]);
  near(b.hp,hpB-magic(b)-Q.damage[0]);
  near(off.hp,hpOff);
});

test('Ahri W prioritizes the charmed victim, repeats reduced damage, and accelerates briefly',()=>{
  const room=new GameRoom(),p=player(room,'ahri'),nearTarget=player(room,'vayne','red'),marked=player(room,'vayne','red');
  nearTarget.x=p.x+60;marked.x=p.x+150;
  p.heroTarget=marked.id;p.heroMarks.set(marked.id,room.time+E.charmDuration[0]);
  const hp=marked.hp,nearHp=nearTarget.hp,baseMs=p.stats.ms;
  assert.ok(executeCast(room,p,'W'));
  const stats={...p.stats};
  ahriKit.modifyStats!(p,stats);
  near(stats.ms,baseMs*(1+W.moveSpeedBonusPct));
  advanceAbilities(room,W.fireInterval*W.orbCount+.3,p);
  const expected=W.damage[0]*(1+(W.orbCount-1)*W.repeatDamageRatio)*(1+p.stats.skillAmpPct)*100/(100+marked.stats.mr);
  near(marked.hp,hp-expected);near(nearTarget.hp,nearHp);
  assert.equal(ahriKit.skillState!(p,'W').charges,0);
  advanceAbilities(room,W.moveSpeedDuration,p);
  const expired={...p.stats};
  ahriKit.modifyStats!(p,expired);
  near(expired.ms,baseMs);
});

test('Ahri E charms the first enemy, blocks their cast and truly walks them toward her',()=>{
  const room=new GameRoom(),p=player(room,'ahri'),target=player(room,'vayne','red'),behind=player(room,'vayne','red');
  target.x=p.x+180;target.y=p.y+target.radius+E.corridorRadius-1;behind.x=p.x+300;
  const hp=target.hp,behindHp=behind.hp;
  assert.ok(executeCast(room,p,'E',p.x+E.range,p.y));
  advanceAbilities(room,E.range/E.missileSpeed+.1);
  near(target.hp,hp-E.damage[0]*(1+p.stats.skillAmpPct)*100/(100+target.stats.mr));
  near(behind.hp,behindHp);
  assert.equal(target.charm?.sourceId,p.id);
  near(target.charm!.remaining,E.charmDuration[0]);
  assert.equal(behind.charm,undefined);
  assert.equal(executeCast(room,target,'Q',target.x+100,target.y),false);
  room.handleMessage(target.id,JSON.stringify({type:'move',x:target.x+400,y:target.y}));
  const before=target.x;
  for(let i=0;i<12;i++)room.step(DT);
  assert.ok(target.x<before,'charmed target must move toward Ahri despite user input');
  assert.equal(target.charm?.sourceId,p.id);
  for(let i=0;i<Math.ceil(E.charmDuration[0]/DT);i++)room.step(DT);
  assert.equal(target.charm,undefined);
});

test('Ahri R executes actual directional dashes, sends three distinct bolts, and holds cooldown until window closes',()=>{
  const room=new GameRoom(),p=player(room,'ahri');
  const enemies=Array.from({length:4},()=>player(room,'vayne','red'));
  enemies.forEach((target,index)=>{target.x=p.x+260+index*20;target.y=p.y;});
  const initialX=p.x,mp=p.mp;
  assert.ok(executeCast(room,p,'R',p.x+R.range*2,p.y));
  assert.ok(p.dash);
  near(p.mp,mp-R.mana);
  assert.equal(ahriKit.skillState!(p,'R').charges,R.charges-1);
  drainDash(room,p);
  near(p.x,initialX+R.range);
  const targets=room.projectiles.filter(x=>x.visual==='ahri_r').map(x=>x.targetId);
  assert.equal(targets.length,R.maxTargets);assert.equal(new Set(targets).size,R.maxTargets);
  assert.ok(!targets.includes(enemies[3].id));
  assert.equal(executeCast(room,p,'R',p.x+R.range,p.y),false);
  ahriKit.tick!(room,p,R.recastDelay+.01);
  for(let i=1;i<R.charges;i++){
    assert.ok(executeCast(room,p,'R',p.x+R.range,p.y));
    drainDash(room,p);
    ahriKit.tick!(room,p,R.recastDelay+.01);
  }
  assert.equal(ahriKit.skillState!(p,'R').charges,0);
  near(p.mp,mp-R.mana);
  assert.equal(executeCast(room,p,'R',p.x+R.range,p.y),false);
  // Qualifying champion kill after the last dash can replenish a cast.
  applyDamage(room,p,enemies[0],10000,'true','skill');
  assert.equal(ahriKit.skillState!(p,'R').charges,R.bonusChargesPerTakedown);
  applyDamage(room,p,enemies[1],10000,'true','skill');
  assert.equal(ahriKit.skillState!(p,'R').charges,R.maxBonusCharges);
  applyDamage(room,p,enemies[2],10000,'true','skill');
  assert.equal(ahriKit.skillState!(p,'R').charges,R.maxBonusCharges);
  ahriKit.tick!(room,p,R.windowDuration+1);
  assert.equal(ahriKit.skillState!(p,'R').active,undefined);
  near(p.cooldowns.R,R.cd[0]);
  assert.equal(executeCast(room,p,'R',p.x+R.range,p.y),false);
});

test('Ahri R stops at terrain and rejects a fully blocked dash without consuming mana or charge',()=>{
  const room=new GameRoom(),p=player(room,'ahri');
  p.y=BRIDGE_TOP+p.radius;
  const mp=p.mp;
  assert.equal(executeCast(room,p,'R',p.x,p.y-R.range),false);
  near(p.mp,mp);near(p.cooldowns.R,0);
  p.y+=20;
  assert.ok(executeCast(room,p,'R',p.x,p.y-R.range));
  drainDash(room,p);
  near(p.y,BRIDGE_TOP+p.radius);
  ahriKit.tick!(room,p,R.recastDelay+.01);
  const remaining=ahriKit.skillState!(p,'R').charges;
  assert.equal(executeCast(room,p,'R',p.x,p.y-R.range),false);
  assert.equal(ahriKit.skillState!(p,'R').charges,remaining);
});

test('Ahri moving before Q turnaround changes the return trajectory',()=>{
  const room=new GameRoom(),p=player(room,'ahri');
  const outbound=player(room,'vayne','red'),returnOnly=player(room,'vayne','red');
  outbound.x=p.x+190;outbound.y=p.y;
  returnOnly.x=p.x+Q.range/2;returnOnly.y=p.y+90;
  const hpOut=outbound.hp,hpBack=returnOnly.hp;
  assert.ok(executeCast(room,p,'Q',p.x+Q.range,p.y));
  advanceAbilities(room,Q.range/Q.missileSpeed-.1);
  near(outbound.hp,hpOut-Q.damage[0]*(1+p.stats.skillAmpPct)*100/(100+outbound.stats.mr));
  near(returnOnly.hp,hpBack);
  p.y+=180;
  advanceAbilities(room,(Q.range+180)/Q.returnSpeed+.25);
  near(returnOnly.hp,hpBack-Q.damage[0]);
  near(outbound.hp,hpOut-Q.damage[0]*(1+p.stats.skillAmpPct)*100/(100+outbound.stats.mr));
});

test('Ahri death cancels R charges without giving a free ultimate on respawn',()=>{
  const room=new GameRoom(),p=player(room,'ahri'),enemy=player(room,'vayne','red');
  enemy.x+=350;
  assert.ok(executeCast(room,p,'R',p.x+R.range,p.y));
  assert.ok(p.dash);
  applyDamage(room,enemy,p,10000,'true','skill');
  assert.equal(p.alive,false);assert.equal(p.dash,null);
  assert.ok(p.cooldowns.R>0);
  p.respawnTimer=DT;
  room.step(DT);
  assert.equal(p.alive,true);
  assert.equal(ahriKit.skillState!(p,'R').active,undefined);
  assert.ok(p.cooldowns.R>0);
  assert.equal(executeCast(room,p,'R',p.x+R.range,p.y),false);
});
