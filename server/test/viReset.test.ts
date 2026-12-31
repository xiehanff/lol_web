import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,computeStats} from '../src/combat.js';
import {VI_E,VI_Q,type ChampionId} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
import type {PlayerEntity} from '../src/types.js';
import {releaseViQ} from '../src/viCharge.js';

const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function join(room:GameRoom,championId:ChampionId,team:'blue'|'red',x:number){
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;assert.equal(p.championId,championId);
  p.x=x;p.y=LANE_Y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};
  computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;return p;
}
function send(room:GameRoom,p:PlayerEntity,message:Record<string,unknown>){room.handleMessage(p.id,JSON.stringify(message));}
function until(room:GameRoom,predicate:()=>boolean,message:string,frames=120){
  for(let n=0;n<frames&&!predicate();n++)room.step(DT);
  assert.ok(predicate(),message);
}
function firstAttack(room:GameRoom,p:PlayerEntity,target:PlayerEntity):number{
  const hp=target.hp;
  send(room,p,{type:'attack',targetId:target.id});
  until(room,()=>target.hp<hp,'first ordinary AA never landed');
  assert.ok(p.aaCooldown>.5);
  return p.aaCooldown;
}
function startQ(room:GameRoom,p:PlayerEntity,target:PlayerEntity){send(room,p,{type:'cast_start',skill:'Q',targetX:target.x,targetY:target.y});}
function releaseQ(room:GameRoom,p:PlayerEntity,target:PlayerEntity){send(room,p,{type:'cast_release',skill:'Q',targetX:target.x,targetY:target.y});}

test('Vi actual AA → Q charge/release → AA resets only on release and follows champion hit before the old attack interval',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3055);
  const oldCd=firstAttack(room,p,target);
  const firstHp=target.hp;
  startQ(room,p,target);assert.ok(p.viQCharging);near(p.aaCooldown,oldCd);near(target.hp,firstHp);
  room.step(DT);assert.ok(p.aaCooldown>0);
  const releasedAt=room.time;releaseQ(room,p,target);
  assert.ok(p.dash);assert.equal(p.dash.kind,'vi_q');near(p.aaCooldown,0);
  assert.equal(p.viQCharging,false);near(p.cooldowns.Q,VI_Q.cd[0]);
  until(room,()=>!p.dash,'Q never completed');assert.ok(target.hp<firstHp,'Q did not hit target');
  const afterQ=target.hp;
  until(room,()=>p.aaWindup>0,'Vi did not automatically wind up next attack after Q');
  until(room,()=>target.hp<afterQ,'Vi follow-up AA never landed');
  assert.ok(room.time-releasedAt<oldCd,`next AA lagged behind old cooldown: ${room.time-releasedAt} >= ${oldCd}`);
  assert.equal(p.attackTargetId,target.id);
});

test('Vi actual AA → E → AA starts an empowered attack on the next step instead of waiting for a cast pause',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3055);
  const oldCd=firstAttack(room,p,target),hp=target.hp;
  send(room,p,{type:'cast',skill:'E'});
  near(p.aaCooldown,0);assert.ok(p.viEEmpowered);assert.equal(p.viECharges,VI_E.maxCharges-1);
  room.step(DT);assert.ok(p.aaWindup>0,'E inserted a needless pre-AA cast pause');
  assert.ok(p.aaEmpoweredSnapshot);
  const releasedAt=room.time;
  until(room,()=>!p.viEEmpowered,'empowered attack did not land');
  assert.ok(target.hp<hp);assert.ok(room.time-releasedAt<oldCd);
  assert.equal(p.attackTargetId,target.id);
});

test('Vi Q rejects malformed release and hard-control interruption never grants a free AA reset',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3055);
  const oldCd=firstAttack(room,p,target);
  startQ(room,p,target);assert.ok(p.viQCharging);
  assert.equal(releaseViQ(room,p,Number.NaN,target.y),false);
  near(p.aaCooldown,oldCd);assert.equal(p.dash,null);assert.ok(p.viQCharging);
  assert.ok(applyCC(room,p,'stun',.7,0,target.id));assert.equal(p.viQCharging,false);
  releaseQ(room,p,target);near(p.aaCooldown,oldCd);assert.equal(p.dash,null);
  near(p.cooldowns.Q,VI_Q.interruptedCooldown);
});

