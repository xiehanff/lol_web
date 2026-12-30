import {offsetFromRay} from './projectileRayFixture.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {getSkillGeometry,type ChampionId} from '../src/champions.js';
import {DT} from '../src/constants.js';
import {applyDamage,computeStats} from '../src/combat.js';
import {abilitySnapshot,updateAbilityRuntime} from '../src/heroRuntime.js';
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
test('Leona E is directional, hits all enemies on line and dashes to last champion only',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000);
  const near=player(room,'vayne','red',3120),far=player(room,'ashe','red',3420),side=player(room,'vi','red',3250,900);
  const ally=player(room,'lux','blue',3210);
  const g=getSkillGeometry('leona','E')!;
  assert.equal(g.kind,'line');assert.equal(g.range,448.5);assert.equal(g.corridorRadius,20.7);
  assert.ok(executeCast(room,p,'E',3600,780)); // no target id
  const shot=abilitySnapshot(room,'blue').projectiles.find(s=>s.visual==='leona_e')!;
  assert.equal(shot.radius,E.corridorRadius);assert.ok(Math.abs(Math.hypot(shot.vx,shot.vy)-E.speed)<1e-6);
  assert.equal(near.hp,near.stats.maxHp);assert.equal(p.dash,null);
  updateAbilityRuntime(room,.14);assert.ok(near.hp<near.stats.maxHp);assert.equal(near.rootRemaining,0);
  updateAbilityRuntime(room,.3);assert.ok(far.hp<far.stats.maxHp);assert.ok(far.rootRemaining>0);
  assert.equal(near.rootRemaining,0);assert.equal(p.dash?.targetId,far.id);
  assert.equal(side.hp,side.stats.maxHp);assert.equal(ally.hp,ally.stats.maxHp);
  assert.ok(p.heroMarks.has(near.id));assert.ok(p.heroMarks.has(far.id));
});
test('Leona E can miss, spends mana and cooldown, and hits minions without dashing',()=>{
  for(const minionHit of [false,true]){
    const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'vayne','red',3200,900);
    spawnMinionWave(room);const minion=[...room.minions.values()].find(m=>m.team==='red')!;
    minion.x=3180;minion.y=minionHit?p.y:p.y-120;
    const mana=p.mp,hp=minion.hp;p.aaCooldown=1;
    assert.ok(executeCast(room,p,'E',3800,p.y));
    assert.equal(p.mp,mana-E.mana);assert.equal(p.aaCooldown,0);assert.ok(p.cooldowns.E>0);
    updateAbilityRuntime(room,1);
    assert.equal(p.dash,null);assert.equal(enemy.hp,enemy.stats.maxHp);assert.equal(minion.hp<hp,minionHit);
  }
});
test('Leona E expanded corridor and range are authoritative and a target can sidestep while the shot is traveling',()=>{
  for(const mode of ['new-width','new-range','outside','sidestep'] as const){
    const room=new GameRoom(),p=player(room,'leona','blue',3000);
    const enemy=player(room,'ashe','red',mode==='new-range'?3440:3330);
    assert.ok(executeCast(room,p,'E',3700,p.y,enemy.id));
    const shot=abilitySnapshot(room,'blue').projectiles.find(s=>s.visual==='leona_e')!;
    if(mode==='new-width'||mode==='outside')offsetFromRay(shot,enemy,enemy.radius+(mode==='new-width'?19.5:E.corridorRadius+.5));
    updateAbilityRuntime(room,.05);
    if(mode==='sidestep')enemy.y+=100;
    updateAbilityRuntime(room,1);
    const hit=mode==='new-width'||mode==='new-range';
    assert.equal(enemy.hp<enemy.stats.maxHp,hit);assert.equal(!!p.dash,hit);
  }
});
test('Leona E while rooted deals damage but cannot initiate dash; death cancels projectile',()=>{
  for(const mode of ['root','dead'] as const){
    const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'ashe','red',3300);
    assert.ok(executeCast(room,p,'E',3500,780));
    if(mode==='root')p.rootRemaining=2;
    else applyDamage(room,enemy,p,1e6,'true','skill');
    updateAbilityRuntime(room,1);
    assert.equal(p.dash,null);assert.equal(enemy.hp<enemy.stats.maxHp,mode==='root');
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


test('Leona E delayed dash preserves newer explicit move and attack orders',()=>{
  for(const input of ['move','attack'] as const){
    const room=new GameRoom(),p=player(room,'leona','blue',3000);
    const enemy=player(room,'ashe','red',3300),selected=player(room,'vi','red',2900,780);
    assert.ok(executeCast(room,p,'E',3500,780));
    updateAbilityRuntime(room,.1);assert.equal(p.dash,null);
    room.handleMessage(p.id,JSON.stringify(input==='move'?{type:'move',x:2750,y:780}:{type:'attack',targetId:selected.id}));
    if(input==='attack')assert.equal(p.attackTargetId,selected.id);
    updateAbilityRuntime(room,.3);
    assert.ok(enemy.rootRemaining>0);assert.equal(p.dash?.targetId,enemy.id);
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

test('Leona E killing the final champion does not root or dash back to an earlier survivor',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000);
  const near=player(room,'vayne','red',3120),far=player(room,'ashe','red',3420);
  far.hp=1;
  assert.ok(executeCast(room,p,'E',3600,780));
  updateAbilityRuntime(room,1);
  assert.ok(near.alive&&near.hp<near.stats.maxHp);
  assert.equal(far.alive,false);
  assert.equal(near.rootRemaining,0);assert.equal(p.dash,null);
});

test('Leona enhanced control durations are applied exactly to valid targets',()=>{
  {
    const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'vayne','red',3050);
    assert.ok(executeCast(room,p,'Q'));room.firePlayerAutoAttack(p,enemy,false);
    assert.equal(enemy.ccHardType,'stun');assert.equal(enemy.ccHardRemaining,1.5);
  }
  {
    const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'vayne','red',3300);
    assert.ok(executeCast(room,p,'E',3500,780));updateAbilityRuntime(room,1);
    assert.equal(enemy.rootRemaining,1.2);assert.equal(p.dash?.targetId,enemy.id);
  }
  {
    const room=new GameRoom(),p=player(room,'leona','blue',3000),center=player(room,'vayne','red',3350),outer=player(room,'ashe','red',3350,900);
    assert.ok(executeCast(room,p,'R',3350,780));updateAbilityRuntime(room,R.delay);
    assert.equal(center.ccHardRemaining,1.8);assert.equal(center.ccHardType,'stun');
    assert.equal(outer.slowRemaining,3);assert.equal(outer.ccHardRemaining,0);
  }
});


test('Leona E valid outer collision still roots and dashes, but flash far away after a hit detaches',()=>{
  {
    const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'vayne','red',3000+E.range+E.corridorRadius+21);
    assert.ok(executeCast(room,p,'E',3700,p.y));updateAbilityRuntime(room,1);
    assert.ok(enemy.hp<enemy.stats.maxHp);assert.ok(enemy.rootRemaining>0);assert.equal(p.dash?.targetId,enemy.id);
  }
  {
    const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'vayne','red',3150);
    assert.ok(executeCast(room,p,'E',3700,p.y));updateAbilityRuntime(room,.15);
    assert.ok(enemy.hp<enemy.stats.maxHp);assert.equal(p.dash,null);
    enemy.x=3900;updateAbilityRuntime(room,1);
    assert.ok(enemy.rootRemaining>0);assert.equal(p.dash,null);
  }
});

