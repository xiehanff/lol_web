import {offsetFromRay} from './projectileRayFixture.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {abilitySnapshot,updateAbilityRuntime} from '../src/heroRuntime.js';
import {updatePlayerDash} from '../src/skills.js';
import {getSkillGeometry,VI_Q,type ChampionId} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
import lucian from '../src/config/lucian.json' with {type:'json'};
import lee from '../src/config/leesin.json' with {type:'json'};
import blitz from '../src/config/blitzcrank.json' with {type:'json'};

function player(room:GameRoom,championId:ChampionId,team:'blue'|'red',x=3000,y=LANE_Y){
  const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;assert.equal(p.championId,championId);
  p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);
  p.hp=1000;p.mp=p.stats.maxMp;room.minions.clear();return p;
}
function cast(room:GameRoom,p:ReturnType<typeof player>,skill:'Q'|'R',targetX:number,targetY:number){
  const mark=p.championId==='leesin'&&skill==='Q'?room.buildSkillState(p,'Q').markedCast:undefined;
  room.handleMessage(p.id,JSON.stringify({type:'cast',skill,targetX,targetY,...(p.championId==='leesin'&&skill==='Q'?{castPhase:mark?'lee_q2':'lee_q1',targetId:mark?.targetId}:{})}));
}
function viCharge(room:GameRoom,p:ReturnType<typeof player>,ratio:number){
  room.handleMessage(p.id,JSON.stringify({type:'cast_start',skill:'Q',targetX:3900,targetY:p.y}));
  assert.equal(p.viQCharging,true);p.viQChargeElapsed=ratio*VI_Q.maxPowerTime;
  room.handleMessage(p.id,JSON.stringify({type:'cast_release',skill:'Q',targetX:3900,targetY:p.y}));
  assert.equal(p.viQCharging,false);assert.ok(p.dash);
}
function drain(room:GameRoom,p:ReturnType<typeof player>){
  for(let i=0;i<120&&p.dash;i++)updatePlayerDash(room,p,DT);assert.equal(p.dash,null);
}
function near(a:number,b:number){assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);}

test('Lucian R +40% corridor: boundary previously missed now hits; snapshot radius agrees with geometry',()=>{
  const radius=lucian.skills.R.params.corridorRadius;
  near(radius,17*1.4);assert.equal(lucian.skills.R.params.speed,1550);
  for(const hit of [true,false]){
    const room=new GameRoom(),p=player(room,'lucian','blue'),enemy=player(room,'vayne','red',3300);

    cast(room,p,'R',3600,LANE_Y);
    assert.equal(room.buildSkillState(p,'R').geometry?.corridorRadius,radius);
    const shot=abilitySnapshot(room,'blue').projectiles.find(pr=>pr.visual==='lucian_r');
    assert.equal(shot?.radius,radius);near(Math.hypot(shot!.vx,shot!.vy),1550);offsetFromRay(shot!,enemy,enemy.radius+(hit?19:radius+.5));
    updateAbilityRuntime(room,.5);
    assert.equal(enemy.hp<1000,hit);
  }
});

test('Vi Q +30% full charge range and tap range, +20% extra corridor actual edge hit/miss',()=>{
  near(24+VI_Q.corridorRadius,(24+5.6)*1.2);near(VI_Q.minDist,100*1.3);near(VI_Q.maxDist,290*1.3);
  for(const ratio of [0,.5,1]){
    const room=new GameRoom(),p=player(room,'vi','blue');
    viCharge(room,p,ratio);
    const geometry=room.buildSkillState(p,'Q').geometry!;
    near(geometry.range,VI_Q.maxDist);near(geometry.minRange!,VI_Q.minDist);near(geometry.corridorRadius!,VI_Q.corridorRadius);
    const expected=VI_Q.minDist+(VI_Q.maxDist-VI_Q.minDist)*ratio;
    near(p.dash!.maxDist,expected);near(p.dash!.speed,VI_Q.dashSpeed);drain(room,p);near(p.x,3000+expected);
  }
  for(const hit of [true,false]){
    const room=new GameRoom(),p=player(room,'vi','blue'),enemy=player(room,'vayne','red',3300);
    enemy.y=LANE_Y+p.radius+enemy.radius+(hit?9:VI_Q.corridorRadius+.4);
    viCharge(room,p,1);drain(room,p);assert.equal(enemy.hp<1000,hit);
    if(!hit)near(p.x,3000+VI_Q.maxDist);
  }
});

test('Lee Q +30% on both parts: new distance hits, recast reaches target previously out of range then rejects beyond new edge',()=>{
  const q=lee.skills.Q.params;
  near(q.range,432*1.3);near(q.recastRange,540*1.3);
  assert.equal(getSkillGeometry('leesin','Q')?.range,q.range);
  for(const hit of [true,false]){
    const room=new GameRoom(),p=player(room,'leesin','blue'),enemy=player(room,'vayne','red',3000+(hit?515:q.range+40));
    if(!hit)enemy.x=3000+q.range+enemy.radius+q.corridorRadius+2;
    cast(room,p,'Q',3900,LANE_Y);
    assert.equal(room.buildSkillState(p,'Q').geometry?.range,q.range);
    const shot=abilitySnapshot(room,'blue').projectiles.find(pr=>pr.visual==='leesin_q');
    near(Math.hypot(shot!.vx,shot!.vy),q.speed);
    updateAbilityRuntime(room,1);
    assert.equal(enemy.hp<1000,hit);
    if(hit){
      const snapshot=room.buildSkillState(p,'Q');
      assert.deepEqual(snapshot.markedCast,{targetId:enemy.id,range:q.recastRange});assert.equal(snapshot.geometry?.range,q.recastRange);
      enemy.x=3000+q.recastRange+enemy.radius+1;cast(room,p,'Q',enemy.x,enemy.y);assert.equal(p.dash,null);
      enemy.x=3650;const hp=enemy.hp;cast(room,p,'Q',enemy.x,enemy.y);assert.ok(p.dash);drain(room,p);
      assert.ok(enemy.hp<hp);near(p.x,enemy.x-enemy.radius-p.radius);
    }
  }
});

test('Blitz Q widened 20%: collision includes new strip and rejects target beyond new width',()=>{
  const q=blitz.skills.Q.params;near(q.corridorRadius,14*1.2);assert.equal(q.speed,1050);
  for(const hit of [true,false]){
    const room=new GameRoom(),p=player(room,'blitzcrank','blue'),enemy=player(room,'vayne','red',3300);

    cast(room,p,'Q',3800,LANE_Y);
    assert.equal(room.buildSkillState(p,'Q').geometry?.corridorRadius,q.corridorRadius);
    const shot=abilitySnapshot(room,'blue').projectiles.find(pr=>pr.visual==='blitz_hook');
    assert.equal(shot?.radius,q.corridorRadius);near(Math.hypot(shot!.vx,shot!.vy),q.speed);offsetFromRay(shot!,enemy,enemy.radius+(hit?15.5:q.corridorRadius+.5));
    updateAbilityRuntime(room,1);
    assert.equal(enemy.hp<1000,hit);assert.equal(!!enemy.knockback,hit);
  }
});
