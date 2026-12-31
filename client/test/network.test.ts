import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NetworkClient} from '../src/network.ts';

test('socket close, snapshot stall, stale callback and manual reconnect share one recovery path',()=>{
  const original={window:globalThis.window,WebSocket:globalThis.WebSocket,clearInterval:globalThis.clearInterval,clearTimeout:globalThis.clearTimeout,now:Date.now};
  let time=0,id=0;
  const timers=new Map<number,()=>void>();
  class Socket {
    static OPEN=1;
    static instances:Socket[]=[];
    readyState=1;onopen:any=null;onmessage:any=null;onclose:any=null;onerror:any=null;
    url:string;constructor(url:string){this.url=url;Socket.instances.push(this);}
    send(_data:string){}
    close(){this.readyState=3;}
    receive(msg:object){this.onmessage?.({data:JSON.stringify(msg)});}
  }
  const set=(cb:()=>void)=>{timers.set(++id,cb);return id;};
  const clear=(key:number)=>timers.delete(key);
  Object.assign(globalThis,{window:{setTimeout:set,setInterval:set},WebSocket:Socket,clearInterval:clear,clearTimeout:clear});
  Date.now=()=>time;
  const statuses:string[]=[];
  const n=new NetworkClient({onStatus:s=>statuses.push(s),onPing:()=>{},onMessage:()=>{}});
  try{
    n.connect('ws://test:3001');
    const first=Socket.instances[0];
    first.receive({type:'welcome'});assert.equal(n.connected,true);
    const staleClose=first.onclose;first.onclose();
    assert.equal(n.connected,false);assert.equal(timers.size,1);
    staleClose();assert.equal(timers.size,1);
    const retry=[...timers.entries()][0];timers.delete(retry[0]);retry[1]();
    const second=Socket.instances[1];second.receive({type:'welcome'});
    assert.equal(n.connected,true);staleClose();assert.equal(n.connected,true);
    second.receive(['K',1,1,{type:'snapshot',tick:1}]);
    time=5000;second.receive(['K',1,2,{type:'snapshot',tick:2}]);
    time=11000;[...timers.values()][0]();assert.equal(n.connected,true);
    time=14000;second.receive({type:'pong',t:14000});
    [...timers.values()][0]();assert.equal(n.connected,false);assert.equal(timers.size,1);
    n.connect('ws://new:3001');assert.equal(timers.size,1);assert.equal(Socket.instances.at(-1)?.url,'ws://new:3001');
    n.disconnect();assert.equal(timers.size,0);
    assert.deepEqual(statuses,['connecting','connected','disconnected','connecting','connected','disconnected','connecting']);
  }finally{n.disconnect();Object.assign(globalThis,{window:original.window,WebSocket:original.WebSocket,clearInterval:original.clearInterval,clearTimeout:original.clearTimeout});Date.now=original.now;}
});