test('Leona E target hidden before finish or mid-dash cannot leave stale chase, preserving a newer manual move',()=>{
  for(const phase of ['flight','dash'] as const){
    const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'vayne','red',3150);
    assert.ok(executeCast(room,p,'E',3700,p.y));updateAbilityRuntime(room,.15);
    assert.ok(enemy.hp<enemy.stats.maxHp);
    if(phase==='dash'){updateAbilityRuntime(room,1);assert.equal(p.dash?.targetId,enemy.id);}
    room.handleMessage(p.id,JSON.stringify({type:'move',x:2700,y:p.y}));
    enemy.invisibleRemaining=1;assert.equal(room.isEnemyVisibleToTeam(enemy,p.team),false);
    if(phase==='flight')updateAbilityRuntime(room,1);
    else step(room,DT);
    assert.equal(p.dash,null);assert.notEqual(p.attackTargetId,enemy.id);assert.equal(p.moveTarget?.x,2700);
  }
});

test('Leona E dash detaches after target escapes committed reach; no automatic stale target remains',()=>{
  const room=new GameRoom(),p=player(room,'leona','blue',3000),enemy=player(room,'vayne','red',3300);
  assert.ok(executeCast(room,p,'E',3700,p.y));updateAbilityRuntime(room,1);assert.equal(p.dash?.targetId,enemy.id);
  enemy.x=4200;step(room,DT);
  assert.equal(p.dash,null);assert.notEqual(p.attackTargetId,enemy.id);
});

test('Leona W and R cancel later zone damage and mark writes when Annie reflects the first lethal hit',()=>{
  for(const skill of ['W','R'] as const){
    const room=new GameRoom(),p=player(room,'leona','blue',3000),annie=player(room,'annie','red',skill==='W'?3080:3200),other=player(room,'vayne','red',skill==='W'?3100:3220);
    p.hp=1;
    assert.ok(executeCast(room,annie,'E',annie.x,annie.y,annie.id));
    const hp=other.hp;
    assert.ok(executeCast(room,p,skill,3200,p.y));updateAbilityRuntime(room,skill==='W'?W.duration:R.delay);
    assert.equal(p.alive,false);assert.equal(other.hp,hp);assert.equal(p.heroMarks.size,0);
  }
});
