import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {DT,LANE_Y} from '../src/constants.js';
import type {PlayerEntity} from '../src/types.js';

function training(noCooldown=false,bOffset={x:60,y:52}){
  const room=new GameRoom(true);
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const id=room.handleConnect(ws,true);
  const send=(m:object)=>room.handleMessage(id,JSON.stringify(m));
  send({type:'join',username:'Talon QA',championId:'talon',team:'blue'});
  const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;
  send({type:'dev_max_skills'});send({type:'dev_options',noCooldown,infiniteResource:true});
  send({type:'dev_dummy',x:p.x+60,y:p.y});
  send({type:'dev_dummy',x:p.x+bOffset.x,y:p.y+bOffset.y});
  const [a,b]=[...room.players.values()].filter(v=>v.trainingDummy);assert.ok(a&&b);
  return {room,p,a,b,send};
}
function until(room:GameRoom,fn:()=>boolean,seconds=2){
  for(let i=0;i<seconds/DT;i++){if(fn())return;room.step(DT);}
  assert.ok(fn(),'condition not reached');
}
function hoverQ(send:(m:object)=>void,target:PlayerEntity){
  send({type:'cast',skill:'Q',targetX:target.x,targetY:target.y,targetId:target.id});
}
function attack(room:GameRoom,p:PlayerEntity,target:PlayerEntity,send:(m:object)=>void){
  const hp=target.hp;send({type:'attack',targetId:target.id});until(room,()=>target.hp<hp);
  assert.equal(p.attackTargetId,target.id);assert.ok(p.aaCooldown>.4);
}
function followAfterRecovery(room:GameRoom,p:PlayerEntity,_target:PlayerEntity){
  const deadline=p.heroState.talonQRecoveryUntilTick,hit=p.heroState.talonQHitTick;
  assert.equal(deadline-hit,3);
  const old=p.heroState.talonNormalHitTick,earliest=Math.max(deadline,room.tick+Math.ceil(Math.max(0,p.aaCooldown)/DT-1e-8));
  while(room.tick<earliest-1){room.step(DT,false);assert.ok(p.aaWindup<=0);assert.equal(p.heroState.talonNormalHitTick,old);}
  until(room,()=>p.aaWindup>0);assert.ok(room.tick>=earliest&&room.tick<=earliest+1);
  until(room,()=>p.heroState.talonNormalHitTick!==old);
  assert.ok(room.tick>earliest);assert.ok(p.aaCooldown>0);
}
test('AA→move/stop→hovered Q causes immediate Q and a complete recovery before AA',()=>{
  for(const order of ['move','stop'] as const){
    const {room,p,a,send}=training();attack(room,p,a,send);
    send(order==='move'?{type:'move',x:2800,y:LANE_Y}:{type:'stop'});
    assert.equal(p.attackTargetId,null);
    const hp=a.hp,tick=room.tick,cd=p.aaCooldown;hoverQ(send,a);assert.equal(p.aaCooldown,cd);
    assert.equal(p.attackTargetId,a.id);assert.equal(p.moveTarget,null);
    assert.ok(a.hp<hp&&p.heroState.talonQ===0,'independent Q hits immediately');
    followAfterRecovery(room,p,a);
    assert.ok(p.heroState.talonQHitTick===tick);
  }
});
test('hovered Q on a fresh nearby target supersedes attack-move and old target A',()=>{
  for(const order of ['attack_move','attack'] as const){
    const {room,p,a,b,send}=training();
    send(order==='attack_move'?{type:'attack_move',x:3400,y:LANE_Y}:{type:'attack',targetId:a.id});
    const hp=b.hp;hoverQ(send,b);
    assert.equal(p.attackTargetId,b.id);assert.equal(p.attackMoveTarget,null);
    until(room,()=>b.hp<hp&&p.heroState.talonQ===0);
    assert.equal(p.attackTargetId,b.id);
  }
});
test('training noCooldown permits Q refresh without changing attack cooldown',()=>{
  const {room,p,a,send}=training(true);
  send({type:'cast',skill:'Q',targetX:p.x,targetY:p.y});
  assert.ok(p.heroState.talonQ>0);assert.equal(p.attackTargetId,null);
  room.step(DT);assert.ok(p.heroState.talonQ>0);
  const hp=a.hp,cd=p.aaCooldown;
  hoverQ(send,a);assert.equal(p.attackTargetId,a.id);assert.equal(p.aaCooldown,cd);
  assert.ok(a.hp<hp&&p.heroState.talonQ===0);
  followAfterRecovery(room,p,a);const after=p.heroState.talonNormalHitTick;assert.ok(p.aaCooldown>.4);
  for(let i=0;i<5;i++)room.step(DT);
  assert.equal(p.heroState.talonNormalHitTick,after,'no duplicate attack before cooldown');
});
test('production cooldown still rejects refresh while armed',()=>{
  const {room,p,a,send}=training(false);
  send({type:'dev_options',noCooldown:false,infiniteResource:false});
  send({type:'cast',skill:'Q'});assert.ok(p.heroState.talonQ>0);
  const cooldown=p.cooldowns.Q,mp=p.mp;
  hoverQ(send,a);
  assert.equal(p.attackTargetId,null);assert.equal(p.cooldowns.Q,cooldown);assert.equal(p.mp,mp);
});
test('unavailable hovered targets cannot steal movement or cause a distant Q attack',()=>{
  for(const reason of ['far','hidden','dead','friendly','missing','no-hover'] as const){
    const {room,p,a,send}=training();
    if(reason==='far')a.x=p.x+p.stats.range+a.radius+.2;
    if(reason==='hidden')a.invisibleRemaining=2;
    if(reason==='dead')a.alive=false;
    if(reason==='friendly')a.team=p.team;
    send({type:'move',x:2750,y:LANE_Y});
    const hp=a.hp,tick=room.tick;
    if(reason==='missing')send({type:'cast',skill:'Q',targetId:'missing'});
    else if(reason==='no-hover')send({type:'cast',skill:'Q'});
    else hoverQ(send,a);
    assert.equal(p.attackTargetId,null,reason);assert.equal(p.moveTarget?.x,2750,reason);
    until(room,()=>room.tick-tick>=7);
    assert.equal(p.attackTargetId,null,reason);assert.ok(p.x<3000,reason);
    assert.ok(a.hp>=hp,reason);
  }
});
test('subsequent manual move/stop and target leaving range cancels follow-up AA without undoing instant Q',()=>{
  for(const action of ['move','stop','far'] as const){
    const {room,p,a,send}=training();const hp=a.hp;
    hoverQ(send,a);assert.equal(p.attackTargetId,a.id);assert.ok(a.hp<hp);
    const afterQ=a.hp;
    if(action==='move')send({type:'move',x:2750,y:LANE_Y});
    if(action==='stop')send({type:'stop'});
    if(action==='far')a.x=3400;
    for(let i=0;i<8;i++)room.step(DT);
    assert.equal(p.attackTargetId,null,action);assert.ok(a.hp>=afterQ,action);assert.equal(p.heroState.talonQ,0,action);
  }
});
test('committed A windup before hovered Q on B lands ordinary A then Q and AA B, with no extra click',()=>{
  const {room,p,a,b,send}=training();
  send({type:'attack',targetId:a.id});
  until(room,()=>p.aaWindup>0&&p.aaWindup<=2*DT);
  const aHp=a.hp,bHp=b.hp;
  hoverQ(send,b);assert.equal(p.attackTargetId,b.id);assert.ok(p.aaWindup>0);
  until(room,()=>a.hp<aHp);assert.equal(p.heroState.talonQ,0);assert.ok(b.hp<bHp);
  assert.equal(p.heroState.talonQHitTick,room.tick);assert.equal(p.heroState.talonNormalHitTick,room.tick);
  assert.equal(p.attackTargetId,b.id);followAfterRecovery(room,p,b);
});