test('guest handshake resumes per URL, pongs sustain a waiting lobby, battle requires ticking snapshots',()=>{
  const original={window:globalThis.window,WebSocket:globalThis.WebSocket,clearInterval:globalThis.clearInterval,clearTimeout:globalThis.clearTimeout,now:Date.now};
  let time=0,id=0;const timers=new Map<number,()=>void>(),storage=new Map<string,string>();
  class Socket {
    static OPEN=1;static instances:Socket[]=[];
    readyState=1;onopen:any=null;onmessage:any=null;onclose:any=null;onerror:any=null;
    sent:Record<string,unknown>[]=[];
    url:string;constructor(url:string){this.url=url;Socket.instances.push(this);}
    send(data:string){this.sent.push(JSON.parse(data));}
    close(){this.readyState=3;}
    receive(msg:object){this.onmessage?.({data:JSON.stringify(msg)});}
  }
  const set=(cb:()=>void)=>{timers.set(++id,cb);return id;};
  const clear=(key:number)=>timers.delete(key);
  Object.assign(globalThis,{window:{setTimeout:set,setInterval:set,sessionStorage:{
    getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,v:string)=>storage.set(key,v),removeItem:(key:string)=>storage.delete(key),
  }},WebSocket:Socket,clearInterval:clear,clearTimeout:clear});
  Date.now=()=>time;
  const statuses:string[]=[];let replaced=0;
  const net=new NetworkClient({onStatus:s=>statuses.push(s),onMessage:()=>{},onPing:()=>{},onSessionReplaced:()=>replaced++});
  const server='ws://test:3001';
  const wake=()=>[...timers.values()][0]?.();
  const retry=()=>{const entry=[...timers.entries()][0];timers.delete(entry[0]);entry[1]();};
  try{
    net.connect(server);let ws=Socket.instances[0];ws.onopen();
    assert.deepEqual(ws.sent[0],{type:'hello',snapshotProtocol:2});
    ws.receive({type:'lobby_welcome',snapshotProtocol:2,resumeToken:'guest-token',resumed:false,room:null});
    for(let step=1;step<=6;step++){
      time=step*6000;ws.receive({type:'pong',t:time});wake();assert.equal(net.connected,true);
    }
    // Waiting-room pongs are enough even when no simulation exists.
    assert.equal(statuses.filter(x=>x==='connected').length,1);
    // Reconnect preserves identity only for the same server.
    ws.onclose({code:1006});assert.equal(net.connected,false);
    retry();ws=Socket.instances[1];ws.onopen();
    assert.deepEqual(ws.sent[0],{type:'hello',snapshotProtocol:2,resumeToken:'guest-token'});
    ws.receive({type:'lobby_welcome',snapshotProtocol:2,resumeToken:'guest-token',resumed:true,room:{status:'playing'}});
    ws.receive({type:'welcome'});ws.receive({type:'joined'});ws.receive(['K',1,1,{type:'snapshot',tick:1}]);
    time+=6000;ws.receive({type:'pong',t:time});ws.receive(['K',1,2,{type:'snapshot',tick:2}]);wake();assert.equal(net.connected,true);
    // Rematch moves back to waiting: watchdog must stop demanding gameplay ticks.
    ws.receive({type:'room_state',room:{status:'waiting'}});
    time+=9000;ws.receive({type:'pong',t:time});wake();assert.equal(net.connected,true);
    // New battle stalls even when heartbeat succeeds.
    ws.receive({type:'welcome'});ws.receive({type:'joined'});ws.receive(['K',1,1,{type:'snapshot',tick:1}]);
    time+=9001;ws.receive({type:'pong',t:time});wake();assert.equal(net.connected,false);
    retry();ws=Socket.instances[2];ws.onopen();assert.deepEqual(ws.sent[0],{type:'hello',snapshotProtocol:2,resumeToken:'guest-token'});
    ws.receive({type:'lobby_welcome',snapshotProtocol:2,resumeToken:'guest-token'});
    // Replaced tab must not automatically reconnect with the stolen token.
    ws.onclose({code:4001});assert.equal(net.connected,false);assert.equal(replaced,1);assert.equal(timers.size,0);
    net.connect(server);ws=Socket.instances[3];ws.onopen();assert.deepEqual(ws.sent[0],{type:'hello',snapshotProtocol:2});
    ws.receive({type:'lobby_welcome',snapshotProtocol:2,resumeToken:'other-token'});
    net.connect('ws://other:3001');ws=Socket.instances[4];ws.onopen();assert.deepEqual(ws.sent[0],{type:'hello',snapshotProtocol:2});
    net.disconnect();assert.equal(timers.size,0);
  }finally{
    net.disconnect();Object.assign(globalThis,{window:original.window,WebSocket:original.WebSocket,clearInterval:original.clearInterval,clearTimeout:original.clearTimeout});Date.now=original.now;
  }
});
test('gameplay packets get sequence IDs, aim is throttled, new welcome resets the input clock',()=>{
 const previous={window:globalThis.window,WebSocket:globalThis.WebSocket};
 class Socket{
  static OPEN=1;static instance:Socket;readyState=1;bufferedAmount=0;sent:any[]=[];
  onopen:any;onmessage:any;onclose:any;onerror:any;
  constructor(){Socket.instance=this;}
  send(raw:string){this.sent.push(JSON.parse(raw));}
  close(){this.readyState=3;}
 }
 Object.assign(globalThis,{window:{setInterval:()=>1},WebSocket:Socket});
 const seen:number[]=[];
 const net=new NetworkClient({onStatus:()=>{},onMessage:()=>{},onPing:()=>{},onBattleInput:(_,seq)=>seen.push(seq)});
 try{
  net.connect('ws://test');const ws=Socket.instance;
  ws.onmessage({data:JSON.stringify({type:'welcome'})});
  net.send({type:'move',x:1,y:2});net.send({type:'cast_aim',targetX:1,targetY:2});
  net.send({type:'cast_aim',targetX:3,targetY:4});net.send({type:'cast_release',skill:'Q',targetX:3,targetY:4});
  assert.deepEqual(ws.sent.map(p=>p.seq),[1,2,3]);assert.deepEqual(seen,[1,2,3]);
  ws.onmessage({data:JSON.stringify({type:'welcome'})});
  net.send({type:'stop'});assert.equal(ws.sent.at(-1).seq,1);
 }finally{net.disconnect();Object.assign(globalThis,previous);}
});

