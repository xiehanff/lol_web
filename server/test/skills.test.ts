import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import { GameRoom } from '../src/gameRoom.js';
import { CHAMPIONS, getSkillGeometry, MALPHITE_E, MALPHITE_R, VAYNE_E, VAYNE_Q, VI_E, VI_Q, VI_R, MALPHITE_Q, type ChampionId } from '../src/champions.js';
import { BRIDGE_TOP, BLUE_FOUNTAIN, DT } from '../src/constants.js';
import { executeCast, releaseViQ, startKnockback, startViQCharge, triggerViEShockwave, updatePlayerDash, updateUnitKnockback, walkToward } from '../src/skills.js';
import type { PlayerEntity } from '../src/types.js';

function player(room:GameRoom,id:ChampionId, team:'blue'|'red'='blue'):PlayerEntity {
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const pid=room.handleConnect(ws);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;
  p.level=6;p.ranks.R=1;p.mp=1000;p.x=1400;p.y=560;
  return p;
}
function drain(room:GameRoom,p:PlayerEntity){for(let i=0;i<100&&p.dash;i++)updatePlayerDash(room,p,DT);assert.equal(p.dash,null);}
const near=(actual:number,expected:number,epsilon=.001)=>assert.ok(Math.abs(actual-expected)<epsilon,`${actual} != ${expected}`);

test('Vayne Q travels the compact fixed distance and refuses to overrun a wall',()=>{
  const room=new GameRoom(),p=player(room,'vayne');
  assert.ok(executeCast(room,p,'Q',1700,560));drain(room,p);near(p.x,1400+VAYNE_Q.dashDist);near(p.y,560);
  p.vayneQWaitingCd=false;p.cooldowns.Q=0;p.x=1400;p.y=BRIDGE_TOP+p.radius+65;
  assert.ok(executeCast(room,p,'Q',1400,0));drain(room,p);near(p.y,BRIDGE_TOP+p.radius);
});
test('Vi Q minimum, maximum, and first champion contact regardless of insertion order',()=>{
  for(const ratio of [0,1]){
    const room=new GameRoom(),p=player(room,'vi');
    p.x=150;p.y=330;assert.ok(startViQCharge(room,p,1100,330));p.viQChargeElapsed=ratio*VI_Q.maxPowerTime;
    assert.ok(releaseViQ(room,p,1100,330));drain(room,p);near(p.x,150+(ratio?725:250));
  }
  const room=new GameRoom(),p=player(room,'vi'),far=player(room,'vayne','red'),close=player(room,'malphite','red');
  p.x=1400;far.x=1570;close.x=1540;
  assert.ok(startViQCharge(room,p,2200,560));p.viQChargeElapsed=VI_Q.maxPowerTime;assert.ok(releaseViQ(room,p,2200,560));
  const farHP=far.hp;drain(room,p);
  near(p.x,1540-p.radius-close.radius-14);assert.equal(far.hp,farHP);assert.ok(close.knockback);
});
test('targeted spells reject empty space and walk into current authoritative range',()=>{
  const room=new GameRoom(),p=player(room,'vayne'),enemy=player(room,'vi','red');enemy.x=p.x+VAYNE_E.range+enemy.radius+1;
  const mp=p.mp;
  assert.equal(executeCast(room,p,'E',enemy.x,enemy.y),false);assert.equal(p.pendingCast,null);
  assert.equal(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id),false);assert.equal(p.mp,mp);assert.equal(p.pendingCast?.targetId,enemy.id);
  enemy.x-=1;assert.ok(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id));assert.equal(room.projectiles[0].kind,'vayne_e');
});
test('Malphite E circle hits hull overlap but excludes one unit beyond range; R clamps to 1000',()=>{
  const room=new GameRoom(),p=player(room,'malphite'),inside=player(room,'vayne','red'),outside=player(room,'vi','red');
  inside.x=p.x+MALPHITE_E.radius+inside.radius;outside.x=p.x+MALPHITE_E.radius+outside.radius+1;
  const hp=inside.hp, hp2=outside.hp;assert.ok(executeCast(room,p,'E'));assert.ok(inside.hp<hp);assert.equal(outside.hp,hp2);
  p.x=500;p.y=330;assert.ok(executeCast(room,p,'R',2400,330));drain(room,p);near(p.x,1500);near(p.y,330);
});
test('Malphite R can ground-cast at own position without drifting; Vi R locks only enemy champions',()=>{
  const room=new GameRoom(),p=player(room,'malphite');p.x=1400;
  assert.ok(executeCast(room,p,'R',p.x,p.y));drain(room,p);near(p.x,1400);near(p.y,560);
  const vi=player(room,'vi'),enemy=player(room,'vayne','red');vi.x=1400;enemy.x=vi.x+VI_R.range+enemy.radius+1;
  assert.equal(executeCast(room,vi,'R',enemy.x,enemy.y,enemy.id),false);enemy.x-=1;
  assert.ok(executeCast(room,vi,'R',enemy.x,enemy.y,enemy.id));drain(room,vi);near(enemy.x-vi.x,vi.radius+enemy.radius);
});
test('walking automatically routes around friendly nexus on center line',()=>{
  const room=new GameRoom(),p=player(room,'vayne');p.x=BLUE_FOUNTAIN.spawnX;p.y=BLUE_FOUNTAIN.spawnY;
  for(let i=0;i<200;i++){const next=walkToward(room,p.x,p.y,800,560,p.radius,11);p.x=next.x;p.y=next.y;}
  near(p.x,800,1);near(p.y,560,1);
});
test('geometry advertised to the client uses the authoritative skill tables',()=>{
  assert.equal(getSkillGeometry('vayne','Q')?.range,VAYNE_Q.dashDist);
  assert.equal(getSkillGeometry('vayne','E')?.range,VAYNE_E.range);
  assert.equal(getSkillGeometry('malphite','R')?.radius,MALPHITE_R.radius);
  assert.equal(getSkillGeometry('vi','Q')?.minRange,VI_Q.minDist);
  assert.equal(getSkillGeometry('vi','Q')?.range,VI_Q.maxDist);
  assert.equal(getSkillGeometry('vi','R')?.range,VI_R.range);
});