test('Vi Q held beyond the existing timeout cancels rather than launching from a stale release',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3055);
  firstAttack(room,p,target);const hp=target.hp;
  startQ(room,p,target);assert.ok(p.viQCharging);
  send(room,p,{type:'stop'});
  until(room,()=>!p.viQCharging,'Q did not time out',Math.ceil(VI_Q.maxChargeTime/DT)+2);
  assert.equal(p.dash,null);assert.equal(p.aaCooldown,0,'ordinary cooldown elapsed naturally during four-second charge');
  near(p.cooldowns.Q,VI_Q.interruptedCooldown);
  releaseQ(room,p,target);assert.equal(p.dash,null);near(p.cooldowns.Q,VI_Q.interruptedCooldown);
  assert.equal(p.attackTargetId,null);assert.ok(target.hp>=hp);
});

test('Vi Q locks on the champion it actually hits, not the previously attacked different target',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),previous=join(room,'vayne','red',3055),hit=join(room,'garen','red',3160);
  firstAttack(room,p,previous);previous.y+=200;
  const previousHp=previous.hp;
  startQ(room,p,hit);releaseQ(room,p,hit);
  until(room,()=>!p.dash,'Q did not reach hit target');const hitHp=hit.hp;
  until(room,()=>p.aaWindup>0,'Q did not queue the struck champion');
  assert.equal(p.aaWindupTargetId,hit.id);
  until(room,()=>hit.hp<hitHp,'follow-up damage did not land on struck champion');
  assert.ok(previous.hp>=previousHp,'old attack target was incorrectly damaged');
});

test('Vi E empowerment preserves a newer explicit move rather than forcing the old target',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3055);
  firstAttack(room,p,target);const hp=target.hp,x=p.x;
  send(room,p,{type:'cast',skill:'E'});
  send(room,p,{type:'move',x:p.x-120,y:p.y});
  for(let i=0;i<10;i++)room.step(DT);
  assert.ok(p.x<x);assert.equal(p.attackTargetId,null);assert.ok(p.viEEmpowered);
  assert.ok(target.hp>=hp);
  send(room,p,{type:'attack',targetId:target.id});
  until(room,()=>!p.viEEmpowered,'newly chosen attack did not consume E');
  assert.ok(target.hp<hp);
});

test('Vi Q canceled by hard control after release cannot complete its dash, damage or force a stale follow-up',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3055);
  firstAttack(room,p,target);target.x=3160;
  startQ(room,p,target);releaseQ(room,p,target);assert.ok(p.dash);
  assert.equal(p.aaCooldown,0,'successful release still paid its AA reset');
  const x=p.x,hp=target.hp;
  assert.ok(applyCC(room,p,'stun',.3,0,target.id));assert.equal(p.dash,null);
  for(let i=0;i<25;i++)room.step(DT);
  near(x,p.x);assert.ok(target.hp>=hp);assert.equal(p.attackTargetId,null);assert.equal(p.aaWindup,0);
  assert.ok(p.cooldowns.Q>0,'successful canceled dash remains on full skill cooldown');
});

test('Vi Q impact cannot override a newer explicit move or stop issued during dash',()=>{
  for(const move of [true,false]){
    const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3055);
    firstAttack(room,p,target);target.x=3160;
    startQ(room,p,target);releaseQ(room,p,target);assert.ok(p.dash);
    const hp=target.hp;
    send(room,p,move?{type:'move',x:p.x-150,y:p.y}:{type:'stop'});
    until(room,()=>!p.dash,'Vi Q did not finish');assert.ok(target.hp<hp,'Q impact did not occur');
    const x=p.x;
    for(let i=0;i<15;i++)room.step(DT);
    assert.equal(p.attackTargetId,null);assert.equal(p.aaWindup,0);
    if(move)assert.ok(p.x<x,'newer manual movement was lost');
    else near(p.x,x);
  }
});

