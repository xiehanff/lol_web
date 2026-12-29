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
 lobby.attach(ws);lobby.message(ws,JSON.stringify({type:'hello'}));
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
 lobby.attach(ws);msg({type:'hello'});const token=raw.sent.find(p=>p.type==='lobby_welcome').resumeToken;
 const owner=socket(),ownerWs=owner as unknown as WebSocket;
 const host=(data:object)=>lobby.message(ownerWs,JSON.stringify(data));
 lobby.attach(ownerWs);host({type:'hello'});host({type:'room_create'});
 const room=[...lobby.rooms.values()][0];msg({type:'room_join',roomId:room.id});
 msg({type:'room_ready',ready:true});host({type:'room_ready',ready:true});host({type:'room_start'});
 const game=room.game!,member=[...room.members.values()].find(m=>m.guestId!==room.hostId)!,player=game.players.get(member.playerId!)!;
 game.stop();
 try{
  for(let seq=1;seq<=65;seq++)msg({type:'stop',seq});
  assert.equal(raw.closes,1);assert.equal(raw.code,1013);assert.equal(member.connected,false);
  assert.equal(game.inputs.takeMetrics(player.id).queue,0);assert.equal(player.ws.readyState,3);
  const next=socket(),nextWs=next as unknown as WebSocket;
  lobby.attach(nextWs);lobby.message(nextWs,JSON.stringify({type:'hello',resumeToken:token}));
  assert.equal(member.connected,true);assert.equal(player.ws,nextWs);
  lobby.message(nextWs,JSON.stringify({type:'move',x:400,y:400,seq:1}));
  assert.equal(game.inputs.takeMetrics(player.id).queue,1);
 }finally{lobby.stop();}
});
