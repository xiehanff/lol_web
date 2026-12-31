import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {DT,LANE_Y,BRIDGE_TOP,BRIDGE_BOTTOM,BUSHES} from '../src/constants.js';
import {getSkillGeometry,type ChampionId} from '../src/champions.js';
import type {SnapshotMessage,Team} from '../src/protocol.js';
import type {PlayerEntity} from '../src/types.js';
import {applyDamage,computeStats,applyCC} from '../src/combat.js';
import {braumKit} from '../src/braumSkills.js';
import {braumStacksFor} from '../src/braumPassive.js';
import {findBraumIntercept} from '../src/braumDefense.js';
import {addMagicShield,abilitySnapshot,launchLine,launchHoming,updateAbilityRuntime} from '../src/heroRuntime.js';
import {SNAPSHOT_BUFFER_LIMIT} from '../src/socketDelivery.js';
import {broadcastSnapshots} from '../src/roomSnapshots.js';
import {updateProjectiles,spawnMinionWave} from '../src/roomWorld.js';
import {firePlayerAutoAttack} from '../src/roomPlayers.js';
import {executeCast} from '../src/skills.js';
import config from '../src/config/braum.json' with {type:'json'};
const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
function join(room:GameRoom,id:ChampionId,team:Team,x:number,y=LANE_Y){
  let snap:SnapshotMessage|undefined;
  const pid=room.handleConnect({readyState:1,send(raw:string){const m=decodeTestFrame(this,raw);if(m.type==='snapshot')snap=m;}} as unknown as WebSocket);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;
  p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.x=x;p.y=y;computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return {p,snap:()=>snap};
}
const hero=(room:GameRoom,id:ChampionId,team:Team,x:number,y=LANE_Y)=>join(room,id,team,x,y).p;
function step(room:GameRoom,s:number){for(let i=0;i<Math.ceil(s/DT);i++)room.step(DT,false);}
const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

test('Braum team P: own real AA opens mark; only ally AA increments; 4-stack proc, team immunity and snapshots',()=>{
  const room=new GameRoom(),{p,snap}=join(room,'braum','blue',3000),{p:ally,snap:allySnap}=join(room,'garen','blue',2900),
    {p:target,snap:enemySnap}=join(room,'vayne','red',3060),second=hero(room,'braum','blue',2950);
  applyDamage(room,ally,target,1,'physical','aa');
  assert.equal(braumStacksFor(target,'blue',room.time),undefined);
  firePlayerAutoAttack(room,p,target,false);
  assert.equal(braumStacksFor(target,'blue',room.time),1);
  broadcastSnapshots(room);
  assert.equal(snap()?.players.find(x=>x.id===target.id)?.braumStacks,1);
  assert.equal(allySnap()?.players.find(x=>x.id===target.id)?.braumStacks,1);
  assert.equal(enemySnap()?.players.find(x=>x.id===target.id)?.braumStacks,undefined);
  applyDamage(room,ally,target,4,'magic','skill');
  assert.equal(braumStacksFor(target,'blue',room.time),1);
  applyDamage(room,ally,target,4,'physical','aa');assert.equal(braumStacksFor(target,'blue',room.time),2);
  firePlayerAutoAttack(room,second,target,false);assert.equal(braumStacksFor(target,'blue',room.time),3);
  const hp=target.hp;
  applyDamage(room,ally,target,4,'physical','aa');
  assert.equal(target.ccHardType,'stun');close(target.ccHardRemaining,P.stunDuration);
  assert.ok(target.hp<hp-4);
  assert.equal(braumStacksFor(target,'blue',room.time),undefined);
  assert.ok(room.effects.some(e=>e.visual==='braum_p'));
  room.time+=P.immuneDuration-.01;
  firePlayerAutoAttack(room,p,target,false);assert.equal(braumStacksFor(target,'blue',room.time),undefined);
  room.time+=.02;
  firePlayerAutoAttack(room,p,target,false);assert.equal(braumStacksFor(target,'blue',room.time),1);
  room.time+=P.duration+.01;
  applyDamage(room,ally,target,4,'physical','aa');assert.equal(braumStacksFor(target,'blue',room.time),undefined);
});