test('outbound congestion recovers immediately even if close handshake never finishes',()=>{
 const saved={window:globalThis.window,WebSocket:globalThis.WebSocket,clearTimeout:globalThis.clearTimeout,clearInterval:globalThis.clearInterval};
 let id=0;const timers=new Map<number,()=>void>(),statuses:string[]=[];
 class Socket{
  static OPEN=1;static instances:Socket[]=[];readyState=1;bufferedAmount=0;sent:any[]=[];
  closeCode?:number;onopen:any;onmessage:any;onclose:any;onerror:any;
  constructor(){Socket.instances.push(this);}
  send(raw:string){this.sent.push(JSON.parse(raw));}
  close(code?:number){this.closeCode=code;this.readyState=2;}// no close callback
 }
 const schedule=(fn:()=>void)=>{timers.set(++id,fn);return id;};
 Object.assign(globalThis,{window:{setTimeout:schedule,setInterval:schedule},WebSocket:Socket,clearTimeout:(i:number)=>timers.delete(i),clearInterval:(i:number)=>timers.delete(i)});
 const net=new NetworkClient({onStatus:s=>statuses.push(s),onMessage:()=>{},onPing:()=>{}});
 try{
  net.connect('ws://test');const old=Socket.instances[0];old.onmessage({data:JSON.stringify({type:'lobby_welcome',snapshotProtocol:2,resumeToken:'keep'})});
  const late=old.onclose;old.bufferedAmount=128*1024+1;
  net.send({type:'move',x:100,y:100});
  assert.equal(net.connected,false);assert.equal(old.closeCode,4002);assert.equal(timers.size,1);
  net.send({type:'stop'});late({code:4002});assert.equal(timers.size,1);assert.equal(old.sent.length,0);
  const retry=[...timers.entries()][0];timers.delete(retry[0]);retry[1]();
  const fresh=Socket.instances[1];fresh.onopen();assert.deepEqual(fresh.sent[0],{type:'hello',snapshotProtocol:2,resumeToken:'keep'});
  assert.equal(fresh.sent.some(v=>v.type==='move'||v.type==='stop'),false);
  fresh.onmessage({data:JSON.stringify({type:'lobby_welcome',snapshotProtocol:2,resumeToken:'keep'})});
  assert.equal(net.connected,true);late({code:4002});assert.equal(net.connected,true);
  assert.deepEqual(statuses,['connecting','connected','disconnected','connecting','connected']);
 }finally{net.disconnect();Object.assign(globalThis,saved);}
});