test('Vayne E knockback travels 475, stops at exact wall and applies stun',()=>{
  const room=new GameRoom(),p=player(room,'vayne'),enemy=player(room,'vi','red');
  enemy.x=1500;enemy.y=400;
  startKnockback(room,enemy,1200,400,VAYNE_E.knockbackDist,true,50,p.id);
  for(let i=0;i<100&&enemy.knockback;i++)updateUnitKnockback(room,enemy,DT);
  near(enemy.x,1975);
  enemy.x=1500;enemy.y=BRIDGE_TOP+enemy.radius+75;
  startKnockback(room,enemy,1500,enemy.y+300,VAYNE_E.knockbackDist,true,50,p.id);
  for(let i=0;i<100&&enemy.knockback;i++)updateUnitKnockback(room,enemy,DT);
  near(enemy.y,BRIDGE_TOP+enemy.radius);assert.equal(enemy.ccHardType,'stun');
});
test('Malphite Q uses 625 plus victim hull; Vi E cone extends from primary victim, not caster',()=>{
  const room=new GameRoom(),mal=player(room,'malphite'),primary=player(room,'vayne','red');
  primary.x=mal.x+MALPHITE_Q.range+primary.radius+1;
  assert.equal(executeCast(room,mal,'Q',primary.x,primary.y,primary.id),false);
  primary.x-=1;assert.ok(executeCast(room,mal,'Q',primary.x,primary.y,primary.id));
  const vi=player(room,'vi'),a=player(room,'vayne','red'),b=player(room,'vayne','red'),behind=player(room,'vayne','red');
  vi.x=1100;primary.x=1200;a.x=primary.x+VI_E.coneLength+a.radius;
  b.x=primary.x+VI_E.coneLength+b.radius+1;behind.x=1150;
  const ah=a.hp,bh=b.hp,ch=behind.hp;
  triggerViEShockwave(room,vi,primary);
  assert.ok(a.hp<ah);assert.equal(b.hp,bh);assert.equal(behind.hp,ch);
});

test('skill points can be spent while alive or waiting to respawn, never twice or on invalid keys',()=>{
  const room=new GameRoom(),p=player(room,'vayne');
  p.skillPoints=2;p.ranks.Q=1;p.ranks.W=1;
  const upgrade=(skill:string)=>room.handleMessage(p.id,JSON.stringify({type:'level_up',skill}));
  upgrade('Q');assert.equal(p.ranks.Q,2);assert.equal(p.skillPoints,1);
  p.alive=false;p.hp=0;
  upgrade('invalid');assert.equal(p.skillPoints,1);
  upgrade('W');assert.equal(p.ranks.W,2);assert.equal(p.skillPoints,0);
  upgrade('W');assert.equal(p.ranks.W,2);assert.equal(p.skillPoints,0);
});

test('turret can acquire every player within its advertised radius, including hull overlap',()=>{
  const room=new GameRoom(),p=player(room,'vayne');
  const tower=room.structures.get('red_turret')!;
  // Vayne's max attack distance must be well inside turret acquisition range.
  p.x=tower.x-p.stats.range-tower.radius;p.y=tower.y;
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:tower.id}));
  room.step(DT);
  assert.equal(tower.targetId,p.id);
  assert.ok(room.projectiles.some(pr=>pr.kind==='turret_shot'&&pr.targetId===p.id));
  p.x=tower.x-tower.range-p.radius;
  room.step(DT);assert.equal(tower.targetId,p.id);
  p.x-=10;p.attackTargetId=null;p.moveTarget=null;
  room.step(DT);assert.equal(tower.targetId,null);
});

test('Vayne Q remains directional near the cursor and stealth starts after the roll',()=>{
  const room=new GameRoom(),p=player(room,'vayne');
  p.vayneRRemaining=8;
  assert.ok(executeCast(room,p,'Q',p.x+10,p.y));
  assert.equal(p.invisibleRemaining,0);
  drain(room,p);near(p.x,1400+VAYNE_Q.dashDist);
  assert.equal(p.invisibleRemaining,VAYNE_Q.invisDuration);
  assert.equal(p.vayneQEmpowerTimer,3);
  assert.ok(p.vayneQWaitingCd);
});

test('base champion walking is slowed by 25 percent without changing the relative speeds',()=>{
  for(const hero of ['vayne','malphite','vi'] as const){
    const room=new GameRoom(),p=player(room,hero);
    const start=p.x;
    room.handleMessage(p.id,JSON.stringify({type:'move',x:start+400,y:p.y}));
    room.step(DT);
    near(p.stats.ms,CHAMPIONS[hero].ms*.75);
    near(p.x-start,CHAMPIONS[hero].ms*.75*DT);
  }
});