test('Braum P per-target immunity persists when caster dies, target respawn clears old-life stacks',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3000),second=hero(room,'braum','blue',2950),t=hero(room,'vayne','red',3060);
  for(let i=0;i<P.stackCount;i++)braumKit.onAttackHit!(room,p,t,false);
  assert.equal(t.ccHardType,'stun');
  applyDamage(room,t,p,1e6,'true','skill');
  braumKit.onAttackHit!(room,second,t,false);
  assert.equal(braumStacksFor(t,'blue',room.time),undefined);
  applyDamage(room,second,t,1e6,'true','skill');
  t.respawnTimer=.001;step(room,DT);
  braumKit.onAttackHit!(room,second,t,false);
  assert.equal(braumStacksFor(t,'blue',room.time),1);
});

test('Braum Q travels, is stopped by minions, and applies slow + P only to hero hit',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3000),enemy=hero(room,'ashe','red',3310);
  spawnMinionWave(room);
  const m=[...room.minions.values()].find(m=>m.team==='red')!;m.x=3130;m.y=p.y;
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y));
  const shot=abilitySnapshot(room,'blue').projectiles[0];
  assert.equal(shot.visual,'braum_q');close(shot.radius,Q.corridorRadius);
  updateAbilityRuntime(room,.08);assert.equal(enemy.hp,enemy.stats.maxHp);assert.equal(m.hp,m.maxHp);
  updateAbilityRuntime(room,.5);
  assert.ok(m.hp<m.maxHp);assert.equal(enemy.hp,enemy.stats.maxHp);
  assert.equal(braumStacksFor(enemy,'blue',room.time),undefined);
  room.minions.clear();p.cooldowns.Q=0;
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y));
  updateAbilityRuntime(room,.6);
  assert.ok(enemy.hp<enemy.stats.maxHp);close(enemy.slowPct,Q.slowPct);close(enemy.slowRemaining,Q.slowDuration);
  assert.equal(braumStacksFor(enemy,'blue',room.time),1);
});

test('Braum W valid ally leap gives temporary dual resistance only to caster and arrived ally, expires cleanly',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3000),ally=hero(room,'lux','blue',3200),enemy=hero(room,'vayne','red',3300);
  const a=p.stats.armor,m=p.stats.mr,aa=ally.stats.armor,am=ally.stats.mr,mp=p.mp;
  assert.equal(executeCast(room,p,'W',enemy.x,enemy.y,enemy.id),false);close(p.mp,mp);
  ally.x=3400;
  assert.equal(executeCast(room,p,'W',ally.x,ally.y,ally.id),false);close(p.mp,mp);
  ally.x=3200;
  assert.ok(executeCast(room,p,'W',ally.x,ally.y,ally.id));
  close(p.stats.armor,a+W.resist[0]);close(p.stats.mr,m+W.resist[0]);
  close(ally.stats.armor,aa);assert.equal(p.dash?.targetId,ally.id);
  step(room,.4);
  close(ally.stats.armor,aa+W.resist[0]);close(ally.stats.mr,am+W.resist[0]);assert.equal(p.attackTargetId,null);
  assert.ok(ally.resistanceBuff?.remaining);
  step(room,W.duration+.1);
  close(p.stats.armor,a);close(p.stats.mr,m);close(ally.stats.armor,aa);close(ally.stats.mr,am);
  assert.equal(ally.resistanceBuff,undefined);
});
test('Braum W interrupted leap does not buff ally; self cast and minion leap supported, death clears buff',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3000),ally=hero(room,'lux','blue',3210),enemy=hero(room,'vayne','red',3450);
  assert.ok(executeCast(room,p,'W',ally.x,ally.y,ally.id));applyCC(room,p,'root',1,0,enemy.id);
  step(room,.1);assert.equal(p.dash,null);assert.equal(ally.resistanceBuff,undefined);
  assert.ok(p.resistanceBuff);p.cooldowns.W=0;
  assert.ok(executeCast(room,p,'W'));assert.equal(p.dash,null);
  applyDamage(room,enemy,p,1e6,'true','skill');
  assert.equal(p.resistanceBuff,undefined);
  p.respawnTimer=.001;step(room,DT);p.x=3000;p.y=LANE_Y;p.cooldowns.W=0;
  spawnMinionWave(room);
  const m=[...room.minions.values()].find(m=>m.team==='blue')!;m.x=3210;m.y=LANE_Y;
  assert.ok(executeCast(room,p,'W',m.x,m.y,m.id));assert.equal(p.dash?.targetId,m.id);
});

