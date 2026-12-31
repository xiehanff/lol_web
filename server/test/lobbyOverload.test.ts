import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {LobbyCoordinator} from '../src/lobbyCoordinator.js';
import type {DiagnosticSink} from '../src/diagnosticLog.js';

function socket(throwOnClose=false){
 return {readyState:1,sent:[] as any[],closes:0,terminates:0,code:0,
  send(raw:string){this.sent.push(JSON.parse(raw));},
  close(code:number){this.closes++;this.code=code;if(throwOnClose)throw Error('close failed');},
  terminate(){this.terminates++;}
 };
}
test('rate limited peer is detached once even when socket close throws',()=>{
 const logs:{event:string;fields:unknown}[]=[];
 const log:DiagnosticSink=(event,fields)=>logs.push({event,fields});
 const lobby=new LobbyCoordinator(false,()=>0,log);
 const raw=socket(true),ws=raw as unknown as WebSocket;
 lobby.attach(ws);lobby.message(ws,JSON.stringify({type:'hello',snapshotProtocol:2}));
 lobby.message(ws,JSON.stringify({type:'room_create',name:'test'}));
 const room=[...lobby.rooms.values()][0];
 try{
  for(let i=0;i<250;i++)lobby.message(ws,JSON.stringify({type:'ping',t:0}));
  assert.equal(raw.closes,1);assert.equal(raw.terminates,1);assert.equal(raw.code,1013);
  assert.equal(lobby.playerCount,0);assert.equal(lobby.rooms.has(room.id),false);
  assert.deepEqual(logs.filter(e=>e.event==='peer_rate_limited').map(e=>e.fields),[{roomId:room.id,playerId:undefined}]);
 }finally{lobby.stop();}
});
test('input overflow immediately clears retired player queue and permits token resume',()=>{
 const lobby=new LobbyCoordinator(false,()=>0);
 const raw=socket(),ws=raw as unknown as WebSocket;
 const msg=(data:object)=>lobby.message(ws,JSON.stringify(data));
 lobby.attach(ws);msg({type:'hello',snapshotProtocol:2});const token=raw.sent.find(p=>p.type==='lobby_welcome').resumeToken;
 const owner=socket(),ownerWs=owner as unknown as WebSocket;
 const host=(data:object)=>lobby.message(ownerWs,JSON.stringify(data));
 lobby.attach(ownerWs);host({type:'hello',snapshotProtocol:2});host({type:'room_create'});
 const room=[...lobby.rooms.values()][0];msg({type:'room_join',roomId:room.id});
 msg({type:'room_ready',ready:true});host({type:'room_ready',ready:true});host({type:'room_start'});
 msg({type:'room_loaded',loadingId:room.loadingId});host({type:'room_loaded',loadingId:room.loadingId});
 const game=room.game!,member=[...room.members.values()].find(m=>m.guestId!==room.hostId)!,player=game.players.get(member.playerId!)!;
 game.stop();
 try{
  for(let seq=1;seq<=65;seq++)msg({type:'stop',seq});
  assert.equal(raw.closes,1);assert.equal(raw.code,1013);assert.equal(member.connected,false);
  assert.equal(game.inputs.takeMetrics(player.id).queue,0);assert.equal(player.ws.readyState,3);
  const next=socket(),nextWs=next as unknown as WebSocket;
  lobby.attach(nextWs);lobby.message(nextWs,JSON.stringify({type:'hello',snapshotProtocol:2,resumeToken:token}));
  assert.equal(member.connected,true);assert.equal(player.ws,nextWs);
  lobby.message(nextWs,JSON.stringify({type:'move',x:400,y:400,seq:1}));
  assert.equal(game.inputs.takeMetrics(player.id).queue,1);
 }finally{lobby.stop();}
});

test('guest pressure evicts only the oldest offline lobby-only guest and preserves a vacated combat seat',()=>{
 let now=0;const lobby=new LobbyCoordinator(false,()=>now);
 const connect=(resumeToken?:string)=>{
  const raw=socket(),ws=raw as unknown as WebSocket;
  lobby.attach(ws);lobby.message(ws,JSON.stringify({type:'hello',snapshotProtocol:2,resumeToken}));
  return {raw,ws,welcome:raw.sent.find(p=>p.type==='lobby_welcome')};
 };
 const host=connect(),member=connect();
 const send=(ws:WebSocket,msg:object)=>lobby.message(ws,JSON.stringify(msg));
 try{
  send(host.ws,{type:'room_create'});const room=[...lobby.rooms.values()][0];
  send(member.ws,{type:'room_join',roomId:room.id});send(member.ws,{type:'room_ready',ready:true});
  send(host.ws,{type:'room_ready',ready:true});send(host.ws,{type:'room_start'});
  send(member.ws,{type:'room_loaded',loadingId:room.loadingId});send(host.ws,{type:'room_loaded',loadingId:room.loadingId});
  room.game!.stop();const seat=room.members.get(member.welcome.guestId)!,playerId=seat.playerId;
  send(member.ws,{type:'room_leave'});lobby.detach(member.ws);
  assert.ok(playerId&&room.game!.players.has(playerId!));
  let oldest='',newest='';
  for(let i=0;i<510;i++){
   now++;const idle=connect();assert.ok(idle.welcome);lobby.detach(idle.ws);
   if(!i)oldest=idle.welcome.resumeToken;
   newest=idle.welcome.resumeToken;
  }
  now++;const visitor=connect();assert.ok(visitor.welcome);
  const old=connect(oldest);assert.equal(old.welcome.resumed,false);
  const recent=connect(newest);assert.equal(recent.welcome.resumed,true);
  const resumed=connect(member.welcome.resumeToken);assert.equal(resumed.welcome.resumed,true);
  send(resumed.ws,{type:'room_join',roomId:room.id});
  assert.equal(room.members.get(member.welcome.guestId)?.playerId,playerId);
  assert.equal(room.game!.players.get(playerId!)?.ws,resumed.ws);
 }finally{lobby.stop();}
});
test('guest capacity never evicts an online session',()=>{
 const lobby=new LobbyCoordinator(false,()=>0);
 try{
  for(let i=0;i<512;i++){
   const raw=socket(),ws=raw as unknown as WebSocket;
   lobby.attach(ws);lobby.message(ws,JSON.stringify({type:'hello',snapshotProtocol:2}));
   assert.ok(raw.sent.some(p=>p.type==='lobby_welcome'));
  }
  const raw=socket(),ws=raw as unknown as WebSocket;
  lobby.attach(ws);lobby.message(ws,JSON.stringify({type:'hello',snapshotProtocol:2}));
  assert.equal(raw.code,1013);assert.equal(lobby.playerCount,512);
 }finally{lobby.stop();}
});
