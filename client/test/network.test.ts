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
    second.receive({type:'snapshot',tick:1});
    time=5000;second.receive({type:'snapshot',tick:2});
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
    assert.deepEqual(ws.sent[0],{type:'hello'});
    ws.receive({type:'lobby_welcome',resumeToken:'guest-token',resumed:false,room:null});
    for(let step=1;step<=6;step++){
      time=step*6000;ws.receive({type:'pong',t:time});wake();assert.equal(net.connected,true);
    }
    // Waiting-room pongs are enough even when no simulation exists.
    assert.equal(statuses.filter(x=>x==='connected').length,1);
    // Reconnect preserves identity only for the same server.
    ws.onclose({code:1006});assert.equal(net.connected,false);
    retry();ws=Socket.instances[1];ws.onopen();
    assert.deepEqual(ws.sent[0],{type:'hello',resumeToken:'guest-token'});
    ws.receive({type:'lobby_welcome',resumeToken:'guest-token',resumed:true,room:{status:'playing'}});
    ws.receive({type:'welcome'});ws.receive({type:'joined'});ws.receive({type:'snapshot',tick:1});
    time+=6000;ws.receive({type:'pong',t:time});ws.receive({type:'snapshot',tick:2});wake();assert.equal(net.connected,true);
    // Rematch moves back to waiting: watchdog must stop demanding gameplay ticks.
    ws.receive({type:'room_state',room:{status:'waiting'}});
    time+=9000;ws.receive({type:'pong',t:time});wake();assert.equal(net.connected,true);
    // New battle stalls even when heartbeat succeeds.
    ws.receive({type:'welcome'});ws.receive({type:'joined'});ws.receive({type:'snapshot',tick:1});
    time+=9001;ws.receive({type:'pong',t:time});wake();assert.equal(net.connected,false);
    retry();ws=Socket.instances[2];ws.onopen();assert.deepEqual(ws.sent[0],{type:'hello',resumeToken:'guest-token'});
    ws.receive({type:'lobby_welcome',resumeToken:'guest-token'});
    // Replaced tab must not automatically reconnect with the stolen token.
    ws.onclose({code:4001});assert.equal(net.connected,false);assert.equal(replaced,1);assert.equal(timers.size,0);
    net.connect(server);ws=Socket.instances[3];ws.onopen();assert.deepEqual(ws.sent[0],{type:'hello'});
    ws.receive({type:'lobby_welcome',resumeToken:'other-token'});
    net.connect('ws://other:3001');ws=Socket.instances[4];ws.onopen();assert.deepEqual(ws.sent[0],{type:'hello'});
    net.disconnect();assert.equal(timers.size,0);
  }finally{
    net.disconnect();Object.assign(globalThis,{window:original.window,WebSocket:original.WebSocket,clearInterval:original.clearInterval,clearTimeout:original.clearTimeout});Date.now=original.now;
  }
});