test('Braum E locks direction and rank, blocks first front damage, mitigates next only; true, rear and tower bypass',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3000),front=hero(room,'vayne','red',3300),back=hero(room,'lux','red',2700);
  p.ranks.E=3;const ms=p.stats.ms,metadata=getSkillGeometry('braum','E');
  assert.equal(metadata?.shieldOffset,E.shieldOffset);assert.equal(metadata?.shieldHalfWidth,E.shieldHalfWidth);
  assert.ok(executeCast(room,p,'E',3400,LANE_Y));close(braumKit.skillState!(p,'E').aimAngle!,0);
  close(p.stats.ms,ms*(1+E.moveSpeedPct));
  p.facing=Math.PI;
  let hp=p.hp;
  applyDamage(room,back,p,100,'magic','skill');assert.ok(p.hp<hp);assert.equal(p.heroState.braumEFirst,1);
  hp=p.hp;applyDamage(room,front,p,100,'true','skill');close(hp-p.hp,100);assert.equal(p.heroState.braumEFirst,1);
  const turret=[...room.structures.values()].find(s=>s.team==='red'&&s.structureType==='turret')!;
  hp=p.hp;applyDamage(room,turret,p,100,'physical','turret');assert.ok(p.hp<hp);assert.equal(p.heroState.braumEFirst,1);
  hp=p.hp;assert.equal(applyDamage(room,front,p,100,'physical','aa'),0);close(p.hp,hp);
  close(applyDamage(room,front,p,100,'physical','aa'),100*100/(100+p.stats.armor)*(1-E.damageReduction[2]));
  step(room,E.duration+.1);assert.equal(braumKit.skillState!(p,'E').active,undefined);
  close(applyDamage(room,front,p,100,'physical','aa'),100*100/(100+p.stats.armor));
});

test('Braum E intercepts a penetrating line before rear allies and uses projectile direction despite caster relocation',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3200),ally=hero(room,'lux','blue',3030),enemy=hero(room,'vayne','red',3400);
  assert.ok(executeCast(room,p,'E',3500,LANE_Y));
  const impacted:string[]=[];
  launchLine(room,enemy,{tx:3000,ty:LANE_Y,range:450,radius:12,speed:1200,visual:'test',onHit(target){
    impacted.push(target.id);applyDamage(room,enemy,target,120,'magic','skill');applyCC(room,target,'root',1,0,enemy.id);
  }});
  enemy.x=2900;
  updateAbilityRuntime(room,.4);
  assert.deepEqual(impacted,[p.id]);close(p.hp,p.stats.maxHp);close(ally.hp,ally.stats.maxHp);assert.equal(p.rootRemaining,1);assert.equal(ally.rootRemaining,0);
  assert.equal(abilitySnapshot(room,'blue').projectiles.length,0);
  assert.ok(room.effects.some(e=>e.visual==='braum_e'));
  // A ray from behind or outside the finite width cannot be intercepted.
  assert.equal(findBraumIntercept(room,'red',2900,LANE_Y,1,0,500,12),undefined);
  assert.equal(findBraumIntercept(room,'red',3400,LANE_Y+100,-1,0,500,12),undefined);
  assert.equal(findBraumIntercept(room,'blue',3400,LANE_Y,-1,0,500,12),undefined);
});

