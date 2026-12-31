// Separate process: parsing/reconstruction and consistency hashing are excluded
// from the authoritative GameRoom process's CPU/GC timings.
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
import {SnapshotReceiver} from './snapshotDelta.mjs';
import {SnapshotStream} from '../../../shared/network/snapshotStream.mjs';
const require=createRequire(new URL('../../../server/package.json',import.meta.url));
const {WebSocket}=require('ws');
const [port,mode]=process.argv.slice(2);
const clients=[];let opened=0;
function canonical(value){
  if(value===null||typeof value!=='object')return value;
  if(Array.isArray(value))return value.map(canonical);
  return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
}
for(let i=0;i<10;i++){
  const socket=new WebSocket('ws://127.0.0.1:'+port+'/snapshot?id='+i);
  const receiver=new SnapshotReceiver(),stream=new SnapshotStream(),rows=[];
  let effects=[],effectTick=-1;
  const client={socket,rows,errors:[],last:null};clients.push(client);
  socket.on('open',()=>{if(++opened===10)process.send?.({type:'ready'});});
  socket.on('error',e=>client.errors.push(String(e)));
  socket.on('message',data=>{
    const start=performance.now(),arrival=Date.now();
    try{
      const wire=JSON.parse(data.toString());
      const production=mode==='delta'&&process.env.GAME_PRODUCTION_DELTA==='1';
      if(production&&wire.type==='battle_effects'){stream.receive(wire);effects=wire.effects;effectTick=wire.tick;return;}
      if(!Array.isArray(wire)&&wire.type!=='snapshot'){if(production)stream.receive(wire);return;}
      let snapshot=mode==='delta'?(production?stream.receive(wire):receiver.receive(wire)):wire;
      if(production&&snapshot?.tick===effectTick)snapshot={...snapshot,effects};
      if(!snapshot)throw Error('Could not reconstruct snapshot: '+JSON.stringify(wire.slice?.(0,4)??wire));
      const decodeMs=performance.now()-start;
      const digest=createHash('sha256').update(JSON.stringify(canonical(snapshot))).digest('hex');
      rows.push({tick:snapshot.tick,arrival,decodeMs,digest});client.last=snapshot;
    }catch(e){client.errors.push(String(e));}
  });
}
let stopped=false;
process.on('message',message=>{
  if(message.type==='report'){
    process.send?.({type:'report',clients:clients.map(c=>({rows:c.rows,errors:c.errors,last:c.last}))});
  }else if(message.type==='stop'&&!stopped){
    stopped=true;for(const c of clients)c.socket.terminate();
    process.disconnect();
  }
});
