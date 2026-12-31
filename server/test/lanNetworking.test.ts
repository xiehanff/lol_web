import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {FixedTickClock} from '../src/fixedTickLoop.js';
import {BattleInputs} from '../src/battleInputs.js';
import {GameRoom} from '../src/gameRoom.js';
import {DT} from '../src/constants.js';
import {SNAPSHOT_BUFFER_LIMIT,SOCKET_BUFFER_LIMIT} from '../src/socketDelivery.js';
import {isBattlePacket} from '../src/packetValidation.js';

test('fixed clock handles timer jitter without drift and caps stalls',()=>{
 const clock=new FixedTickClock(1000/30,0);
 let ticks=0,now=0;
 for(let i=0;i<120;i++){now+=i%2?27:23;ticks+=clock.advance(now);}
 assert.equal(ticks,90);assert.equal(clock.droppedMs,0);
 assert.equal(clock.advance(now+1000),4);assert.ok(clock.droppedMs>850);
 assert.equal(clock.advance(now+1010),0);
});
const socket=()=>({readyState:1,bufferedAmount:0,sent:[] as any[],terminated:false,
  send(raw:string){this.sent.push(decodeTestFrame(this,raw));},terminate(){this.terminated=true;this.readyState=3;}});
test('input FIFO coalesces only adjacent movement, preserves discrete actions and independently budgets peers',()=>{
 const q=new BattleInputs(),a=socket() as unknown as WebSocket,b=socket() as unknown as WebSocket;
 q.enqueue('a',a,{type:'move',x:1,y:1,seq:1});q.enqueue('a',a,{type:'move',x:2,y:2,seq:2});
 q.enqueue('a',a,{type:'cast',skill:'Q',seq:3});q.enqueue('a',a,{type:'move',x:3,y:3,seq:4});
 q.enqueue('a',a,{type:'stop',seq:5});q.enqueue('a',a,{type:'stop',seq:5});
 for(let i=6;i<=14;i++)q.enqueue('a',a,{type:'cast',skill:'W',seq:i});
 q.enqueue('b',b,{type:'stop',seq:1});
 const applied:string[]=[];
 q.drain(()=>true,(id,m)=>applied.push(id+':'+m.seq));
 assert.deepEqual(applied,['a:2','a:3','a:4','a:5','a:6','a:7','b:1']);
 assert.equal(q.ack('a'),7);assert.equal(q.ack('b'),1);
 q.clear('a');q.enqueue('a',b,{type:'stop',seq:1});
 q.drain((_,s)=>s===a,()=>assert.fail('retired transport applied an action'));
 assert.equal(q.ack('a'),0);
});
test('legacy unsequenced moves cannot erase pending sequenced acknowledgement',()=>{
 const q=new BattleInputs(),ws=socket() as unknown as WebSocket;
 q.enqueue('a',ws,{type:'move',x:1,y:1,seq:1});
 q.enqueue('a',ws,{type:'move',x:2,y:2});
 q.enqueue('a',ws,{type:'move',x:3,y:3});
 const applied:number[]=[];q.drain(()=>true,(_,m)=>{if(m.type==='move')applied.push(m.x);});
 assert.deepEqual(applied,[1,3]);assert.equal(q.ack('a'),1);
 q.enqueue('a',ws,{type:'cast_aim',targetX:1,targetY:1,seq:2});
 q.enqueue('a',ws,{type:'cast_aim',targetX:2,targetY:2});
 q.drain(()=>true,()=>{});assert.equal(q.ack('a'),2);
});
test('queue overload is bounded and invalid sequence numbers rejected',()=>{
 const q=new BattleInputs(),ws=socket() as unknown as WebSocket;
 for(let i=1;i<=60;i++)assert.ok(q.enqueue('a',ws,{type:'stop',seq:i}));
 assert.equal(q.enqueue('a',ws,{type:'stop',seq:61}),false);
 for(const seq of [0,-1,1.5,Infinity,'1',Number.MAX_SAFE_INTEGER+1])assert.equal(isBattlePacket({type:'stop',seq}),false);
});
test('catch-up ticks retain events; slow viewer loses only disposable state, not events; ack is private',()=>{
 const room=new GameRoom(),a=socket(),b=socket();
 const aWs=a as unknown as WebSocket,bWs=b as unknown as WebSocket;
 const ai=room.handleConnect(aWs),bi=room.handleConnect(bWs);
 room.handleMessage(ai,JSON.stringify({type:'join',username:'a',championId:'vayne',team:'blue'}));
 room.handleMessage(bi,JSON.stringify({type:'join',username:'b',championId:'vayne',team:'red'}));
 const ap=room.players.get(ai)!;ap.x=3000;ap.y=500;
 room.inputs.enqueue(ai,aWs,{type:'move',x:3300,y:500,seq:10});
 assert.equal(ap.moveTarget,null);room.step(DT,false);assert.ok(ap.x>3000);
 room.emitEffect({kind:'hero_area',x:3000,y:500,telegraph:true,radius:50,duration:.5});
 room.step(DT,false);assert.equal(room.effects.length,1);
 a.bufferedAmount=SNAPSHOT_BUFFER_LIMIT;
 room.step(DT);
 const av=a.sent.at(-1),bv=b.sent.at(-1);
 assert.equal(av.type,'battle_effects');assert.equal(av.effects.length,1);
 assert.equal(bv.type,'snapshot');assert.equal(bv.effects[0].id,av.effects[0].id);
 assert.equal(bv.inputAck,0);assert.equal(bv.prediction.target,null);
 a.bufferedAmount=0;room.step(DT);
 assert.equal(a.sent.at(-1).inputAck,10);assert.ok(a.sent.at(-1).prediction.target);
 assert.deepEqual(a.sent.at(-1).effects,[]);
 a.bufferedAmount=SOCKET_BUFFER_LIMIT;room.step(DT);assert.equal(a.terminated,true);
 assert.equal(b.sent.at(-1).type,'snapshot');
});