test('Braum E homing projectiles redirect impact callback, never retarget turrets or shots already contacting intended victim',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3200),ally=hero(room,'lux','blue',3000),enemy=hero(room,'annie','red',3500);
  assert.ok(executeCast(room,p,'E',3500,LANE_Y));
  const hits:string[]=[];
  launchHoming(room,enemy,ally,{speed:1800,radius:8,visual:'test',damage:100,dmgType:'magic',onHit(t){hits.push(t.id);}});
  updateProjectiles(room,.4);
  assert.deepEqual(hits,[p.id]);close(p.hp,p.stats.maxHp);close(ally.hp,ally.stats.maxHp);assert.equal(room.projectiles.length,0);
  const near=hero(room,'garen','blue',3400);
  launchHoming(room,enemy,near,{speed:1800,radius:8,visual:'test',damage:100,dmgType:'magic',onHit(t){hits.push(t.id);}});
  updateProjectiles(room,.4);assert.deepEqual(hits,[p.id,near.id]);assert.ok(near.hp<near.stats.maxHp);
  const turret=[...room.structures.values()].find(s=>s.team==='red'&&s.structureType==='turret')!;
  room.projectiles.push({id:'tower',kind:'turret_shot',team:'red',ownerId:turret.id,ownerColor:'#fff',targetId:ally.id,
    x:3500,y:LANE_Y,vx:-1,vy:0,speed:1800,radius:8,damage:100,dmgType:'physical',sourceTag:'turret'});
  updateProjectiles(room,.4);
  assert.ok(ally.hp<ally.stats.maxHp);
});

test('Braum R is travelling fissure, first hero long knockup, subsequent heroes short; trails slow without extra damage and clear',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3000),first=hero(room,'vayne','red',3160),second=hero(room,'lux','red',3390),
    side=hero(room,'ashe','red',3200,LANE_Y+130);
  assert.ok(executeCast(room,p,'R',3500,LANE_Y));
  assert.ok(abilitySnapshot(room,'blue').zones.every(z=>z.x<=3000));
  updateAbilityRuntime(room,.08);close(first.hp,first.stats.maxHp);
  updateAbilityRuntime(room,.3);assert.equal(first.ccHardType,'knockup');close(first.ccHardRemaining,R.knockup[0]);close(second.hp,second.stats.maxHp);
  updateAbilityRuntime(room,.6);assert.equal(second.ccHardType,'knockup');close(second.ccHardRemaining,R.secondaryKnockup);assert.ok(second.hp<second.stats.maxHp);
  close(side.hp,side.stats.maxHp);assert.equal(side.slowRemaining,0);
  const hp=second.hp;updateAbilityRuntime(room,.5);close(second.hp,hp);close(second.slowPct,R.slowPct);
  updateAbilityRuntime(room,R.fissureDuration+.1);assert.equal(abilitySnapshot(room,'blue').zones.length,0);
});

test('Braum E cannot stop another Braum R ground wave; fissure cannot slow an off-bridge unit',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3000),enemy=hero(room,'braum','red',3200),behind=hero(room,'lux','red',3390);
  assert.ok(executeCast(room,enemy,'E',2900,LANE_Y));assert.ok(executeCast(room,p,'R',3500,LANE_Y));
  updateAbilityRuntime(room,1);assert.ok(behind.hp<behind.stats.maxHp);
  const edgeRoom=new GameRoom(),edge=hero(edgeRoom,'braum','blue',3000,BRIDGE_TOP+30),off=hero(edgeRoom,'lux','red',3000,BRIDGE_TOP-10);
  assert.ok(executeCast(edgeRoom,edge,'R',3500,edge.y));updateAbilityRuntime(edgeRoom,.04);
  assert.equal(off.slowRemaining,0);
});

