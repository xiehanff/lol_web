import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {getSkillGeometry,type ChampionId} from '../src/champions.js';
import {DT} from '../src/constants.js';
import {applyDamage,computeStats} from '../src/combat.js';
import {abilitySnapshot} from '../src/heroRuntime.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {executeCast} from '../src/skills.js';
import type {PlayerEntity} from '../src/types.js';
import config from '../src/config/leona.json' with {type:'json'};
const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
function player(room:GameRoom,id:ChampionId,team:'blue'|'red',x:number,y=780):PlayerEntity{
  const pid=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;assert.equal(p.championId,id);
  p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.x=x;p.y=y;computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return p;
}
function step(room:GameRoom,seconds:number){for(let i=0;i<Math.ceil(seconds/DT);i++)room.step(DT);}
test('Leona Q resets ordinary attack, stuns once and allied damage consumes sunlight exactly once',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000);
  const ally=player(room,'lux','blue',2900),enemy=player(room,'vayne','red',3075);
  p.aaCooldown=2;assert.ok(executeCast(room,p,'Q'));assert.equal(p.aaCooldown,0);
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
  step(room,.35);
  assert.ok(enemy.ccHardRemaining>0);assert.equal(enemy.ccHardType,'stun');
  assert.ok(p.heroMarks.has(enemy.id));
  assert.equal(p.heroState.qEmpower,0);
  applyDamage(room,p,enemy,1,'true','aa');assert.ok(p.heroMarks.has(enemy.id));
  const before=enemy.hp;
  applyDamage(room,ally,enemy,1,'true','aa');
  const boost=(P.baseDamage+P.damagePerLevel*(p.level-1))*100/(100+enemy.stats.mr);
  assert.ok(Math.abs(before-enemy.hp-1-boost)<.02);
  assert.ok(!p.heroMarks.has(enemy.id));
  const after=enemy.hp;applyDamage(room,ally,enemy,1,'true','aa');assert.equal(enemy.hp,after-1);
});
test('Leona W increases both resistances, follows movement, bursts and extends only on hit',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000);
  const enemy=player(room,'vayne','red',3500);
  const armor=p.stats.armor,mr=p.stats.mr;
  assert.ok(executeCast(room,p,'W'));
  assert.equal(p.stats.armor,armor+W.resist[0]);assert.equal(p.stats.mr,mr+W.resist[0]);
  room.handleMessage(p.id,JSON.stringify({type:'move',x:3430,y:780}));
  step(room,1.8);
  const zone=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='leona_w');
  assert.ok(zone);assert.ok(zone.x>3300);assert.equal(zone.x,p.x);assert.equal(enemy.hp,enemy.stats.maxHp);
  step(room,1.3);
  assert.ok(enemy.hp<enemy.stats.maxHp);assert.ok(p.heroState.wBuff>2);
  step(room,W.extendDuration+.1);assert.equal(p.heroState.wBuff,0);
  assert.equal(p.stats.armor,armor);
});
test('Leona E locks the selected champion, ignores aim coordinates and intervening enemies',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000);
  const near=player(room,'vayne','red',3120),far=player(room,'ashe','red',3300),side=player(room,'vi','red',3250,900);
  assert.deepEqual(getSkillGeometry('leona','E')?.kind,'target');
  assert.equal(getSkillGeometry('leona','E')?.range,E.range);
  assert.equal(getSkillGeometry('leona','E')?.corridorRadius,undefined);
  assert.ok(executeCast(room,p,'E',2700,1000,far.id));
  assert.ok(far.hp<far.stats.maxHp);assert.ok(far.rootRemaining>0);
  assert.equal(near.hp,near.stats.maxHp);assert.equal(side.hp,side.stats.maxHp);
  assert.ok(p.heroMarks.has(far.id));assert.equal(p.dash?.targetId,far.id);
  step(room,.3);assert.ok(p.x>3200);assert.equal(p.attackTargetId,far.id);
});
test('Leona E rejects empty ground, allies, minions and dead targets without spending mana or resetting AA',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000);
  const ally=player(room,'lux','blue',3100),dead=player(room,'ashe','red',3200);
  dead.alive=false;
  spawnMinionWave(room);const minion=[...room.minions.values()].find(m=>m.team==='red')!;
  minion.x=3150;minion.y=p.y;
  const mp=p.mp;p.aaCooldown=1;
  for(const id of [undefined,ally.id,dead.id,minion.id]){
    assert.equal(executeCast(room,p,'E',3100,780,id),false);
    assert.equal(p.mp,mp);assert.equal(p.cooldowns.E,0);assert.equal(p.aaCooldown,1);assert.equal(p.pendingCast,null);
  }
});
test('Leona E walks into range before spending mana and locks a moving hero, not the old cursor point',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'ashe','red',3500);
  const mana=p.mp;
  room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'E',targetX:enemy.x,targetY:enemy.y,targetId:enemy.id}));
  assert.equal(p.pendingCast?.targetId,enemy.id);assert.equal(p.mp,mana);assert.equal(p.cooldowns.E,0);
  enemy.y-=70;
  step(room,.3);
  assert.equal(enemy.hp,enemy.stats.maxHp);
  step(room,1.1);
  assert.ok(enemy.hp<enemy.stats.maxHp);assert.ok(p.cooldowns.E>0);assert.equal(p.pendingCast,null);
  assert.equal(p.attackTargetId,enemy.id);
});
test('Leona E pending target is cancelled if the player orders a move or loses visibility',()=>{
  for(const loss of ['move','invisible'] as const){
    const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'ashe','red',3500);
    assert.equal(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id),false);
    assert.equal(p.pendingCast?.targetId,enemy.id);
    if(loss==='move')room.handleMessage(p.id,JSON.stringify({type:'move',x:2800,y:780}));
    else enemy.invisibleRemaining=10;
    step(room,1.5);
    assert.equal(p.pendingCast,null);assert.equal(p.cooldowns.E,0);assert.equal(enemy.hp,enemy.stats.maxHp);
  }
});
test('Leona R telegraph delays damage, center stuns while edge only slows',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000);
  const center=player(room,'vayne','red',3350),outer=player(room,'ashe','red',3350,900),outside=player(room,'lux','red',3350,1000);
  assert.ok(executeCast(room,p,'R',3350,780));
  assert.ok(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='leona_r'&&z.radius===R.radius));
  assert.ok(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='leona_r_center'&&z.radius===R.innerRadius));
  step(room,R.delay/2);assert.equal(center.hp,center.stats.maxHp);
  step(room,R.delay/2+.1);
  assert.equal(center.ccHardType,'stun');assert.ok(center.ccHardRemaining>0);
  assert.equal(outer.ccHardRemaining,0);assert.ok(outer.slowRemaining>0);
  assert.equal(outside.hp,outside.stats.maxHp);
  assert.ok(p.heroMarks.has(center.id));assert.ok(p.heroMarks.has(outer.id));
});
test('Leona W/R delayed damage cannot survive a reset or death',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'vayne','red',3090);
  assert.ok(executeCast(room,p,'W'));
  assert.ok(executeCast(room,p,'R',enemy.x,enemy.y));
  applyDamage(room,enemy,p,100000,'true','skill');assert.equal(p.alive,false);
  step(room,3.2);assert.equal(enemy.hp,enemy.stats.maxHp);assert.equal(p.heroMarks.size,0);
  assert.equal(abilitySnapshot(room,'blue').zones.filter(z=>z.visual.startsWith('leona_')).length,0);
});