test('new tab offers offline battle backup, while same-tab reconnect uses private resume token',()=>{
 const original={window:globalThis.window,WebSocket:globalThis.WebSocket};
 const local=new Map<string,string>(),session=new Map<string,string>();
 const storage=(map:Map<string,string>)=>({getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>map.set(k,v),removeItem:(k:string)=>map.delete(k)});
 class Socket{
  static OPEN=1;static instance:Socket;readyState=1;bufferedAmount=0;sent:any[]=[];
  onopen:any;onmessage:any;onclose:any;onerror:any;
  constructor(){Socket.instance=this;}send(s:string){this.sent.push(JSON.parse(s));}close(){this.readyState=3;}
  receive(packet:object){this.onmessage({data:JSON.stringify(packet)});}
 }
 Object.assign(globalThis,{window:{setInterval:()=>1,sessionStorage:storage(session),localStorage:storage(local)},WebSocket:Socket});
 const handler={onStatus:()=>{},onMessage:()=>{},onPing:()=>{}};
 const a=new NetworkClient(handler),b=new NetworkClient(handler),c=new NetworkClient(handler);
 try{
  a.connect('ws://test');let ws=Socket.instance;ws.onopen();assert.deepEqual(ws.sent[0],{type:'hello',snapshotProtocol:2});
  ws.receive({type:'lobby_welcome',snapshotProtocol:2,resumeToken:'battle'});ws.receive({type:'joined'});
  a.disconnect();session.clear();
  b.connect('ws://test');ws=Socket.instance;ws.onopen();assert.deepEqual(ws.sent[0],{type:'hello',snapshotProtocol:2,recoverToken:'battle'});
  ws.receive({type:'lobby_welcome',snapshotProtocol:2,resumeToken:'new-visitor'});
  b.disconnect();session.clear();
  c.connect('ws://test');ws=Socket.instance;ws.onopen();assert.deepEqual(ws.sent[0],{type:'hello',snapshotProtocol:2,recoverToken:'battle'});
  ws.receive({type:'lobby_welcome',snapshotProtocol:2,resumeToken:'battle'});
  c.connect('ws://test');ws=Socket.instance;ws.onopen();assert.deepEqual(ws.sent[0],{type:'hello',snapshotProtocol:2,resumeToken:'battle'});
 }finally{a.disconnect();b.disconnect();c.disconnect();Object.assign(globalThis,original);}
});