test('Braum P counts actual strikes, not Yi E/Akali P bonus packets or Jinx rocket splash',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3000),yi=hero(room,'masteryi','blue',3010),
    akali=hero(room,'akali','blue',3020),target=hero(room,'vayne','red',3070);
  firePlayerAutoAttack(room,p,target,false);assert.equal(braumStacksFor(target,'blue',room.time),1);
  assert.ok(executeCast(room,yi,'E'));firePlayerAutoAttack(room,yi,target,false);
  assert.equal(braumStacksFor(target,'blue',room.time),2);
  // Second strike is real even while both physical hits have E bonus true damage.
  yi.heroState.yiP=3;firePlayerAutoAttack(room,yi,target,false);
  assert.equal(target.ccHardType,'stun');assert.equal(braumStacksFor(target,'blue',room.time),undefined);
  room.time+=P.immuneDuration+.1;target.ccHardRemaining=0;
  firePlayerAutoAttack(room,p,target,false);akali.heroState.akaliP=1;
  firePlayerAutoAttack(room,akali,target,false);assert.equal(braumStacksFor(target,'blue',room.time),2);
  const jinx=hero(room,'jinx','blue',2950),other=hero(room,'lux','red',3120);
  const hp=target.hp;
  assert.ok(executeCast(room,jinx,'Q'));firePlayerAutoAttack(room,jinx,other,false);updateProjectiles(room,.4);
  assert.ok(target.hp<hp,'rocket splash actually resolves');
  assert.equal(braumStacksFor(target,'blue',room.time),2);
});

test('Braum E damage immunity does not trigger an allied passive stack',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3000),ally=hero(room,'garen','blue',3320),target=hero(room,'braum','red',3060);
  firePlayerAutoAttack(room,p,target,false);assert.equal(braumStacksFor(target,'blue',room.time),1);
  assert.ok(executeCast(room,target,'E',3400,LANE_Y));
  assert.equal(applyDamage(room,ally,target,100,'physical','aa'),0);
  assert.equal(braumStacksFor(target,'blue',room.time),1);
  assert.ok(applyDamage(room,ally,target,100,'physical','aa')>0);
  assert.equal(braumStacksFor(target,'blue',room.time),2);
});

test('Braum R overlapping trail segments refresh each target at a bounded cadence',()=>{
  const room=new GameRoom(),p=hero(room,'braum','blue',3000),enemy=hero(room,'morgana','red',3170);
  addMagicShield(enemy,1000,5,enemy.id,true);
  assert.ok(executeCast(room,p,'R',3500,LANE_Y));
  step(room,1.5);
  const blocked=room.effects.filter(e=>e.kind==='text'&&e.text==='魔法免疫控制');
  assert.ok(blocked.length>0&&blocked.length<=Math.ceil(1.5/R.slowRefreshInterval)+2,`unexpected immunity event spam: ${blocked.length}`);
  enemy.shields=[];
  step(room,R.slowRefreshInterval+.05);
  assert.ok(enemy.slowRemaining>0&&enemy.slowPct===R.slowPct);
});

test('Braum E endpoint collision uses finite segment plus cap circles (H1)',()=>{
  const room=new GameRoom(),braum=hero(room,'braum','blue',3000,LANE_Y),ally=hero(room,'lux','blue',2960,LANE_Y+120);
  assert.ok(executeCast(room,braum,'E',3200,LANE_Y));
  // Grazing past upper corner: shortest distance to (44, 56) is 20.2 > 17, must NOT intercept.
  assert.equal(findBraumIntercept(room,'red',3100,LANE_Y+15,-0.6,0.8,200,17),undefined);
  // Hitting the cap circle squarely: distance to (44, 56) is 15.2 < 17, MUST intercept.
  const capHit=findBraumIntercept(room,'red',3100,LANE_Y+33,-0.8,0.6,200,17);
  assert.ok(capHit&&capHit.target.id===braum.id&&capHit.distance>0);
  // Backside shot cannot retroactively be caught.
  assert.equal(findBraumIntercept(room,'red',3000+E.shieldOffset-18,LANE_Y,-1,0,100,17),undefined);
  // Confirm live projectile passes grazing corner to hit the ally behind.
  const enemy=hero(room,'morgana','red',3100,LANE_Y+15),allyHp=ally.hp;
  const hitIds:string[]=[];
  launchLine(room,enemy,{tx:3100-60,ty:LANE_Y+15+80,range:220,radius:17,speed:1000,visual:'test_graze',onHit(t){
    hitIds.push(t.id);applyDamage(room,enemy,t,80,'magic','skill');
  }});
  ally.x=3040;ally.y=LANE_Y+95;
  updateAbilityRuntime(room,.3);
  assert.deepEqual(hitIds,[ally.id]);assert.ok(ally.hp<allyHp);
});

