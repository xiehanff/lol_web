import {decodeTestFrame} from './snapshotWire.js';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {WORLD_W} from '../src/constants.js';
import {once} from 'node:events';
import {WebSocket,WebSocketServer} from 'ws';
import {LobbyCoordinator,MEMBER_GRACE_MS} from '../src/lobbyCoordinator.js';
import {GAME_VERSION} from '../src/gameVersion.js';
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
  private loadedId='';
  constructor(url:string,autoLoad=true){this.ws=new WebSocket(url);this.ws.on('message',data=>{
    const msg=decodeTestFrame(this.ws,data);this.messages.push(msg);
    const room=msg.room;if(autoLoad&&room?.status==='loading'&&room.loadingId!==this.loadedId){
      this.loadedId=room.loadingId;this.send({type:'room_loaded',loadingId:room.loadingId});
    }
  });}
  async open(){if(this.ws.readyState!==WebSocket.OPEN)await once(this.ws,'open');}
  send(data:object){const from=this.messages.length;this.ws.send(JSON.stringify(data));return from;}
  async next(type:string,from=0,where:(m:Message)=>boolean=()=>true){
    await until(()=>this.messages.slice(from).some(m=>m.type===type&&where(m)),type);
    return this.messages.slice(from).find(m=>m.type===type&&where(m))!;
  }
  async hello(resumeToken?:string){await this.open();return this.next('lobby_welcome',this.send({type:'hello',snapshotProtocol:2,resumeToken}));}
  async state(from=0,where:(r:RoomState|null)=>boolean=()=>true){return (await this.next('room_state',from,m=>where(m.room))).room as RoomState|null;}
  async close(){if(this.ws.readyState===WebSocket.CLOSED)return;const done=once(this.ws,'close');this.ws.close();await done;}
}
async function fixture(t:{after(fn:()=>Promise<void>|void):void},now=Date.now,artLab=false){
  const lobby=new LobbyCoordinator(false,now,undefined,artLab);
  const wss=new WebSocketServer({port:0,host:'127.0.0.1',maxPayload:MAX_PAYLOAD});
  wss.on('connection',ws=>bindLobbySocket(lobby,ws,false));
  await once(wss,'listening');
  const url='ws://127.0.0.1:'+(wss.address() as {port:number}).port;
  const clients:Client[]=[];
  const client=async(resumeToken?:string,autoLoad=true)=>{const c=new Client(url,autoLoad);clients.push(c);const welcome=await c.hello(resumeToken);return {c,welcome};};
  t.after(async()=>{lobby.stop();for(const c of clients)c.ws.terminate();await new Promise<void>(resolve=>wss.close(()=>resolve()));});
  return {lobby,client};
}
function member(r:RoomState,id:string){return r.members.find(m=>m.guestId===id)!;}
async function ready(client:Client,guestId:string){
  return client.state(client.send({type:'room_ready',ready:true}),r=>!!r&&member(r,guestId).ready);
}
test('real sockets: independent rooms, all-ready host start, locked room, stealth privacy, reconnect, rematch',async t=>{
  const {lobby,client}=await fixture(t);
  const {c:a,welcome:wa}=await client();const {c:b,welcome:wb}=await client();
  const {c:c,welcome:wc}=await client();const {c:d,welcome:wd}=await client();
  assert.notEqual(wa.username,wb.username);assert.ok(wa.resumeToken);assert.equal(wa.version,GAME_VERSION);
  await a.next('guest_updated',a.send({type:'guest_name',username:'alpha'}));
  await b.next('guest_updated',b.send({type:'guest_name',username:'beta'}));
  await c.next('guest_updated',c.send({type:'guest_name',username:'gamma'}));
  const ra=(await b.state(b.send({type:'room_create',name:'room-A'})))!;
  const rb=(await c.state(c.send({type:'room_create',name:'room-B'})))!;
  assert.notEqual(ra.id,rb.id);assert.equal(ra.hostId,wb.guestId);
  assert.equal(ra.status,'waiting');
  await a.state(a.send({type:'room_join',roomId:ra.id}),r=>r?.id===ra.id);
  assert.equal((await a.next('lobby_error',a.send({type:'room_start'}))).code,'not_host');
  assert.equal((await b.next('lobby_error',b.send({type:'room_start'}))).code,'not_ready');
  await a.state(a.send({type:'room_config',team:'blue',championId:'akali'}),r=>!!r&&member(r,wa.guestId).championId==='akali');
  await b.state(b.send({type:'room_config',team:'red',championId:'vayne'}),r=>!!r&&member(r,wb.guestId).team==='red');
  assert.equal(a.messages.some(m=>m.type==='snapshot'),false);
  await ready(c,wc.guestId);const cStart=c.send({type:'room_start'});await c.next('joined',cStart);
  const cSnap=(await c.next('snapshot',cStart)) as SnapshotMessage;
  assert.deepEqual(cSnap.players.map(p=>p.username),['gamma']);
  await ready(a,wa.guestId);await ready(b,wb.guestId);
  const aStart=a.messages.length,bStart=b.send({type:'room_start'});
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
  assert.equal((await d.next('lobby_error',d.send({type:'room_join',roomId:ra.id}))).code,'wrong_state');
  assert.equal(p.level,12);assert.equal(p.cs,32);assert.equal(p.kills,8);
  assert.equal(game.players.size,2);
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
  assert.equal((await b.next('lobby_error',b.send({type:'room_start'}))).code,'not_ready');
  await a3.state(a3.send({type:'room_leave'}),r=>r===null);
});
test('waiting room host disconnect destroys room immediately; nonhost grace and malformed packets remain isolated',async t=>{
 let now=0;const {lobby,client}=await fixture(t,()=>now);
 const {c:a,welcome:wa}=await client();const {c:b,welcome:wb}=await client();
 const room=(await a.state(a.send({type:'room_create'})))!;
 await b.state(b.send({type:'room_join',roomId:room.id}),r=>r?.id===room.id);
 const bad=b.send({type:'guest_name',username:{toString:null}});
 assert.equal((await b.next('lobby_error',bad)).code,'invalid_message');
 assert.equal((await b.next('lobby_error',b.send({type:'join',username:{toString:null}}))).code,'invalid_message');
 const before=a.messages.length;await b.close();await a.state(before,r=>!!r&&!member(r,wb.guestId).connected);
 now=MEMBER_GRACE_MS+1;for(const peer of (lobby as any).peers.values())lobby.pong(peer.ws);
 lobby.sweep();await a.state(before,r=>!!r&&r.members.length===1);
 const {c:guest}=await client();await guest.state(guest.send({type:'room_join',roomId:room.id}),r=>r?.id===room.id);
 const from=guest.messages.length;await a.close();await guest.state(from,r=>r===null);
 assert.equal((await guest.next('lobby_error',from)).code,'host_offline');assert.equal(lobby.rooms.has(room.id),false);
 const {welcome}=await client(wa.resumeToken);assert.equal(welcome.room,null);
 await guest.next('pong',guest.send({type:'ping',t:1}));
});
test('direct GameRoom malformed packet cannot throw or expose battle snapshot to unjoined spectator',()=>{
  const room=new GameRoom();const packets:Message[]=[];
  const observer=room.handleConnect({readyState:1,send(raw:string){packets.push(decodeTestFrame(this,raw));}} as WebSocket);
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

test('voluntary departure preserves the exact hero, reserves its place and rejoins without selection',async t=>{
 const {lobby,client}=await fixture(t);
 const {c:a,welcome:wa}=await client();const {c:b,welcome:wb}=await client();
 const room=(await b.state(b.send({type:'room_create'})))!;
 await a.state(a.send({type:'room_join',roomId:room.id}),r=>r?.id===room.id);
 await a.state(a.send({type:'room_config',championId:'vi',team:'blue'}),r=>member(r!,wa.guestId).championId==='vi');
 await ready(a,wa.guestId);await ready(b,wb.guestId);
 const start=a.messages.length;b.send({type:'room_start'});const joined=await a.next('joined',start);
 const record=lobby.rooms.get(room.id)!,game=record.game!,p=game.players.get(joined.playerId)!;game.stop();
 p.level=12;p.xp=100;p.cs=27;p.kills=5;p.ranks.Q=4;p.hp=100;p.mp=50;p.cooldowns.Q=9;p.skillPoints=2;p.heroMatchState.testGrowth=7;
 const before={level:p.level,xp:p.xp,cs:p.cs,kills:p.kills,rank:p.ranks.Q,hp:p.hp,mp:p.mp,cd:p.cooldowns.Q,champion:p.championId,skillPoints:p.skillPoints,growth:p.heroMatchState.testGrowth,stats:{...p.stats}};
 game.inputs.enqueue(p.id,p.ws,{type:'stop',seq:1});
 await a.state(a.send({type:'room_leave'}),r=>r===null);
 assert.equal(record.members.get(wa.guestId)?.connected,false);assert.equal(game.players.get(p.id),p);
 assert.equal(game.inputs.takeMetrics(p.id).queue,0);assert.equal(p.ws.readyState,WebSocket.CLOSED);
 assert.equal(record.hostId,wb.guestId);
 const list=await a.next('room_list',a.messages.length-(1),m=>m.rooms.some((r:any)=>r.id===room.id&&r.canResume));
 assert.equal(list.rooms.find((r:any)=>r.id===room.id).canResume,true);
 // Simulate an otherwise full room: returning reservation cannot be blocked.
 for(let i=0;i<8;i++)record.members.set('seat'+i,{...record.members.get(wb.guestId)!,guestId:'seat'+i,connected:false,playerId:undefined});
 const {c:outsider}=await client();
 assert.equal((await outsider.next('lobby_error',outsider.send({type:'room_join',roomId:room.id}))).code,'wrong_state');
 const resumed=await a.next('joined',a.send({type:'room_join',roomId:room.id}));
 assert.equal(resumed.playerId,p.id);assert.equal(game.players.get(p.id),p);
 assert.deepEqual({level:p.level,xp:p.xp,cs:p.cs,kills:p.kills,rank:p.ranks.Q,hp:p.hp,mp:p.mp,cd:p.cooldowns.Q,champion:p.championId,skillPoints:p.skillPoints,growth:p.heroMatchState.testGrowth,stats:{...p.stats}},before);
 // Repeated exit and join leaves only one hero; no heal or reset through retry.
 await a.state(a.send({type:'room_leave'}),r=>r===null);
 const again=await a.next('joined',a.send({type:'room_join',roomId:room.id}));
 assert.equal(again.playerId,p.id);assert.equal(game.players.size,2);assert.equal(p.hp,100);
});
test('a disconnected participant survives the old 90-second limit and fresh tab cannot steal an online guest',async t=>{
 let now=0;const {lobby,client}=await fixture(t,()=>now);
 const {c:a,welcome:wa}=await client();const {c:b,welcome:wb}=await client();
 const room=(await b.state(b.send({type:'room_create'})))!;
 await a.state(a.send({type:'room_join',roomId:room.id}),r=>r?.id===room.id);
 await ready(a,wa.guestId);await ready(b,wb.guestId);
 const start=a.messages.length;b.send({type:'room_start'});const joined=await a.next('joined',start);
 const game=lobby.rooms.get(room.id)!.game!,p=game.players.get(joined.playerId)!;game.stop();p.level=9;p.cs=12;
 const before=b.messages.length;await a.close();await b.state(before,r=>!!r&&!member(r,wa.guestId).connected);
 now=MEMBER_GRACE_MS+200000;for(const peer of (lobby as any).peers.values())lobby.pong(peer.ws);
 lobby.sweep();assert.equal(game.players.get(p.id),p);
 const {c:restored,welcome}=await client(wa.resumeToken);
 assert.equal(welcome.resumed,true);assert.equal((await restored.next('joined')).playerId,p.id);assert.equal(p.level,9);
 // The explicit resume path still works after a long disconnect; browser backup is
 // tested via a separate transport so it may not replace the active player.
 const addr=(restored.ws as any).url as string;const fresh=new Client(addr);t.after(()=>fresh.close());
 await fresh.open();const other=await fresh.next('lobby_welcome',fresh.send({type:'hello',snapshotProtocol:2,recoverToken:wa.resumeToken}));
 assert.notEqual(other.guestId,wa.guestId);assert.equal(restored.ws.readyState,WebSocket.OPEN);
 const offlineFrom=b.messages.length;await restored.close();await b.state(offlineFrom,r=>!!r&&!member(r,wa.guestId).connected);
 const another=new Client(addr);t.after(()=>another.close());await another.open();
 const backup=await another.next('lobby_welcome',another.send({type:'hello',snapshotProtocol:2,recoverToken:wa.resumeToken}));
 assert.equal(backup.guestId,wa.guestId);assert.equal((await another.next('joined')).playerId,p.id);
});

test('host leaving transfers to actual combat member, keeps original match and never pushes state into another room',async t=>{
 const {lobby,client}=await fixture(t);
 const {c:host,welcome:wh}=await client(),{c:a,welcome:wa}=await client(),{c:b,welcome:wb}=await client();
 const room=(await host.state(host.send({type:'room_create'})))!;
 for(const c of [a,b])await c.state(c.send({type:'room_join',roomId:room.id}),r=>r?.id===room.id);
 await ready(host,wh.guestId);await ready(a,wa.guestId);await ready(b,wb.guestId);
 const start=a.messages.length,fromHost=host.messages.length;host.send({type:'room_start'});
 const hostPlayer=(await host.next('joined',fromHost)).playerId;await a.next('joined',start);
 const game=lobby.rooms.get(room.id)!.game!;
 const hostHero=game.players.get(hostPlayer)!;hostHero.level=12;hostHero.cs=27;
 await a.state(a.send({type:'room_leave'}),r=>r===null);
 const other=(await a.state(a.send({type:'room_create'})))!;
 const cursor=a.messages.length,fromB=b.messages.length,tick=game.tick;
 await host.state(host.send({type:'room_leave'}),r=>r===null);
 const migrated=await b.state(fromB,r=>r?.hostId===wb.guestId);
 assert.equal(migrated?.status,'playing');assert.equal(lobby.rooms.get(room.id)?.game,game);
 assert.ok(!a.messages.slice(cursor).some(m=>m.type==='room_state'));
 assert.equal(lobby.rooms.has(other.id),true);
 await b.next('snapshot',fromB,m=>m.tick>tick);
 const fromRejoin=host.send({type:'room_join',roomId:room.id});
 assert.equal((await host.next('joined',fromRejoin)).playerId,hostPlayer);
 assert.equal(game.players.get(hostPlayer),hostHero);assert.equal(hostHero.level,12);assert.equal(hostHero.cs,27);
 assert.equal(lobby.rooms.get(room.id)?.hostId,wb.guestId);
});
test('host transport replacement preserves room; real disconnect migrates without interruption and last participant closes',async t=>{
 const {lobby,client}=await fixture(t);
 const {c:host,welcome:wh}=await client(),{c:guest,welcome:wg}=await client(),{c:draft}=await client();
 const room=(await host.state(host.send({type:'room_create'})))!;
 await guest.state(guest.send({type:'room_join',roomId:room.id}),r=>r?.id===room.id);
 await ready(host,wh.guestId);await ready(guest,wg.guestId);
 const from=guest.messages.length;host.send({type:'room_start'});await guest.next('joined',from);
 const game=lobby.rooms.get(room.id)!.game!;
 const oldClose=once(host.ws,'close');const {c:replacement}=await client(wh.resumeToken);await oldClose;await replacement.next('joined');
 assert.equal(lobby.rooms.get(room.id)?.game,game);
 assert.equal((await draft.next('lobby_error',draft.send({type:'room_join',roomId:room.id}))).code,'wrong_state');
 const offset=guest.messages.length,tick=game.tick;await replacement.close();
 await guest.state(offset,r=>r?.hostId===wg.guestId);
 assert.equal(lobby.rooms.get(room.id)?.game,game);
 await guest.next('snapshot',offset,m=>m.tick>tick);
 // An unrelated visitor does not keep the match alive.
 await guest.close();await until(()=>!lobby.rooms.has(room.id),'last combat player closes room');
 const stopped=game.tick;await new Promise(r=>setTimeout(r,100));assert.equal(game.tick,stopped);
 const recovered=await client(wh.resumeToken);assert.equal(recovered.welcome.room,null);
});

test('ended match rejects reserved re-entry and retains final scores after leave and expiry',async t=>{
 let now=0;const {lobby,client}=await fixture(t,()=>now);
 const {c:host,welcome:wh}=await client(),{c:a,welcome:wa}=await client(),{c:b,welcome:wb}=await client();
 const room=(await host.state(host.send({type:'room_create'})))!;
 for(const c of [a,b])await c.state(c.send({type:'room_join',roomId:room.id}),r=>r?.id===room.id);
 await ready(host,wh.guestId);await ready(a,wa.guestId);await ready(b,wb.guestId);
 const fromA=a.messages.length,fromB=b.messages.length,fromHost=host.messages.length;host.send({type:'room_start'});
 await host.next('joined',fromHost);
 const aid=(await a.next('joined',fromA)).playerId,bid=(await b.next('joined',fromB)).playerId;
 const record=lobby.rooms.get(room.id)!,game=record.game!;game.stop();
 game.players.get(aid)!.kills=4;game.players.get(bid)!.cs=29;
 game.players.get(aid)!.invisibleRemaining=10;game.players.get(aid)!.team='red';
 const cursor=a.send({type:'room_leave'});await a.state(cursor,r=>r===null);
 await a.next('room_list',cursor);
 assert.deepEqual(a.messages.slice(cursor).filter(m=>m.type==='room_state'||m.type==='room_list').map(m=>m.type),['room_state','room_list']);
 const before=host.messages.length;await b.close();await host.state(before,r=>!!r&&!member(r,wb.guestId).connected);
 game.matchState='ended';now=MEMBER_GRACE_MS+1;
 for(const peer of (lobby as any).peers.values())lobby.pong(peer.ws);
 lobby.sweep();
 assert.equal(lobby.roomList(wa.guestId)[0].canResume,false);
 assert.equal(lobby.roomList(wb.guestId)[0].canResume,false);
 assert.equal(record.members.has(wa.guestId),false);assert.equal(record.members.has(wb.guestId),false);
 assert.equal(game.players.get(aid)?.kills,4);assert.equal(game.players.get(bid)?.cs,29);
 assert.equal((await a.next('lobby_error',a.send({type:'room_join',roomId:room.id}))).code,'wrong_state');
 const restored=await client(wb.resumeToken);assert.equal(restored.welcome.room,null);
 assert.equal(game.players.size,3);
 const finalFrom=host.messages.length;broadcastSnapshots(game);
 const final=await host.next('snapshot',finalFrom);
 assert.equal(final.players.find((p:any)=>p.id===aid)?.kills,4);
 assert.equal(final.players.find((p:any)=>p.id===bid)?.cs,29);
 await host.state(host.send({type:'rematch'}),r=>r?.status==='waiting');
 assert.equal(record.game,undefined);assert.equal(record.members.size,1);
});

test('live transport replacement keeps committed orders, AA windup and result vote but drops old queued input',async t=>{
 const {lobby,client}=await fixture(t);
 const {c:host,welcome:wh}=await client(),{c:guest,welcome:wg}=await client();
 const room=(await host.state(host.send({type:'room_create'})))!;
 await guest.state(guest.send({type:'room_join',roomId:room.id}),r=>r?.id===room.id);
 await ready(host,wh.guestId);await ready(guest,wg.guestId);
 const from=guest.messages.length;host.send({type:'room_start'});const joined=await guest.next('joined',from);
 const game=lobby.rooms.get(room.id)!.game!,p=game.players.get(joined.playerId)!;game.stop();
 const oldSocket=p.ws;p.moveTarget={x:p.x+100,y:p.y};p.aaWindup=.2;p.attackTargetId='old-target';
 game.rematchVotes.add(p.id);game.inputs.enqueue(p.id,oldSocket,{type:'stop',seq:1});
 const oldClose=once(guest.ws,'close');const {c:replacement}=await client(wg.resumeToken);await oldClose;await replacement.next('joined');
 assert.ok(p.moveTarget);assert.equal(p.aaWindup,.2);assert.equal(p.attackTargetId,'old-target');assert.ok(game.rematchVotes.has(p.id));
 assert.equal(game.inputs.takeMetrics(p.id).queue,0);
 lobby.message(oldSocket,JSON.stringify({type:'stop',seq:2}));
 assert.equal(game.inputs.takeMetrics(p.id).queue,0);
});

test('production single-player training is private and authorized while public matches reject training commands',async t=>{
 const {lobby,client}=await fixture(t);
 const {c:trainee,welcome:wt}=await client(),{c:other,welcome:wo}=await client();
 const room=(await trainee.state(trainee.send({type:'room_create',training:true})))!;
 assert.equal(room.training,true);assert.equal(room.maxMembers,1);
 assert.ok(!lobby.roomList().some(r=>r.id===room.id));
 assert.equal((await other.next('lobby_error',other.send({type:'room_join',roomId:room.id}))).code,'room_not_found');
 const start=trainee.send({type:'room_start'});
 const welcome=await trainee.next('welcome',start),joined=await trainee.next('joined',start);
 assert.equal(welcome.devToolsEnabled,true);
 const game=lobby.rooms.get(room.id)!.game!,p=game.players.get(joined.playerId)!;
 assert.ok(game.devToolsEnabled&&p.devTraining);
 assert.equal((await other.next('lobby_error',other.send({type:'room_join',roomId:room.id}))).code,'room_not_found');
 trainee.send({type:'dev_max_skills',seq:1});trainee.send({type:'dev_options',seq:2,noCooldown:true,infiniteResource:true});
 trainee.send({type:'dev_dummy',seq:3,x:3000,y:580});
 await until(()=>p.level===18&&!!p.devTraining?.noCooldown&&[...game.players.values()].some(x=>x.trainingDummy),'training commands');
 assert.equal(p.devTraining?.infiniteResource,true);assert.equal(p.ranks.R,3);
 await trainee.state(trainee.send({type:'room_leave'}),r=>r===null);
 assert.equal(lobby.rooms.has(room.id),false);
 const publicRoom=(await other.state(other.send({type:'room_create'})))!;
 await trainee.state(trainee.send({type:'room_join',roomId:publicRoom.id}),r=>r?.id===publicRoom.id);
 await ready(other,wo.guestId);await ready(trainee,wt.guestId);
 const entry=trainee.messages.length;other.send({type:'room_start'});
 const battleWelcome=await trainee.next('welcome',entry),battleJoined=await trainee.next('joined',entry);
 assert.equal(battleWelcome.devToolsEnabled,false);
 const publicGame=lobby.rooms.get(publicRoom.id)!.game!,player=publicGame.players.get(battleJoined.playerId)!;
 trainee.send({type:'dev_max_skills',seq:1});trainee.send({type:'dev_dummy',seq:2,x:3000,y:580});
 await until(()=>publicGame.inputs.ack(player.id)>=2,'public command consumed');
 assert.equal(player.level,3);assert.equal(player.devTraining,undefined);assert.ok(![...publicGame.players.values()].some(x=>x.trainingDummy));
});

test('room-internal config/ready/name changes do not broadcast room_list to lobby visitors (M3)',async t=>{
 const {client}=await fixture(t);
 const {c:host,welcome:wh}=await client(),{c:bystander}=await client();
 const r=(await host.state(host.send({type:'room_create',name:'quiet'})))!;
 await bystander.next('room_list');
 const mark=bystander.messages.length;
 await host.state(host.send({type:'room_config',championId:'braum'}),s=>member(s!,wh.guestId).championId==='braum');
 await ready(host,wh.guestId);
 await host.next('guest_updated',host.send({type:'guest_name',username:'renamed'}));
 await new Promise(res=>setTimeout(res,30));
 assert.equal(bystander.messages.slice(mark).filter(m=>m.type==='room_list').length,0);
 const {c:trainee}=await client();
 const tMark=bystander.messages.length;
 await trainee.state(trainee.send({type:'room_create',training:true}));
 await new Promise(res=>setTimeout(res,30));
 assert.equal(bystander.messages.slice(tMark).filter(m=>m.type==='room_list').length,0);
});

test('locked loading round waits for every connected player, rejects newcomers and stale ack',async t=>{
 const {lobby,client}=await fixture(t);
 const {c:host,welcome:wh}=await client(undefined,false),{c:guest,welcome:wg}=await client(undefined,false),{c:visitor}=await client();
 const r=(await host.state(host.send({type:'room_create'})))!;
 await guest.state(guest.send({type:'room_join',roomId:r.id}),s=>s?.id===r.id);
 await ready(host,wh.guestId);await ready(guest,wg.guestId);
 const loading=(await host.state(host.send({type:'room_start'}),s=>s?.status==='loading'))!;
 assert.equal(loading.members.every(m=>m.ready&&!m.loaded),true);assert.equal(lobby.rooms.get(r.id)!.game,undefined);
 const loadingId=loading.loadingId!;
 host.send({type:'room_loaded',loadingId:'old'});await host.next('pong',host.send({type:'ping',t:1}));
 assert.equal(lobby.rooms.get(r.id)!.members.get(wh.guestId)!.loaded,false);
 await host.state(host.send({type:'room_loaded',loadingId}),s=>!!s&&member(s,wh.guestId).loaded===true);
 assert.equal(lobby.rooms.get(r.id)!.game,undefined);
 assert.equal((await visitor.next('lobby_error',visitor.send({type:'room_join',roomId:r.id}))).code,'wrong_state');
 assert.equal((await guest.next('lobby_error',guest.send({type:'room_config',championId:'vi'}))).code,'wrong_state');
 const disconnected=host.messages.length;await guest.close();
 await host.state(disconnected,s=>!!s&&!member(s,wg.guestId).connected);
 const {c:resumed,welcome}=await client(wg.resumeToken,false);assert.equal(welcome.room.loadingId,loadingId);
 assert.equal(member(welcome.room,wg.guestId).loaded,false);assert.equal(lobby.rooms.get(r.id)!.game,undefined);
 resumed.send({type:'room_loaded',loadingId});await host.next('joined');await resumed.next('joined');
 assert.equal(lobby.rooms.get(r.id)!.game!.players.size,2);
 assert.equal((await visitor.next('lobby_error',visitor.send({type:'room_join',roomId:r.id}))).code,'wrong_state');
});

test('ended room triggers rematch automatically when disconnect drops required threshold (M5)',async t=>{
 const {lobby,client}=await fixture(t);
 const {c:host,welcome:wh}=await client(),{c:a,welcome:wa}=await client(),{c:b,welcome:wb}=await client();
 const room=(await host.state(host.send({type:'room_create'})))!;
 for(const c of [a,b])await c.state(c.send({type:'room_join',roomId:room.id}),s=>s?.id===room.id);
 for(const [c,w] of [[host,wh],[a,wa],[b,wb]] as const)await ready(c,w.guestId);
 const fromHost=host.messages.length;host.send({type:'room_start'});await host.next('joined',fromHost);
 const record=lobby.rooms.get(room.id)!,game=record.game!;game.stop();
 game.matchState='ended';game.winner='blue';lobby.sweep();
 a.send({type:'rematch'});
 await until(()=>game.rematchVotes.size===1,'one vote recorded');
 assert.equal(record.game?.matchState,'ended');
 const mark=host.messages.length;await b.close();
 const waiting=(await host.state(mark,s=>s?.status==='waiting'))!;
 assert.equal(waiting.status,'waiting');assert.equal(record.game,undefined);
});

test('guest_name strips bidi controls and truncates by Unicode code points (L7)',async t=>{
 const {client}=await fixture(t);
 const {c}=await client();
 const res=await c.next('guest_updated',c.send({type:'guest_name',username:'\u202e\u2066😀'.repeat(20)}));
 assert.equal(res.username,'😀'.repeat(14));
 assert.equal([...res.username].length,14);
});

test('local art-lab mode centers private practice with no waves; normal public rooms are unchanged',async t=>{
  const {lobby,client}=await fixture(t,Date.now,true);
  const {c:a}=await client();
  const training=(await a.state(a.send({type:'room_create',training:true})))!;
  await a.next('joined',a.send({type:'room_start'}));
  const game=lobby.rooms.get(training.id)!.game!;
  game.stop();assert.equal(game.nextWaveTime,Infinity);assert.equal(game.minions.size,0);
  const player=[...game.players.values()][0];assert.equal(player.x,WORLD_W/2-180);assert.equal(player.y,580);
  game.step(60,false);assert.equal(game.minions.size,0);
  await a.state(a.send({type:'room_leave'}),r=>r===null);
  const {c:b,welcome:wb}=await client();const normal=(await b.state(b.send({type:'room_create'})))!;
  await ready(b,wb.guestId);await b.next('joined',b.send({type:'room_start'}));
  const existing=lobby.rooms.get(normal.id)!.game!;existing.stop();assert.ok(Number.isFinite(existing.nextWaveTime));
  assert.notEqual([...existing.players.values()][0].x,WORLD_W/2-180);
});

test('fixed faction palette rejects custom tint by ignoring legacy configuration',async t=>{
  const {client}=await fixture(t);
  const {c:a,welcome:wa}=await client(),{c:b,welcome:wb}=await client(),{c:c,welcome:wc}=await client();
  const r=(await a.state(a.send({type:'room_create',name:'fixed colors'})))!;
  await b.state(b.send({type:'room_join',roomId:r.id}),s=>s?.id===r.id);
  await c.state(c.send({type:'room_join',roomId:r.id}),s=>s?.id===r.id);
  for(const [peer,guest,team] of [[a,wa.guestId,'blue'],[b,wb.guestId,'blue'],[c,wc.guestId,'red']] as const){
    const state=(await peer.state(peer.send({type:'room_config',team,preferredColorId:'violet'}),s=>!!s&&member(s,guest).team===team))!;
    assert.equal(member(state,guest).preferredColorId,undefined);
  }
  await ready(a,wa.guestId);await ready(b,wb.guestId);await ready(c,wc.guestId);
  const from=a.send({type:'room_start'});const ja=await a.next('joined',from),jb=await b.next('joined'),jc=await c.next('joined');
  assert.equal(ja.themeColor.id,'azure');assert.equal(jb.themeColor.id,'azure');assert.equal(jc.themeColor.id,'crimson');
  assert.equal(ja.themeColor.hex,jb.themeColor.hex);assert.notEqual(ja.themeColor.hex,jc.themeColor.hex);
});

test('unsupported binary frames consume the same rate-limit budget as text',async t=>{
 const {lobby,client}=await fixture(t,()=>0);
 const {c}=await client();
 const closed=once(c.ws,'close');
 for(let i=0;i<241;i++)c.ws.send(Buffer.from([1,2,3]));
 const [code]=await closed;
 assert.equal(code,1013);assert.equal(lobby.playerCount,0);
});

test('online roster tracks established sessions, nicknames, disconnects, and resumed guests exactly once',async t=>{
  const {lobby,client}=await fixture(t);
  const {c:a,welcome:wa}=await client(),before=a.messages.length;
  const {c:b,welcome:wb}=await client();
  assert.deepEqual(wb.onlinePlayers,[{guestId:wa.guestId,username:wa.username},{guestId:wb.guestId,username:wb.username}]);
  lobby.sweep();
  await a.next('online_players',before,m=>m.players.length===2);
  const renamed=a.messages.length;
  await b.next('guest_updated',b.send({type:'guest_name',username:'在线测试'}));
  lobby.sweep();
  const roster=await a.next('online_players',renamed,m=>m.players.some((p:any)=>p.username==='在线测试'));
  assert.deepEqual(roster.players[1],{guestId:wb.guestId,username:'在线测试'});
  assert.ok(!JSON.stringify(roster).includes(wb.resumeToken));
  // A connected guest remains online even inside a private training room.
  await b.state(b.send({type:'room_create',training:true}),r=>!!r?.training);
  const from=a.messages.length;
  await b.close();await until(()=>lobby.playerCount===1,'player disconnected');
  lobby.sweep();
  await a.next('online_players',from,m=>m.players.length===1);
  const resumedFrom=a.messages.length;
  const {c:resumed,welcome:wr}=await client(wb.resumeToken);
  assert.equal(wr.guestId,wb.guestId);
  lobby.sweep();
  await a.next('online_players',resumedFrom,m=>m.players.length===2&&m.players[1].username==='在线测试');
  const replaced=once(resumed.ws,'close');
  const {welcome:replacement}=await client(wb.resumeToken);
  await replaced;
  assert.equal(replacement.onlinePlayers.length,2);
  assert.equal(replacement.onlinePlayers.filter((p:any)=>p.guestId===wb.guestId).length,1);
});

test('loading departure or timeout cancels the round and invalidates old acknowledgements',async t=>{
 let now=0;const {lobby,client}=await fixture(t,()=>now);
 const {c:host,welcome:wh}=await client(undefined,false),{c:guest,welcome:wg}=await client(undefined,false);
 const r=(await host.state(host.send({type:'room_create'})))!;
 await guest.state(guest.send({type:'room_join',roomId:r.id}),s=>s?.id===r.id);
 await ready(host,wh.guestId);await ready(guest,wg.guestId);
 const first=(await host.state(host.send({type:'room_start'}),s=>s?.status==='loading'))!;
 await guest.state(guest.send({type:'room_leave'}),s=>s===null);
 const waiting=(await host.state(0,s=>s?.status==='waiting'&&s.revision>first.revision))!;
 assert.equal(waiting.members[0].ready,false);assert.equal(lobby.rooms.get(r.id)!.game,undefined);
 await ready(host,wh.guestId);const second=(await host.state(host.send({type:'room_start'}),s=>s?.status==='loading'))!;
 host.send({type:'room_loaded',loadingId:first.loadingId});await host.next('pong',host.send({type:'ping',t:1}));
 assert.equal(lobby.rooms.get(r.id)!.game,undefined);
 now=300001;for(const peer of (lobby as any).peers.values())lobby.pong(peer.ws);lobby.sweep();
 await host.state(0,s=>s?.status==='waiting'&&s.revision>second.revision);assert.equal(lobby.rooms.get(r.id)!.game,undefined);
});