test('Vi E while already walking after a recent AA preserves every movement tick and next attack empowerment',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3055);
  firstAttack(room,p,target);
  const retreat=p.x-220;
  send(room,p,{type:'move',x:retreat,y:p.y});
  room.step(DT);
  assert.ok(p.moveTarget);assert.equal(p.anim,'walk');
  const oldHp=target.hp;
  let previous=p.x;
  send(room,p,{type:'cast',skill:'E'});
  assert.ok(p.viEEmpowered);near(p.aaCooldown,0);
  for(let i=0;i<8;i++){
    room.step(DT);
    assert.ok(p.x<previous,'E interrupted existing move');near(previous-p.x,p.stats.ms*DT);
    assert.equal(p.anim,'walk');assert.equal(p.attackTargetId,null);assert.equal(p.moveTarget?.x,retreat);
    previous=p.x;
  }
  assert.ok(target.hp>=oldHp);
  assert.ok(p.viEEmpowered);
  send(room,p,{type:'attack',targetId:target.id});
  until(room,()=>!p.viEEmpowered,'new deliberate target should still consume E');
  assert.ok(target.hp<oldHp);
});
test('Vi valid key release under root or silence ends charge without dash or attack reset',()=>{
 for(const control of ['root','silence'] as const){
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3250);
  const before=p.mp;startQ(room,p,target);assert.ok(p.viQCharging);
  p.aaCooldown=1;
  assert.ok(applyCC(room,p,control,.8,0,target.id));
  releaseQ(room,p,target);
  assert.equal(p.viQCharging,false,control);assert.equal(p.dash,null);near(p.aaCooldown,1);
  near(p.cooldowns.Q,VI_Q.interruptedCooldown);
  near(p.mp,before-VI_Q.mana[p.ranks.Q-1]*(1-VI_Q.interruptedManaRefund));
  const mp=p.mp;releaseQ(room,p,target);near(p.mp,mp);
 }
});
test('fast Vi keyboard tap queued start and release in the same tick launches exactly once',()=>{
 const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3400);
 const mp=p.mp;
 room.inputs.enqueue(p.id,p.ws,{type:'cast_start',skill:'Q',targetX:target.x,targetY:target.y,seq:1});
 room.inputs.enqueue(p.id,p.ws,{type:'cast_release',skill:'Q',targetX:target.x,targetY:target.y,seq:2});
 room.step(DT,false);
 assert.equal(p.viQCharging,false);assert.equal(p.dash?.kind,'vi_q');assert.equal(room.inputs.ack(p.id),2);
 assert.ok(p.mp<mp);const cd=p.cooldowns.Q;
 room.handleMessage(p.id,JSON.stringify({type:'cast_release',skill:'Q',targetX:target.x,targetY:target.y}));
 assert.equal(p.cooldowns.Q,cd);
});

test('Vi interrupted Q cannot resurrect an earlier chase after control expires',()=>{
 for(const mode of ['root','silence','stun','timeout'] as const){
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3055);
  firstAttack(room,p,target);
  send(room,p,{type:'stop'});startQ(room,p,target);
  assert.ok(p.viQCharging,mode);
  if(mode==='timeout')until(room,()=>!p.viQCharging,'charge timed out',Math.ceil(VI_Q.maxChargeTime/DT)+2);
  else{
   assert.ok(applyCC(room,p,mode,.2,0,target.id));
   if(mode!=='stun')releaseQ(room,p,target);
  }
  assert.equal(p.viQCharging,false,mode);
  for(let i=0;i<30;i++)room.step(DT);
  assert.equal(p.attackTargetId,null,mode);assert.equal(p.aaWindup,0,mode);
 }
});