test('Braum R near bridge edges stays full range for horizontal and slight outward aim (H2)',()=>{
  for(const [y,aimY] of [[BRIDGE_TOP+30,BRIDGE_TOP+29],[BRIDGE_BOTTOM-30,BRIDGE_BOTTOM-29]] as const){
    const room=new GameRoom(),p=hero(room,'braum','blue',3000,y);
    const enemy=hero(room,'lux','red',3400,y);
    assert.ok(executeCast(room,p,'R',3510,aimY));
    step(room,1.1);
    assert.ok(enemy.hp<enemy.stats.maxHp,`expected hit at y=${y}`);
    assert.equal(enemy.ccHardType,'knockup');
    const fissures=abilitySnapshot(room,'blue').zones.filter(z=>z.visual==='braum_r_fissure');
    assert.ok(fissures.length>=7,`expected full fissure trail, got ${fissures.length}`);
  }
  const edgeRoom=new GameRoom(),edge=hero(edgeRoom,'braum','blue',3000,BRIDGE_TOP+30);
  assert.ok(executeCast(edgeRoom,edge,'R',3000,BRIDGE_TOP-100));
  step(edgeRoom,0.2);
  const zones=abilitySnapshot(edgeRoom,'blue').zones.filter(z=>z.visual==='braum_r_fissure');
  assert.ok(zones.length>0&&zones.every(z=>z.y>=BRIDGE_TOP-1e-6));
});

test('Braum E intercept recomputes target-sensitive MF and Ashe damage against Braum (H3)',()=>{
  const room=new GameRoom(),mf=hero(room,'missfortune','blue',2850),braum=hero(room,'braum','red',3000),ally=hero(room,'lux','red',3090);
  assert.ok(executeCast(room,braum,'E',2700,LANE_Y));
  braum.heroState.braumEFirst=0;
  // First AA onto Braum consumes initial switch bonus; subsequent direct/intercepted/retargeted AAs must match base damage.
  firePlayerAutoAttack(room,mf,braum,false);updateProjectiles(room,.5);
  braum.hp=braum.stats.maxHp;
  firePlayerAutoAttack(room,mf,braum,false);updateProjectiles(room,.5);
  const afterDirect=braum.stats.maxHp-braum.hp;
  braum.hp=braum.stats.maxHp;
  firePlayerAutoAttack(room,mf,ally,false);updateProjectiles(room,.5);
  close(braum.stats.maxHp-braum.hp,afterDirect);
  braum.hp=braum.stats.maxHp;
  firePlayerAutoAttack(room,mf,braum,false);updateProjectiles(room,.5);
  close(braum.stats.maxHp-braum.hp,afterDirect);

  // Ashe hitting a frosted ally intercepted by an unfrosted Braum deals base (unboosted) damage.
  const aRoom=new GameRoom(),ashe=hero(aRoom,'ashe','blue',2850),b=hero(aRoom,'braum','red',3000),fr=hero(aRoom,'lux','red',3090);
  assert.ok(executeCast(aRoom,b,'E',2700,LANE_Y));b.heroState.braumEFirst=0;
  ashe.heroMarks.set(fr.id,aRoom.time+5);
  const expectedBase=ashe.stats.ad*100/(100+b.stats.armor)*(1-E.damageReduction[0]);
  firePlayerAutoAttack(aRoom,ashe,fr,false);updateProjectiles(aRoom,.5);
  close(b.stats.maxHp-b.hp,expectedBase);
  // Conversely, when Braum IS frosted and ally is not, intercept takes frosted bonus.
  b.hp=b.stats.maxHp;ashe.heroMarks.delete(fr.id);ashe.heroMarks.set(b.id,aRoom.time+5);
  firePlayerAutoAttack(aRoom,ashe,fr,false);updateProjectiles(aRoom,.5);
  assert.ok((b.stats.maxHp-b.hp)>expectedBase*1.05);
});

