import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,createReadStream,writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
import {setTimeout as sleep} from 'node:timers/promises';
import {encode,decode} from '@msgpack/msgpack';
import {SnapshotSender,SnapshotReceiver,TickDiffCache} from './snapshotDelta.mjs';
import {compactPacket,expandPacket} from './compactDelta.mjs';
import {createThrottle} from './tcpThrottle.mjs';
import {lanCompression} from '../../../server/src/wsOptions.ts';

const require=createRequire(new URL('../../../server/package.json',import.meta.url));
const {WebSocket,WebSocketServer}=require('ws');
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const trace=process.argv[2],output=process.argv[3];
const modes=process.argv[4]?.split(',')??['json-zlib','delta-json-zlib','delta-msgpack-compact-keyzlib','delta-msgpack-compact-zlib'];
const count=Number(process.env.REPLAY_TICKS??360),skip=90,frames=[];
for await(const line of createInterface({input:createReadStream(trace),crlfDelay:Infinity})){
  const split=line.indexOf('\t'),peer=Number(line.slice(0,split)),json=line.slice(split+1);
  if(peer===0)frames.push([]);
  frames.at(-1).push(json);
  if(frames.length>=skip+count&&peer===9)break;
}
const replay=frames.slice(skip);
// In a future DTO-first implementation these objects already exist. This
// optimistic bound excludes the current JSON parse (not a production claim).
const directDto=process.env.PREPARSED==='1';
const dto=directDto?replay.map(tick=>tick.map(json=>JSON.parse(json))):undefined;
const sharedDto=directDto&&process.env.SHARED_DTO==='1';
// Simulate reference identity already available in broadcastSnapshots' shared
// base DTOs. Interning below is outside timed replay and is NOT proposed for
// production. Equality by serialized contents prevents cross-viewer leakage.
if(sharedDto)for(const tick of dto){
  const pool=new Map();
  for(const view of tick)for(const k of ['players','minions','structures','relics','projectiles','zones','scoreboard']){
    if(!Array.isArray(view[k]))continue;
    view[k]=view[k].map(row=>{const key=JSON.stringify(row);if(pool.has(key))return pool.get(key);pool.set(key,row);return row;});
  }
}
assert.equal(replay.length,count);assert.ok(replay.every(f=>f.length===10));
const routes=new Map([
  ['/','<html><script src="/msgpack.js"></script><script type="module" src="/liveReplayClient.mjs"></script></html>'],
  ...['liveReplayClient.mjs','snapshotDelta.mjs','compactDelta.mjs'].map(name=>['/'+name,readFileSync(new URL(name,import.meta.url))]),
  ['/msgpack.js',readFileSync(new URL('node_modules/@msgpack/msgpack/dist.umd/msgpack.min.js',import.meta.url))]
]);
const stats=values=>{const v=[...values].sort((a,b)=>a-b),q=p=>v[Math.min(v.length-1,Math.floor(v.length*p))]??0;return {mean:+(v.reduce((a,b)=>a+b,0)/v.length).toFixed(3),p95:+q(.95).toFixed(3),p99:+q(.99).toFixed(3),max:+(v.at(-1)??0).toFixed(3)};};
async function waitFor(check,timeout=8000){
  const end=Date.now()+timeout;
  while(Date.now()<end){if(await check())return;await sleep(20);}
  throw Error('replay timeout');
}
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const reports=[];
try{
 for(const mode of modes){
  const binary=mode.includes('msgpack'),delta=mode.startsWith('delta'),compact=mode.includes('compact'),keyOnly=mode.endsWith('keyzlib');
  const peers=new Map(),clients=[];
  const server=createServer((req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname,data=routes.get(path);
    if(data===undefined){res.writeHead(404).end();return;}
    res.setHeader('Content-Type',path==='/'?'text/html':'text/javascript');res.end(data);
  });
  // Optional comparison only: a per-socket server compression dictionary
  // can exploit similarity of full frames without changing the state protocol.
  // Do not enable this in production without secret-isolation and per-peer
  // memory review. Client compression settings are unchanged.
  const wsCompression=mode.includes('context')?{...lanCompression,serverNoContextTakeover:false}:lanCompression;
  const wss=new WebSocketServer({server,perMessageDeflate:wsCompression});
  wss.on('connection',(ws,req)=>{
    const id=Number(new URL(req.url,'http://localhost').searchParams.get('id'));
    peers.set(id,{ws,socket:req.socket,start:0,sender:new SnapshotSender(),maxBuffer:0});
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port,page=await browser.newPage();
  const kbps=Number(process.env.THROTTLE_KBPS??0),stall=Number(process.env.THROTTLE_STALL_MS??0);
  const proxy=kbps?await createThrottle(port,kbps,stall):undefined;
  try{
   for(let id=1;id<10;id++){
    const ws=new WebSocket('ws://127.0.0.1:'+port+'/snapshot?id='+id);ws.binaryType='arraybuffer';
    const r=new SnapshotReceiver(),report={rows:[],last:null,error:null};
    ws.on('message',(data,isBinary)=>{
      try{
        const arrive=Date.now(),start=performance.now();
        let value=isBinary?decode(new Uint8Array(data)):JSON.parse(Buffer.from(data).toString());
        if(compact)value=expandPacket(value);
        if(delta)value=r.receive(value);
        if(!value)throw Error('unreconstructable snapshot');
        report.rows.push({tick:value.tick,arrival:arrive,decodeMs:performance.now()-start});report.last=value;
      }catch(e){report.error=String(e);}
    });
    clients.push({ws,report});
   }
   await page.goto('http://127.0.0.1:'+(proxy?.port??port)+'/?mode='+mode);
   await page.waitForFunction(()=>window.__replay?.ready===true);
   await waitFor(()=>peers.size===10&&clients.every(c=>c.ws.readyState===WebSocket.OPEN));
   for(const peer of peers.values())peer.start=peer.socket.bytesWritten;
   const wallSent=new Map(),sendMs=[],wakeJitter=[],started=performance.now();
   for(let i=0;i<replay.length;i++){
    const target=started+i*1000/30,delay=target-performance.now();if(delay>0)await sleep(delay);
    const cache=sharedDto?new TickDiffCache():undefined;
    const begin=performance.now();wakeJitter.push(Math.max(0,begin-target));
    for(const [id,p] of peers){
      const json=replay[i][id];
      const state=binary||delta?(dto?.[i][id]??JSON.parse(json)):undefined;
      const pending=delta?p.sender.prepare(state,cache):undefined;
      const packet=pending?.packet??state;
      const data=binary?encode(compact?compactPacket(packet):packet):delta?JSON.stringify(packet):json;
      if(id===0)wallSent.set(state?.tick??JSON.parse(json).tick,Date.now());
      p.ws.send(data,{compress:mode.endsWith('zlib')&&(!keyOnly||packet[0]==='K')});
      pending?.commit();p.maxBuffer=Math.max(p.maxBuffer,p.ws.bufferedAmount);
    }
    sendMs.push(performance.now()-begin);
   }
   await waitFor(async()=>clients.every(c=>c.report.rows.length===count)&&await page.evaluate(n=>window.__replay.rows.length===n,count),proxy?25000:8000);
   const br=await page.evaluate(()=>window.__replay);
   assert.equal(br.error,null);assert.deepEqual(br.last,JSON.parse(replay.at(-1)[0]));
   for(let i=0;i<clients.length;i++){
    const r=clients[i].report;
    assert.equal(r.error,null);assert.deepEqual(r.last,JSON.parse(replay.at(-1)[i+1]));
   }
   const gaps=br.rows.slice(1).map((v,i)=>v.arrival-br.rows[i].arrival);
   const wire=[...peers.values()].map(p=>p.socket.bytesWritten-p.start);
   const row={mode,directDto,sharedDto,throttle:proxy?{kbps,stallMs:stall,...proxy.metrics}:null,frames:count,peers:10,browserPeers:1,wireBytesPerViewerFrame:stats(wire.map(n=>n/count)),
     actualWireMbps:stats([wire.reduce((a,b)=>a+b,0)*30/count*8/1e6]).mean,
     serverSendTenMs:stats(sendMs.slice(30)),schedulerLatenessMs:stats(wakeJitter.slice(30)),
     maxBufferedBytes:Math.max(...[...peers.values()].map(p=>p.maxBuffer)),
     browserDecodeMs:stats(br.rows.slice(30).map(r=>r.decodeMs)),browserGapMs:stats(gaps.slice(30)),
     browserGapOver150:gaps.filter(n=>n>=150).length,browserSendReceiveMs:stats(br.rows.slice(30).map(r=>r.arrival-wallSent.get(r.tick))),
     exactFinalSnapshot:true,receivedPerPeer:count};
   reports.push(row);console.log(JSON.stringify(row));writeFileSync(output,JSON.stringify(reports,null,2));
  }finally{
   await page.close();if(proxy)await proxy.close();for(const c of clients)c.ws.terminate();
   for(const p of peers.values())p.ws.terminate();
   await new Promise(resolve=>wss.close(resolve));await new Promise(resolve=>server.close(resolve));
  }
 }
}finally{await browser.close();}
