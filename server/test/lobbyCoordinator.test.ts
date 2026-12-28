import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {WebSocket,WebSocketServer} from 'ws';
import {LobbyCoordinator,HOST_GRACE_MS,MEMBER_GRACE_MS} from '../src/lobbyCoordinator.js';
import {bindLobbySocket} from '../src/lobbyTransport.js';
import {MAX_PAYLOAD} from '../src/packetValidation.js';
import {SNAPSHOT_BUFFER_LIMIT,SOCKET_BUFFER_LIMIT,sendPacket} from '../src/socketDelivery.js';
import {GameRoom} from '../src/gameRoom.js';
import {broadcastSnapshots} from '../src/roomSnapshots.js';
import type {RoomState} from '../src/lobbyProtocol.js';
import type {SnapshotMessage} from '../src/protocol.js';

type Message={type:string;[key:string]:any};
async function until(check:()=>boolean,description:string){
  const start=Date.now();
  while(!check()){
    if(Date.now()-start>2500)throw new Error('Timeout: '+description);
    await new Promise(resolve=>setTimeout(resolve,5));
  }
}
class Client {
  readonly messages:Message[]=[];
  ws:WebSocket;
  constructor(url:string){this.ws=new WebSocket(url);this.ws.on('message',data=>this.messages.push(JSON.parse(data.toString())));}
  async open(){if(this.ws.readyState!==WebSocket.OPEN)await once(this.ws,'open');}
  send(data:object){const from=this.messages.length;this.ws.send(JSON.stringify(data));return from;}
  async next(type:string,from=0,where:(m:Message)=>boolean=()=>true){
    await until(()=>this.messages.slice(from).some(m=>m.type===type&&where(m)),type);
    return this.messages.slice(from).find(m=>m.type===type&&where(m))!;
  }
  async hello(resumeToken?:string){await this.open();return this.next('lobby_welcome',this.send({type:'hello',resumeToken}));}
  async state(from=0,where:(r:RoomState|null)=>boolean=()=>true){return (await this.next('room_state',from,m=>where(m.room))).room as RoomState|null;}
  async close(){if(this.ws.readyState===WebSocket.CLOSED)return;const done=once(this.ws,'close');this.ws.close();await done;}
}
async function fixture(t:{after(fn:()=>Promise<void>|void):void},now=Date.now){
  const lobby=new LobbyCoordinator(false,now);
  const wss=new WebSocketServer({port:0,host:'127.0.0.1',maxPayload:MAX_PAYLOAD});
  wss.on('connection',ws=>bindLobbySocket(lobby,ws,false));
  await once(wss,'listening');
  const url='ws://127.0.0.1:'+(wss.address() as {port:number}).port;
  const clients:Client[]=[];
  const client=async(resumeToken?:string)=>{const c=new Client(url);clients.push(c);const welcome=await c.hello(resumeToken);return {c,welcome};};
  t.after(async()=>{lobby.stop();for(const c of clients)c.ws.terminate();await new Promise<void>(resolve=>wss.close(()=>resolve()));});
  return {lobby,client};
}
function member(r:RoomState,id:string){return r.members.find(m=>m.guestId===id)!;}
async function ready(client:Client,guestId:string){
  return client.state(client.send({type:'room_ready',ready:true}),r=>!!r&&member(r,guestId).ready);
}
test('real sockets: independent rooms, all-ready host start, late join, stealth privacy, reconnect, rematch',async t=>{
  const {lobby,client}=await fixture(t);
  const {c:a,welcome:wa}=await client();const {c:b,welcome:wb}=await client();
  const {c:c,welcome:wc}=await client();const {c:d,welcome:wd}=await client();
  assert.notEqual(wa.username,wb.username);assert.ok(wa.resumeToken);
  await a.next('guest_updated',a.send({type:'guest_name',username:'alpha'}));
  await b.next('guest_updated',b.send({type:'guest_name',username:'beta'}));
  await c.next('guest_updated',c.send({type:'guest_name',username:'gamma'}));
  const ra=(await a.state(a.send({type:'room_create',name:'room-A'})))!;
  const rb=(await c.state(c.send({type:'room_create',name:'room-B'})))!;
  assert.notEqual(ra.id,rb.id);assert.equal(ra.hostId,wa.guestId);
  assert.equal(ra.status,'waiting');
  await b.state(b.send({type:'room_join',roomId:ra.id}),r=>r?.id===ra.id);
  assert.equal((await b.next('lobby_error',b.send({type:'room_start'}))).code,'not_host');
  assert.equal((await a.next('lobby_error',a.send({type:'room_start'}))).code,'not_ready');
  await a.state(a.send({type:'room_config',team:'blue',championId:'akali'}),r=>!!r&&member(r,wa.guestId).championId==='akali');
  await b.state(b.send({type:'room_config',team:'red',championId:'vayne'}),r=>!!r&&member(r,wb.guestId).team==='red');
  assert.equal(a.messages.some(m=>m.type==='snapshot'),false);
  await ready(c,wc.guestId);const cStart=c.send({type:'room_start'});await c.next('joined',cStart);
  const cSnap=(await c.next('snapshot',cStart)) as SnapshotMessage;
  assert.deepEqual(cSnap.players.map(p=>p.username),['gamma']);
  await ready(a,wa.guestId);await ready(b,wb.guestId);
  const aStart=a.send({type:'room_start'}),bStart=b.messages.length;
  const ja=await a.next('joined',aStart),jb=await b.next('joined',bStart);
  assert.ok(a.messages.slice(aStart).findIndex(m=>m.type==='welcome')<a.messages.slice(aStart).findIndex(m=>m.type==='joined'));
  const game=lobby.rooms.get(ra.id)!.game!;const p=game.players.get(ja.playerId)!;
  game.stop(); // deterministic in-memory steps, does not touch external games
  p.invisibleRemaining=10;p.x=3000;p.y=550;p.level=12;p.cs=32;p.kills=8;
  const red=game.players.get(jb.playerId)!;red.x=3250;red.y=550;
  const bFrame=b.messages.length;broadcastSnapshots(game);
  const bSnap=(await b.next('snapshot',bFrame)) as SnapshotMessage;
  assert.equal(bSnap.players.some(p=>p.id===ja.playerId),false);
  assert.equal(d.messages.some(m=>m.type==='snapshot'),false);
  const late=(await d.state(d.send({type:'room_join',roomId:ra.id}),r=>r?.status==='playing'))!;
  assert.equal(member(late,wd.guestId).playerId,undefined);
  await d.state(d.send({type:'room_config',team:'red',championId:'ashe'}),r=>!!r&&member(r,wd.guestId).championId==='ashe');
  const jd=await d.next('joined',d.send({type:'room_enter'}));assert.ok(jd.playerId);
  assert.equal(p.level,12);assert.equal(p.cs,32);assert.equal(p.kills,8);
  assert.equal(game.players.size,3);
  const disconnectFrame=b.messages.length;await a.close();await b.state(disconnectFrame,r=>!!r&&!member(r,wa.guestId).connected);
  assert.equal(game.players.get(ja.playerId),p);
  const {c:a2,welcome:wa2}=await client(wa.resumeToken);
  assert.ok(wa2.resumed);assert.equal(wa2.guestId,wa.guestId);
  const ja2=await a2.next('joined');assert.equal(ja2.playerId,ja.playerId);
  assert.equal(game.players.get(ja2.playerId),p);assert.equal(p.level,12);assert.equal(p.cs,32);
  // A replacement while the previous transport is still open may close only the old socket.
  const replaced=once(a2.ws,'close');
  const {c:a3,welcome:wa3}=await client(wa.resumeToken);await replaced;
  assert.equal(wa3.guestId,wa.guestId);assert.equal((await a3.next('joined')).playerId,ja.playerId);
  assert.equal(member((await a3.state(0,r=>r?.id===ra.id))!,wa.guestId).connected,true);
  assert.equal(game.players.get(ja.playerId),p);
  const cFrame=c.messages.length;
  const cAfter=(await c.next('snapshot',cFrame)) as SnapshotMessage;
  assert.deepEqual(cAfter.players.map(p=>p.username),['gamma']);
  // An unrelated visitor cannot view or reset a finished match.
  game.matchState='ended';game.winner='blue';game.blueKills=9;lobby.sweep();
  const {c:e}=await client();
  assert.equal((await e.next('lobby_error',e.send({type:'room_join',roomId:ra.id}))).code,'wrong_state');
  assert.equal(game.blueKills,9);assert.equal(game.matchState,'ended');
  const from=a3.messages.length;a3.send({type:'rematch'});b.send({type:'rematch'});
  const waiting=(await a3.state(from,r=>r?.status==='waiting'))!;
  assert.ok(waiting.members.every(m=>!m.ready&&m.playerId===undefined));
  assert.equal(lobby.rooms.get(ra.id)!.game,undefined);
  assert.equal((await a3.next('lobby_error',a3.send({type:'room_start'}))).code,'not_ready');
  await a3.state(a3.send({type:'room_leave'}),r=>r===null);
});
test('actual sockets: host grace, expired membership, empty room cleanup and malformed packets stay isolated',async t=>{
  let now=0;const {lobby,client}=await fixture(t,()=>now);
  const {c:a,welcome:wa}=await client();const {c:b,welcome:wb}=await client();
  const room=(await a.state(a.send({type:'room_create'})))!;
  await b.state(b.send({type:'room_join',roomId:room.id}),r=>r?.id===room.id);
  const bad=b.send({type:'guest_name',username:{toString:null}});
  assert.equal((await b.next('lobby_error',bad)).code,'invalid_message');
  assert.equal((await b.next('lobby_error',b.send({type:'join',username:{toString:null}}))).code,'invalid_message');
  await b.next('pong',b.send({type:'ping',t:1}));
  const before=b.messages.length;await a.close();await b.state(before,r=>!!r&&!member(r,wa.guestId).connected);
  assert.equal(lobby.rooms.get(room.id)!.hostId,wa.guestId);
  now=HOST_GRACE_MS+1;lobby.sweep();await b.state(before,r=>r?.hostId===wb.guestId);
  // Mark genuine B heartbeat before advancing virtual time; A's membership alone expires.
  now=MEMBER_GRACE_MS+1;for(const peer of (lobby as any).peers.values())if(peer.session?.guestId===wb.guestId)lobby.pong(peer.ws);
  lobby.sweep();const result=(await b.state(before,r=>!!r&&r.members.length===1))!;
  assert.equal(result.members[0].guestId,wb.guestId);
  await b.state(b.send({type:'room_leave'}),r=>r===null);
  assert.equal(lobby.roomCount,0);
});
test('direct GameRoom malformed packet cannot throw or expose battle snapshot to unjoined spectator',()=>{
  const room=new GameRoom();const packets:Message[]=[];
  const observer=room.handleConnect({readyState:1,send(raw:string){packets.push(JSON.parse(raw));}} as WebSocket);
  assert.doesNotThrow(()=>room.handleMessage(observer,JSON.stringify({type:'join',username:{toString:null},championId:'vayne',team:'blue'})));
  assert.equal(room.players.get(observer)!.joined,false);
  const combat=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
  room.handleMessage(combat,JSON.stringify({type:'join',username:'combat',championId:'vayne',team:'blue'}));room.step(0);
  assert.equal(packets.some(p=>p.type==='snapshot'),false);
});
test('slow socket drops obsolete snapshots, preserves essential packets, disconnects hard backlog',()=>{
  let writes=0,terminated=false;const s={readyState:1,bufferedAmount:SNAPSHOT_BUFFER_LIMIT,send(){writes++;},terminate(){terminated=true;}} as unknown as WebSocket;
  assert.equal(sendPacket(s,{type:'snapshot'}),false);assert.equal(writes,0);
  assert.equal(sendPacket(s,{type:'room_state'}),true);assert.equal(writes,1);
  Object.assign(s,{bufferedAmount:SOCKET_BUFFER_LIMIT});assert.equal(sendPacket(s,{type:'snapshot'}),false);assert.ok(terminated);
});