test('A and Q in the same input batch do not manufacture an initial attack or reset cooldown',()=>{
  const {room,p,a,send}=training();send({type:'attack',targetId:a.id});const cd=p.aaCooldown;
  hoverQ(send,a);assert.equal(p.aaCooldown,cd);assert.equal(p.aaWindup,0);
  assert.equal(p.heroState.talonQHitTick,room.tick);followAfterRecovery(room,p,a);
});
test('Q during each ordinary windup stage preserves natural attack interval',()=>{
  for(const delay of [0,1,2]){
    const {room,p,a,send}=training();send({type:'attack',targetId:a.id});
    until(room,()=>p.aaWindup>0);for(let i=0;i<delay;i++)room.step(DT);
    const cd=p.aaCooldown,w=p.aaWindup;hoverQ(send,a);assert.equal(p.aaCooldown,cd);assert.equal(p.aaWindup,w);
    until(room,()=>p.heroState.talonQ===0);assert.ok(p.aaCooldown>.4);followAfterRecovery(room,p,a);
  }
});
test('empty Q resolves before starting the next ordinary attack; movement remains independent of recovery',()=>{
  const {room,p,a,send}=training();send({type:'cast',skill:'Q'});
  assert.ok(p.heroState.talonQ>0);const hp=a.hp;
  send({type:'attack',targetId:a.id});room.step(DT,false);
  assert.ok(a.hp<hp);assert.equal(p.aaWindup,0);const afterQ=a.hp;
  send({type:'move',x:2700,y:LANE_Y});const x=p.x;room.step(DT,false);
  assert.ok(p.x<x,'Q recovery must not lock walking');assert.ok(a.hp>=afterQ);
});