test('Vi V2 E impact retains an authoritative visual cue after empowerment is consumed, then clears on ordinary attack',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'vayne','red',3055);
  const seen:{phase?:string;cue?:boolean;armed:boolean}[]=[];
  p.ws.send=((raw:string)=>{
    const data=decodeTestFrame(p.ws,raw);
    if(data.type!=='snapshot')return;
    const s=data.players.find((x:{id:string})=>x.id===p.id);
    if(s)seen.push({phase:s.attackPhase,cue:s.viEAttack,armed:s.viEEmpowered});
  }) as typeof p.ws.send;
  send(room,p,{type:'cast',skill:'E'});send(room,p,{type:'attack',targetId:target.id});
  until(room,()=>!p.viEEmpowered,'E never consumed');
  for(let i=0;i<35;i++)room.step(DT);
  assert.ok(seen.some(s=>s.phase==='attack'&&s.cue&&!s.armed),'E attack pose disappears on actual hit');
  assert.ok(seen.some(s=>s.phase==='attack'&&!s.cue&&!s.armed),'next normal AA retained E visual cue');
});


test('Vi AA → E → AA → E → AA consumes both charges and resets immediately without a hidden one-second gate',()=>{
 const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'garen','red',3055);
 firstAttack(room,p,target);const hp=target.hp;
 send(room,p,{type:'cast',skill:'E'});until(room,()=>!p.viEEmpowered,'first empowered hit');
 assert.ok(target.hp<hp);assert.ok(p.aaCooldown>0);const old=p.aaCooldown,hp2=target.hp;
 send(room,p,{type:'cast',skill:'E'});assert.ok(p.viEEmpowered);near(p.aaCooldown,0);assert.equal(p.viECharges,0);
 const at=room.time;until(room,()=>!p.viEEmpowered,'second empowered hit');assert.ok(target.hp<hp2);assert.ok(room.time-at<old);
});

test('Vi E pressed just before authoritative AA impact preserves the committed strike and immediately empowers the next AA',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),target=join(room,'garen','red',3055);
  send(room,p,{type:'attack',targetId:target.id});
  room.step(DT);assert.ok(p.aaWindup>0);
  until(room,()=>p.aaWindup<=DT+1e-6,'ordinary AA did not enter last windup tick');
  assert.ok(p.aaWindup>0);const windup=p.aaWindup,hp=target.hp,oldCd=p.aaCooldown;
  // Input comes from the real sequenced queue just before the server resolves the old swing.
  room.inputs.enqueue(p.id,p.ws,{type:'cast',skill:'E',seq:1});
  room.step(DT,false);
  assert.equal(room.inputs.ack(p.id),1);
  assert.ok(target.hp<hp,'old ordinary attack was lost when E arrived before impact');
  assert.ok(p.viEEmpowered,'old attack consumed E rather than the next attack');
  assert.equal(p.aaEmpoweredSnapshot,false);
  near(p.aaCooldown,0);
  const firstHp=target.hp,firstAt=room.time;
  room.step(DT,false);assert.ok(p.aaWindup>0);
  assert.equal(p.aaEmpoweredSnapshot,true);
  until(room,()=>!p.viEEmpowered,'next attack failed to consume E');
  assert.ok(target.hp<firstHp);
  assert.ok(room.time-firstAt<oldCd);
  assert.ok(windup>0);
});

test('Vi E preserves the latest explicit attack target instead of returning to the recent previously hit enemy',()=>{
  const room=new GameRoom(),p=join(room,'vi','blue',3000),previous=join(room,'vayne','red',3055),next=join(room,'garen','red',2945);
  firstAttack(room,p,previous);const oldHp=previous.hp,nextHp=next.hp;
  send(room,p,{type:'attack',targetId:next.id});
  send(room,p,{type:'cast',skill:'E'});
  room.step(DT);
  assert.equal(p.aaWindupTargetId,next.id);
  until(room,()=>!p.viEEmpowered,'next explicit attack did not consume E');
  assert.ok(next.hp<nextHp);assert.ok(previous.hp>=oldHp);
});