function withProtocolClient(run:(net:NetworkClient,fixture:{
  socket:()=>FakeProtocolSocket;timers:Map<number,()=>void>;advance:(ms:number)=>void;messages:any[];statuses:string[];
})=>void){
  const saved={window:globalThis.window,WebSocket:globalThis.WebSocket,clearTimeout:globalThis.clearTimeout,clearInterval:globalThis.clearInterval,now:Date.now};
  let time=0,id=0;const timers=new Map<number,()=>void>(),messages:any[]=[],statuses:string[]=[];
  const set=(fn:()=>void)=>{timers.set(++id,fn);return id;};
  FakeProtocolSocket.instances=[];
  Object.assign(globalThis,{window:{setInterval:set,setTimeout:set},WebSocket:FakeProtocolSocket,clearTimeout:(i:number)=>timers.delete(i),clearInterval:(i:number)=>timers.delete(i)});
  Date.now=()=>time;
  const net=new NetworkClient({onStatus:s=>statuses.push(s),onMessage:m=>messages.push(m),onPing:()=>{}},true);
  try{
    net.connect('ws://test');FakeProtocolSocket.instances[0].onopen();
    run(net,{socket:()=>FakeProtocolSocket.instances.at(-1)!,timers,messages,statuses,advance:ms=>{time+=ms;for(const fn of [...timers.values()])fn();}});
  }finally{
    net.disconnect();Object.assign(globalThis,{window:saved.window,WebSocket:saved.WebSocket,clearTimeout:saved.clearTimeout,clearInterval:saved.clearInterval});Date.now=saved.now;
  }
}
class FakeProtocolSocket{
  static OPEN=1;static instances:FakeProtocolSocket[]=[];
  readyState=1;bufferedAmount=0;sent:any[]=[];closeCode?:number;
  onopen:any;onmessage:any;onclose:any;onerror:any;
  constructor(){FakeProtocolSocket.instances.push(this);}
  send(raw:string){this.sent.push(JSON.parse(raw));}
  receive(packet:unknown){this.onmessage?.({data:JSON.stringify(packet)});}
  close(code?:number){this.closeCode=code;this.readyState=3;}
}
test('missing delta requests a keyframe immediately, retries on heartbeat, and resumes without dropping reliable events',()=>withProtocolClient((net,f)=>{
  const ws=f.socket();
  ws.receive({type:'lobby_welcome',snapshotProtocol:2});
  ws.receive({type:'joined'});
  ws.receive(['K',7,1,{type:'snapshot',tick:1,effects:[]}]);
  ws.receive(['D',7,3,2,[ [{},[]],{}]]);
  const requests=()=>ws.sent.filter(p=>p.type==='snapshot_resync');
  assert.deepEqual(requests(),[{type:'snapshot_resync',epoch:7,lastTick:1}]);
  ws.receive(['D',7,4,3,[[{},[]],{}]]);
  ws.receive({type:'battle_effects',epoch:7,tick:4,effects:[{id:1}]});
  assert.equal(requests().length,1);assert.equal(f.messages.at(-1).type,'battle_effects');
  f.advance(2000);assert.equal(requests().length,2);
  ws.receive(['K',7,5,{type:'snapshot',tick:5,effects:[]}]);
  ws.receive(['D',7,6,5,[[{},[]],{}]]);
  f.advance(2000);
  assert.equal(requests().length,2);assert.equal(net.connected,true);
  assert.deepEqual(f.messages.filter(m=>m.type==='snapshot').map(m=>m.tick),[1,5,6]);
}));
test('old or future welcome version shows a protocol error without retry, but manual reconnect works',()=>{
  for(const snapshotProtocol of [undefined,1,3])withProtocolClient((net,f)=>{
    const ws=f.socket(),late=ws.onclose;
    ws.receive({type:'lobby_welcome',snapshotProtocol});
    assert.equal(ws.closeCode,4003);assert.equal(net.connected,false);
    assert.equal(f.messages.at(-1).code,'protocol_mismatch');assert.match(f.messages.at(-1).message,/刷新/);
    late({code:1006});f.advance(10000);assert.equal(f.timers.size,0);
    assert.equal(FakeProtocolSocket.instances.length,1);
    net.connect('ws://test');f.socket().receive({type:'lobby_welcome',snapshotProtocol:2});
    assert.equal(net.connected,true);
  });
});
test('explicit protocol rejection stops retry even if close reason is missing',()=>withProtocolClient((net,f)=>{
  const ws=f.socket(),late=ws.onclose;
  ws.receive({type:'lobby_error',code:'protocol_mismatch',message:'游戏已更新，请重新加载网页'});
  late({code:1013,reason:''});f.advance(10000);
  assert.equal(net.connected,false);assert.equal(f.timers.size,0);
  assert.equal(FakeProtocolSocket.instances.length,1);
  assert.equal(f.messages.at(-1).message,'游戏已更新，请重新加载网页');
}));
test('protocol-specific 1013 close alone shows an error; unrelated overload still retries',()=>withProtocolClient((net,f)=>{
  f.socket().onclose({code:1013,reason:'snapshot protocol mismatch'});
  assert.equal(f.timers.size,0);assert.equal(f.messages.at(-1).code,'protocol_mismatch');
  net.connect('ws://test');f.socket().onclose({code:1013,reason:'server busy'});
  assert.equal(f.timers.size,1);
}));

test('joined during resource loading does not start battle telemetry',()=>withProtocolClient((net,f)=>{
 const ws=f.socket();ws.receive({type:'lobby_welcome',snapshotProtocol:2});ws.receive({type:'joined'});
 ws.receive(['K',1,1,{type:'snapshot',tick:1}]);
 assert.equal(net.performance.take(performance.now()+10000,false,true),null);
 // Only the gameplay entry point starts collection when the first real frame can render.
 const now=performance.now();net.performance.start(now,false);
 ws.receive(['K',1,2,{type:'snapshot',tick:2}]);
 const sample=net.performance.take(now+6000,false,true);
 assert.equal(sample?.snapshotCount,1);
}));
