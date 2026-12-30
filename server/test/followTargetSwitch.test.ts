import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {DT,LANE_Y} from '../src/constants.js';
import {applyCC} from '../src/combat.js';
import type {ChampionId} from '../src/champions.js';
import type {PlayerEntity} from '../src/types.js';

function training(hero:ChampionId,bx=3300,by=LANE_Y){
  const room=new GameRoom(true);
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const id=room.handleConnect(ws,true),send=(m:object)=>room.handleMessage(id,JSON.stringify(m));
  send({type:'join',username:'Tester',championId:hero,team:'blue'});
  const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;
  send({type:'dev_max_skills'});
  send({type:'dev_options',noCooldown:false,infiniteResource:true});
  send({type:'dev_dummy',x:3065,y:LANE_Y});
  send({type:'dev_dummy',x:bx,y:by});
  const [a,b]=[...room.players.values()].filter(v=>v.trainingDummy);
  assert.ok(a&&b);return {room,p,a,b,send};
}
function until(room:GameRoom,condition:()=>boolean,seconds=3){
  for(let i=0;i<seconds/DT;i++){if(condition())return;room.step(DT);}
  assert.ok(condition(),'condition not reached');
}
function basic(room:GameRoom,p:PlayerEntity,t:PlayerEntity,send:(m:object)=>void){
  const hp=t.hp;send({type:'attack',targetId:t.id});until(room,()=>t.hp<hp);
  assert.equal(p.attackTargetId,t.id);
}
const cast=(send:(m:object)=>void,skill:string,t:PlayerEntity)=>send({type:'cast',skill,targetX:t.x,targetY:t.y,targetId:t.id});
test('real training Vi R hits A in its path, then follows and auto attacks selected B, not A',()=>{
  const {room,p,a,b,send}=training('vi',3260);
  basic(room,p,a,send);const oldA=a.hp,oldB=b.hp;
  cast(send,'R',b);assert.equal(p.dash?.kind,'vi_r');
  until(room,()=>p.dash===null);assert.ok(a.hp<oldA,'A should take path damage');
  assert.ok(b.hp<oldB,'B should take impact');
  const impactB=b.hp,impactA=a.hp;
  until(room,()=>p.attackTargetId===b.id);
  until(room,()=>b.hp<impactB);
  assert.ok(a.hp>=impactA,'not a second AA against A');
});
test('manual move, stop or attack after Vi R begins wins over delayed impact',()=>{
  for(const type of ['move','stop','attack'] as const){
    const {room,p,a,b,send}=training('vi',3280);basic(room,p,a,send);
    cast(send,'R',b);assert.ok(p.dash);
    send(type==='attack'?{type,targetId:a.id}:type==='move'?{type,x:2800,y:LANE_Y}:{type});
    const hp=b.hp;
    until(room,()=>!p.dash);assert.ok(b.hp<hp);
    room.step(DT);
    assert.equal(p.attackTargetId,type==='attack'?a.id:null);
  }
});
test('targeted dash that loses target before impact never returns to stale A',()=>{
  const {room,p,a,b,send}=training('vi',3290);basic(room,p,a,send);
  cast(send,'R',b);assert.ok(p.dash);
  b.alive=false;room.step(DT);room.step(DT);
  assert.equal(p.attackTargetId,null);
});
test('out of range targeted Vi R replaces older order, then follows B after automatic cast',()=>{
  const {room,p,a,b,send}=training('vi',4050);basic(room,p,a,send);
  cast(send,'R',b);assert.equal(p.pendingCast?.targetId,b.id);
  until(room,()=>!!p.dash,7);until(room,()=>!p.dash);until(room,()=>p.attackTargetId===b.id);
});
test('new successful skill invalidates old projectile but invalid cast leaves current follow intact',()=>{
  for(const valid of [true,false]){
    const {room,p,a,b,send}=training('lux',3350,LANE_Y+90);
    basic(room,p,a,send);
    cast(send,'Q',b);
    const before=b.hp;
    if(valid){send({type:'cast',skill:'W',targetX:p.x,targetY:p.y});}
    else{p.cooldowns.W=20;send({type:'cast',skill:'W',targetX:p.x,targetY:p.y});}
    until(room,()=>b.hp<before);
    for(let i=0;i<9;i++)room.step(DT);
    assert.equal(p.attackTargetId,valid?a.id:b.id);
  }
});
test('explicit preferred skillshot target B wins despite piercing A first',()=>{
  const {room,p,a,b,send}=training('lux',3300);
  basic(room,p,a,send);
  const before=b.hp;
  cast(send,'Q',b);until(room,()=>b.hp<before);until(room,()=>p.attackTargetId===b.id);
});
test('delayed Lucian Q switches to the selected B rather than first collateral A',()=>{
  const {room,p,a,b,send}=training('lucian',3220);
  basic(room,p,a,send);const hp=b.hp;
  cast(send,'Q',b);until(room,()=>b.hp<hp);until(room,()=>p.attackTargetId===b.id);
});
test('manual Lux E recast is a new deliberate attack, unlike old automatic zone expiry',()=>{
  const {room,p,a,b,send}=training('lux',3320,LANE_Y+90);
  basic(room,p,a,send);
  cast(send,'E',b);until(room,()=>p.heroState.luxE>0);
  send({type:'attack',targetId:a.id});
  const hp=b.hp;
  cast(send,'E',b);
  until(room,()=>b.hp<hp);until(room,()=>p.attackTargetId===b.id);
});
test('controlled caster at impact does not acquire a new combat target',()=>{
  const {room,p,a,b,send}=training('lux',3320,LANE_Y+90);
  basic(room,p,a,send);cast(send,'Q',b);applyCC(room,p,'stun',1,0);
  const hp=b.hp;until(room,()=>b.hp<hp);assert.notEqual(p.attackTargetId,b.id);
});
