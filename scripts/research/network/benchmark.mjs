import assert from 'node:assert/strict';
import {createReadStream,writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {performance,PerformanceObserver} from 'node:perf_hooks';
import {constants,deflateRawSync,inflateRawSync} from 'node:zlib';
import {encode,decode} from '@msgpack/msgpack';
import {SnapshotSender,SnapshotReceiver} from './snapshotDelta.mjs';
import {compactPacket,expandPacket} from './compactDelta.mjs';

const file=process.argv[2],output=process.argv[3];
if(!file||!output)throw Error('usage: pnpm bench <trace.tsv> <report.json> [mode,...]');
const selected=process.argv[4]?.split(',')??['json-zlib','msgpack','msgpack-zlib','delta-json','delta-json-zlib','delta-msgpack','delta-msgpack-zlib'];
const quantile=(values,q)=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.min(sorted.length-1,Math.floor(sorted.length*q))]??0;};
const round=n=>Math.round(n*1000)/1000;
const stats=values=>({mean:round(values.reduce((a,b)=>a+b,0)/values.length),p50:round(quantile(values,.5)),p95:round(quantile(values,.95)),p99:round(quantile(values,.99)),max:round(Math.max(...values))});
const flush=constants.Z_SYNC_FLUSH;
const zopts={level:1,memLevel:5,flush,finishFlush:flush};
const suffix=Buffer.from([0,0,255,255]);
function pack(bytes,compressed){
  if(!compressed||bytes.byteLength<1024)return {bytes,compressed:false};
  return {bytes:deflateRawSync(bytes,zopts).subarray(0,-4),compressed:true};
}
function unpack(p){
  return p.compressed?inflateRawSync(Buffer.concat([p.bytes,suffix]),{finishFlush:flush}):p.bytes;
}
function wsFrameBytes(n){return n+(n<126?2:n<65536?4:10);}
const gc=[];
const observer=new PerformanceObserver(list=>gc.push(...list.getEntries().map(e=>({start:e.startTime,duration:e.duration}))));
observer.observe({entryTypes:['gc']});
const reports=[];
for(const mode of selected){
  global.gc?.();await new Promise(r=>setImmediate(r));
  const binary=mode.includes('msgpack'),delta=mode.startsWith('delta'),compress=mode.endsWith('zlib'),compact=mode.includes('compact'),keyOnly=mode.endsWith('keyzlib');
  const peers=new Map(),tickMs=new Map(),encodeMs=[],decodeMs=[],codecMs=[],compressMs=[],unpackMs=[],rawSize=[],wireSize=[],keySize=[],deltaSize=[];
  let frames=0,keys=0,encodedTotal=0,wireTotal=0;
  const begin=performance.now(),cpu=process.cpuUsage(),rssStart=process.memoryUsage().rss;
  let maxRss=rssStart;
  const input=createInterface({input:createReadStream(file),crlfDelay:Infinity});
  for await(const line of input){
    const split=line.indexOf('\t'),id=line.slice(0,split),json=line.slice(split+1);
    let peer=peers.get(id);if(!peer){peer={s:new SnapshotSender(),r:new SnapshotReceiver()};peers.set(id,peer);}
    const raw=Buffer.byteLength(json);
    // Baseline already has its serialized string. Other modes currently have
    // to parse it in this experiment. Count that cost, not just encoder time.
    const start=performance.now();
    const parsed=binary||delta?JSON.parse(json):undefined;
    const prepared=delta?peer.s.prepare(parsed):undefined;
    const packet=prepared?.packet??parsed;
    const bytes=binary?encode(compact?compactPacket(packet):packet):Buffer.from(delta?JSON.stringify(packet):json);
    const encodedAt=performance.now(),packed=pack(bytes,compress&&(!keyOnly||packet[0]==='K')),sentAt=performance.now();
    prepared?.commit();
    const decodedAt=performance.now(),unpacked=unpack(packed),inflatedAt=performance.now();
    const decoded=binary?decode(unpacked):JSON.parse(Buffer.from(unpacked).toString());
    const reconstructed=delta?peer.r.receive(compact?expandPacket(decoded):decoded):decoded;
    const done=performance.now();
    assert.deepEqual(reconstructed,parsed??JSON.parse(json),'round trip peer '+id+' '+mode+' tick '+reconstructed?.tick);
    const key=delta&&packet[0]==='K',wire=wsFrameBytes(packed.bytes.byteLength);
    // First 30 ticks warm up the JIT. Verify them but exclude them from metrics.
    if(reconstructed.tick<=30)continue;
    if(key){keys++;keySize.push(wire);}else if(delta)deltaSize.push(wire);
    frames++;rawSize.push(raw);encodedTotal+=bytes.byteLength;wireTotal+=wire;wireSize.push(wire);
    const send=sentAt-start;encodeMs.push(send);codecMs.push(encodedAt-start);compressMs.push(sentAt-encodedAt);
    unpackMs.push(inflatedAt-decodedAt);decodeMs.push(done-decodedAt);
    tickMs.set(reconstructed.tick,(tickMs.get(reconstructed.tick)??0)+send);
    if(frames%300===0)maxRss=Math.max(maxRss,process.memoryUsage().rss);
  }
  const end=performance.now(),usage=process.cpuUsage(cpu);
  await new Promise(r=>setImmediate(r));
  const measuredGC=gc.filter(e=>e.start>=begin&&e.start<=end);
  const result={mode,frames,peers:peers.size,keys,rawBytes:stats(rawSize),wireBytes:stats(wireSize),
    keyWireBytes:keySize.length?stats(keySize):null,deltaWireBytes:deltaSize.length?stats(deltaSize):null,
    meanEncodedBytes:round(encodedTotal/frames),wireMbps10At30Hz:round(wireTotal/frames*30*10*8/1e6),
    encodeMs:stats(encodeMs),codecMs:stats(codecMs),compressMs:stats(compressMs),
    decodeMs:stats(decodeMs),inflateMs:stats(unpackMs),encodeTenPerTickMs:stats([...tickMs.values()]),
    processCpuMs:round((usage.user+usage.system)/1000),elapsedMs:round(end-begin),
    gcMs:round(measuredGC.reduce((sum,e)=>sum+e.duration,0)),gcEvents:measuredGC.length,
    rssStartMiB:round(rssStart/2**20),peakSampleRssMiB:round(maxRss/2**20),
    roundTripExact:true,notes:'GC and process CPU include trace I/O and verification; synchronous zlib models CPU cost, not actual WS worker scheduling.'};
  reports.push(result);console.log(JSON.stringify(result));writeFileSync(output,JSON.stringify(reports,null,2));
}
observer.disconnect();
