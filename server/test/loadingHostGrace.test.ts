import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {LobbyCoordinator,MEMBER_GRACE_MS} from '../src/lobbyCoordinator.js';
import {SNAPSHOT_PROTOCOL_VERSION} from '../../shared/network/snapshotDelta.mjs';

function fixture(){
  let now=0;
  const lobby=new LobbyCoordinator(false,()=>now);
  function connect(resumeToken?:string){
    const packets:any[]=[];
    const ws={readyState:1,bufferedAmount:0,send(raw:string){packets.push(JSON.parse(raw));},close(){},terminate(){},ping(){}} as unknown as WebSocket;
    const send=(data:object)=>lobby.message(ws,JSON.stringify(data));
    lobby.attach(ws);send({type:'hello',snapshotProtocol:SNAPSHOT_PROTOCOL_VERSION,resumeToken});
    return {ws,packets,send,welcome:packets.find(p=>p.type==='lobby_welcome')};
  }
  const host=connect(),guest=connect();
  host.send({type:'room_create'});const room=[...lobby.rooms.values()][0];
  guest.send({type:'room_join',roomId:room.id});
  host.send({type:'room_ready',ready:true});guest.send({type:'room_ready',ready:true});host.send({type:'room_start'});
  const loadingId=room.loadingId!;
  assert.ok(loadingId);assert.equal(room.game,undefined);
  const advance=(ms:number)=>{now+=ms;for(const peer of [guest,host])lobby.pong(peer.ws);lobby.sweep();};
  return {lobby,host,guest,room,loadingId,connect,advance};
}
test('loading host disconnect preserves the locked roster and loading generation, then waits for its fresh ack',()=>{
 const f=fixture();
 try{
  f.host.send({type:'room_loaded',loadingId:f.loadingId});
  f.lobby.detach(f.host.ws);f.advance(MEMBER_GRACE_MS-1);
  assert.equal(f.lobby.rooms.get(f.room.id),f.room);
  assert.equal(f.room.loadingId,f.loadingId);
  assert.equal(f.room.members.get(f.host.welcome.guestId)?.loaded,false);
  f.guest.send({type:'room_loaded',loadingId:f.loadingId});assert.equal(f.room.game,undefined);
  const rejoined=f.connect(f.host.welcome.resumeToken);
  assert.equal(rejoined.welcome.room.loadingId,f.loadingId);
  assert.equal(rejoined.welcome.room.hostId,f.host.welcome.guestId);
  rejoined.send({type:'room_loaded',loadingId:f.loadingId});
  assert.equal(f.room.game!.players.size,2);
 }finally{f.lobby.stop();}
});
test('loading host grace expiry or explicit voluntary exit closes the pre-match room',()=>{
 for(const mode of ['timeout','leave']){
  const f=fixture();
  try{
   if(mode==='timeout'){f.lobby.detach(f.host.ws);f.advance(MEMBER_GRACE_MS);}
   else f.host.send({type:'room_leave'});
   assert.equal(f.lobby.rooms.has(f.room.id),false);
   assert.ok(f.guest.packets.some(p=>p.type==='room_state'&&p.room===null));
   assert.ok(f.guest.packets.some(p=>p.type==='lobby_error'&&p.code===(mode==='timeout'?'host_offline':'host_left')));
  }finally{f.lobby.stop();}
 }
});