test('Hidden hero effects are filtered from enemy snapshots and congested battle_effects packets (H4)',()=>{
  const room=new GameRoom(),bush=BUSHES[0];
  const blueSent:any[]=[],redSent:any[]=[];
  const redWs={readyState:1,bufferedAmount:0,send(raw:string){redSent.push(decodeTestFrame(this,raw));}} as unknown as WebSocket;
  const blueWs={readyState:1,bufferedAmount:0,send(raw:string){blueSent.push(decodeTestFrame(this,raw));}} as unknown as WebSocket;
  const bId=room.handleConnect(blueWs),rId=room.handleConnect(redWs);
  room.handleMessage(bId,JSON.stringify({type:'join',username:'b',championId:'braum',team:'blue'}));
  room.handleMessage(rId,JSON.stringify({type:'join',username:'r',championId:'lux',team:'red'}));
  const braum=room.players.get(bId)!,enemy=room.players.get(rId)!;
  braum.x=bush.x+bush.w/2;braum.y=bush.y+bush.h/2;enemy.x=3600;enemy.y=LANE_Y;
  assert.equal(room.isEnemyVisibleToTeam(braum,'red',true),false);
  blueSent.length=0;redSent.length=0;
  assert.ok(executeCast(room,braum,'W'));
  room.addPlayerXp(braum,10000);
  applyDamage(room,enemy,braum,25,'magic','skill');
  broadcastSnapshots(room);
  const redSnap=redSent.find(m=>m.type==='snapshot') as SnapshotMessage;
  const blueSnap=blueSent.find(m=>m.type==='snapshot') as SnapshotMessage;
  assert.equal(redSnap.players.some(p=>p.id===braum.id),false);
  assert.equal(redSnap.effects.length,0);
  assert.ok(blueSnap.effects.some(e=>e.visual==='braum_w'));
  // Repeat with congested enemy socket.
  blueSent.length=0;redSent.length=0;
  (redWs as any).bufferedAmount=SNAPSHOT_BUFFER_LIMIT;
  braum.cooldowns.W=0;
  assert.ok(executeCast(room,braum,'W',undefined,undefined));
  broadcastSnapshots(room);
  assert.equal(redSent.filter(m=>m.type==='battle_effects').length,0);
});

test('Braum W timer reflects actually applied resistance buff when weaker self-cast is shadowed (M2)',()=>{
  const room=new GameRoom(),low=hero(room,'braum','blue',3000),high=hero(room,'braum','blue',2900);
  low.ranks.W=1;high.ranks.W=5;
  const baseArmor=low.stats.armor;
  assert.ok(executeCast(room,high,'W',low.x,low.y,low.id));
  step(room,.25);
  close(low.stats.armor,baseArmor+W.resist[4]);
  step(room,W.duration-0.3);
  assert.ok(low.resistanceBuff&&low.resistanceBuff.remaining>0&&low.resistanceBuff.sourceId===high.id);
  // Weak self-cast is shadowed by remaining high-rank buff, so skillState must NOT report self W active yet.
  assert.ok(executeCast(room,low,'W'));
  close(low.stats.armor,baseArmor+W.resist[4]);
  assert.equal(braumKit.skillState!(low,'W').active,undefined);
  // Once high-rank buff expires, low-rank buff takes over smoothly and skillState becomes active.
  step(room,.35);
  close(low.stats.armor,baseArmor+W.resist[0]);
  const st=braumKit.skillState!(low,'W');
  assert.equal(st.active,true);
  close(st.activeTimer!,low.resistanceBuff!.remaining);
});