test('fixed clock nextDelayMs targets exact next tick deadline',()=>{
 const clock=new FixedTickClock(1000/30,100);
 assert.equal(clock.nextDelayMs(100),34);
 assert.equal(clock.nextDelayMs(115),19);
 assert.equal(clock.nextDelayMs(140),1);
 clock.advance(140);
 assert.ok(clock.nextDelayMs(140)>=26&&clock.nextDelayMs(140)<=28);
});

test('remote player snapshot trims inactive geometry and summoner details while preserving self and active auras',()=>{
 const room=new GameRoom(),a=socket(),b=socket();
 const ai=room.handleConnect(a as unknown as WebSocket),bi=room.handleConnect(b as unknown as WebSocket);
 room.handleMessage(ai,JSON.stringify({type:'join',username:'a',championId:'lux',team:'blue',summoners:['flash','ghost']}));
 room.handleMessage(bi,JSON.stringify({type:'join',username:'b',championId:'vayne',team:'red',summoners:['flash','barrier']}));
 const ap=room.players.get(ai)!,bp=room.players.get(bi)!;
 ap.x=3000;ap.y=500;bp.x=3100;bp.y=500;
 room.step(DT);
 const snapA=a.sent.at(-1),snapB=b.sent.at(-1);
 const selfB=snapB.players.find((p:any)=>p.id===bi);
 const remoteA=snapB.players.find((p:any)=>p.id===ai);
 assert.ok(selfB.summonerSpells?.D.description.length>0);
 assert.ok(selfB.skills.Q.geometry!==undefined);
 assert.equal(remoteA.summonerSpells,undefined);
 assert.equal(remoteA.skills.Q.geometry,undefined);
 assert.equal(remoteA.skills.W.geometry,undefined);
 // Activate ghost on A: remote viewer B must still receive active aura flag
 ap.summonerState['F:ghost']=5;
 room.step(DT);
 const remoteAGhost=b.sent.at(-1).players.find((p:any)=>p.id===ai);
 assert.equal(remoteAGhost.summonerSpells?.F.id,'ghost');
 assert.equal(remoteAGhost.summonerSpells?.F.active,true);
 assert.equal(remoteAGhost.summonerSpells?.F.description,'');
 // A-key attack_move with no acquired target exposes prediction.target
 bp.x=4500;
 room.handleMessage(ai,JSON.stringify({type:'attack_move',x:3800,y:500}));
 room.step(DT);
 assert.ok(a.sent.at(-1).prediction.target!==null);
 // Once an enemy is within acquisition range, attack_move drops prediction.target
 bp.x=3100;
 room.step(DT);
 assert.equal(a.sent.at(-1).prediction.target,null);
});