test('Leona W miss does not extend resistance and expired passive mark cannot be consumed',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000);
  const enemy=player(room,'vayne','red',3200),ally=player(room,'lux','blue',3100,950);
  const armor=p.stats.armor;
  assert.ok(executeCast(room,p,'E',3400,780,enemy.id));step(room,.6);
  assert.ok(p.heroMarks.has(enemy.id));
  room.handleMessage(p.id,JSON.stringify({type:'move',x:2750,y:780}));
  step(room,1.5);
  assert.ok(executeCast(room,p,'W'));
  room.handleMessage(p.id,JSON.stringify({type:'move',x:2750,y:780}));
  step(room,W.duration+.1);
  assert.equal(p.heroState.wBuff,0);assert.equal(p.stats.armor,armor);
  const hp=enemy.hp;applyDamage(room,ally,enemy,1,'true','aa');assert.equal(enemy.hp,hp-1);
});


test('Leona E dash preserves newer explicit move and attack orders',()=>{
  for(const input of ['move','attack'] as const){
    const room=new GameRoom(),p=player(room,'leona','blue',3000);
    const enemy=player(room,'ashe','red',3300),selected=player(room,'vi','red',3200,900);
    assert.ok(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id));
    assert.ok(enemy.rootRemaining>0);step(room,.07);
    room.handleMessage(p.id,JSON.stringify(input==='move'?{type:'move',x:2750,y:780}:{type:'attack',targetId:selected.id}));
    step(room,.3);
    assert.ok(p.x>3100);
    if(input==='move'){assert.equal(p.attackTargetId,null);assert.equal(p.moveTarget?.x,2750);}
    else assert.equal(p.attackTargetId,selected.id);
  }
});
test('Leona E resets AA only after a valid cast; Q also remains a reset',()=>{
 const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'vayne','red',3280);
 p.aaCooldown=1;p.aaWindup=.1;p.aaWindupTargetId=enemy.id;
 p.cooldowns.E=1;assert.equal(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id),false);
 assert.equal(p.aaCooldown,1);assert.equal(p.aaWindup,.1);
 p.cooldowns.E=0;assert.ok(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id));
 assert.equal(p.aaCooldown,0);assert.equal(p.aaWindup,0);assert.equal(p.aaWindupTargetId,null);
 step(room,.7);p.aaCooldown=1;p.cooldowns.Q=0;assert.ok(executeCast(room,p,'Q'));assert.equal(p.aaCooldown,0);
});
