// Local repeatable smoke/load test: actual WS transport and lobby, no external
// server or active match touched. Delay injection is application-level only.
import {once} from 'node:events';
import {SNAPSHOT_PROTOCOL_VERSION} from '../../shared/network/snapshotDelta.mjs';
import {SnapshotStream} from '../../shared/network/snapshotStream.mjs';
import {setTimeout as sleep} from 'node:timers/promises';
import {WebSocket,WebSocketServer} from 'ws';
import {LobbyCoordinator} from '../src/lobbyCoordinator.js';
import {lanCompression} from '../src/wsOptions.js';
import {bindLobbySocket} from '../src/lobbyTransport.js';
import type {SnapshotMessage} from '../src/protocol.js';
type Packet={type:string;[key:string]:any};
class Peer{
  readonly ws:WebSocket;
  packets:Packet[]=[];
  private stream=new SnapshotStream<SnapshotMessage,Packet>();
  private failure?:string;
  resyncs=0;
  private loadedId?:string;
  seq=0;
  private sent=new Map<number,number>();
  latencies:number[]=[];
  frames=0;
  bytes=0;
  wireBytes(){return (this.ws as unknown as {_socket:{bytesRead:number}})._socket.bytesRead;}
  constructor(url:string){
    this.ws=new WebSocket(url);
    this.ws.on('message',data=>{
      const raw=data.toString();
      this.bytes+=Buffer.byteLength(raw);
      const m=this.stream.receive(JSON.parse(raw));
      const request=this.stream.decoder.takeKeyframeRequest();
      if(request){this.resyncs++;this.send({type:'snapshot_resync',...request});}
      if(!m)return;
      if(m.type==='lobby_error')this.failure=m.message;
      if(m.type==='room_state'&&m.room?.status==='loading'&&m.room.loadingId!==this.loadedId){this.loadedId=m.room.loadingId;this.send({type:'room_loaded',loadingId:this.loadedId});}
      if(m.type==='snapshot'){
        this.frames++;
        const ack=(m as SnapshotMessage).inputAck??0;
        for(const [seq,at] of this.sent)if(seq<=ack){this.latencies.push(performance.now()-at);this.sent.delete(seq);}
      }else this.packets.push(m);
    });
  }
  send(data:object){this.ws.send(JSON.stringify(data));}
  async wait(type:string,check:(m:Packet)=>boolean=()=>true):Promise<Packet>{
    const deadline=Date.now()+4000;
    for(;;){
      if(this.failure)throw Error(this.failure);
      const m=this.packets.find(p=>p.type===type&&check(p));if(m)return m;
      if(Date.now()>deadline)throw Error('Timeout: '+type);await sleep(10);
    }
  }
  async connect(){await once(this.ws,'open');this.send({type:'hello',snapshotProtocol:SNAPSHOT_PROTOCOL_VERSION});const msg=await this.wait('lobby_welcome');if(msg.snapshotProtocol!==SNAPSHOT_PROTOCOL_VERSION)throw Error('Protocol mismatch');return msg;}
  async move(x:number,y:number,delay:number){
    const seq=++this.seq;this.sent.set(seq,performance.now());
    await sleep(delay);this.send({type:'move',seq,x,y});
  }
}
const quantile=(ns:number[],p:number)=>{const a=[...ns].sort((x,y)=>x-y);return Number((a[Math.max(0,Math.ceil(a.length*p)-1)]??0).toFixed(1));};
for(const count of [2,6,10]){
 const lobby=new LobbyCoordinator(),wss=new WebSocketServer({host:'127.0.0.1',port:0,perMessageDeflate:process.argv.includes('--no-compression')?false:lanCompression});
 wss.on('connection',ws=>bindLobbySocket(lobby,ws));
 await once(wss,'listening');
 const url='ws://127.0.0.1:'+(wss.address() as {port:number}).port;
 const peers=Array.from({length:count},()=>new Peer(url));
 try{
  const welcome=await Promise.all(peers.map(p=>p.connect()));
  peers[0].send({type:'room_create',name:'LAN load'});
  const room=(await peers[0].wait('room_state',m=>!!m.room)).room;
  for(const p of peers.slice(1))p.send({type:'room_join',roomId:room.id});
  await peers[0].wait('room_state',m=>m.room?.members.length===count);
  peers.forEach(p=>p.send({type:'room_ready',ready:true}));
  await peers[0].wait('room_state',m=>m.room?.members.length===count&&m.room.members.every((p:any)=>p.ready));
  peers[0].send({type:'room_start'});
  const joined=await Promise.all(peers.map(p=>p.wait('joined')));
  const game=lobby.rooms.get(room.id)!.game!;
  game.nextWaveTime=0;
  for(const [i,m] of joined.entries()){const p=game.players.get(m.playerId)!;p.x=2900+i*18;p.y=420+i*12;}
  const initial=peers.map(p=>({frames:p.frames,bytes:p.bytes,wire:p.wireBytes()}));
  const start=performance.now(),tick=game.tick;
  for(let round=0;round<25;round++){
    await Promise.all(peers.map((p,i)=>p.move(2900+i*18+(round%2?70:-70),420+i*12,(round*17+i*11)%65)));
    await sleep(55);
  }
  await sleep(250);
  const seconds=(performance.now()-start)/1000,latencies=peers.flatMap(p=>p.latencies);
  if(latencies.length!==count*25)throw Error('Missing input ack '+latencies.length);
  if(peers.some((p,i)=>p.frames<=initial[i].frames||p.resyncs))throw Error('Unexpected empty or broken snapshot stream');
  const r={players:count,inputs:latencies.length,tickHz:Number(((game.tick-tick)/seconds).toFixed(2)),
    ackP95ms:quantile(latencies,.95),ackP99ms:quantile(latencies,.99),
    worstPeerP95ms:Math.max(...peers.map(p=>quantile(p.latencies,.95))),
    snapshotsPerSecond:Math.round(peers.reduce((n,p,i)=>n+p.frames-initial[i].frames,0)/seconds/count),
    meanWireKiBPerSecondPerPeer:Math.round(peers.reduce((n,p,i)=>n+p.wireBytes()-initial[i].wire,0)/seconds/count/1024),
    meanJsonKiBPerSecondPerPeer:Math.round(peers.reduce((n,p,i)=>n+p.bytes-initial[i].bytes,0)/seconds/count/1024),
    ...game.networkMetrics()};
  console.log(JSON.stringify(r));
  void welcome;
 }finally{lobby.stop();for(const p of peers)p.ws.terminate();await new Promise<void>(resolve=>wss.close(()=>resolve()));}
}
