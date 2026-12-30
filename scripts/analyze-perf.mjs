import {createReadStream} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const args=process.argv.slice(2);
const flag=(name)=>{const i=args.indexOf(name);return i<0?undefined:args[i+1];};
if(args.includes('--help')){
  console.log('pnpm logs:analyze [--minutes 30] [--dir logs] [--since ISO_TIME]');
  process.exit(0);
}
const dir=resolve(flag('--dir')??process.env.LOL_WEB_LOG_DIR??fileURLToPath(new URL('../logs/',import.meta.url)));
const since=flag('--since')?Date.parse(flag('--since')):Date.now()-Number(flag('--minutes')??30)*60000;
if(!Number.isFinite(since)){console.error('Invalid --since or --minutes');process.exit(1);}
const max=(a,b)=>Math.max(a??0,b??0);
const groups=new Map();let total=0;
let files;
try{files=(await readdir(dir)).filter(name=>/^game-\d{4}-.*-\d{3,}\.ndjson$/.test(name)).sort();}
catch{console.error('No performance logs in '+dir);process.exit(1);}
for(const file of files){
 const reader=createInterface({input:createReadStream(join(dir,file)),crlfDelay:Infinity});
 try{
  for await(const line of reader){
    let e;try{e=JSON.parse(line);}catch{continue;}
    const at=Date.parse(e.ts);if(!Number.isFinite(at)||at<since)continue;total++;
    // Same run, approximately overlapping collection windows.
    const key=e.runId??'unknown';
    const g=groups.get(key)??{hosts:[],rooms:[],peers:[],clients:[],events:[]};groups.set(key,g);
    if(e.event==='host_perf')g.hosts.push(e);
    else if(e.event==='room_perf')g.rooms.push(e);
    else if(e.event==='peer_perf')g.peers.push(e);
    else if(e.event==='client_perf')g.clients.push(e);
    else if(e.level==='warn'||e.level==='error')g.events.push(e);
  }
 }catch(error){console.warn('Could not read '+file+': '+error.code);}
}
function peak(rows,field){return rows.reduce((v,r)=>max(v,field(r)),0);}
function related(rows,e,match=()=>true){
 const end=Date.parse(e.ts),window=e.windowMs??6000;
 return rows.filter(r=>match(r)&&Date.parse(r.ts)>=end-window-2500&&Date.parse(r.ts)<=end+5500);
}
// Old clients mixed foreground and background in the same frame metric.
const legacyMixed=e=>e.backgroundResumes===undefined&&(e.hidden||e.hiddenFrames>0||e.visibilityChanges>0);
const severity=e=>Math.max(e.frameMaxMs??0,e.renderMaxMs??0,e.snapshotGapMaxMs??0,e.ackMaxMs??0,e.pingMaxMs??0);
console.log('Log entries:',total,'| since:',new Date(since).toISOString());
for(const [id,g] of groups){
 const h=g.hosts,r=g.rooms,p=g.peers,c=g.clients;
 const front=c.filter(e=>!legacyMixed(e));
 const mixed=c.filter(legacyMixed);
 console.log('\nRun '+id.slice(0,8),
  '| host loop max',peak(h,e=>e.loopMaxMs),'ms',
  '| simulation max',peak(r,e=>e.simulation?.maxMs),'ms',
  '| snapshot max',peak(r,e=>e.snapshot?.maxMs),'ms',
  '| foreground frame gap max',peak(front,e=>e.frameMaxMs),'ms',
  '| dropped simulation ms',r.reduce((n,e)=>n+(e.droppedMs??0),0));
 const wireWindows=new Map();
 for(const e of p){if(typeof e.socket?.wireBytes!=='number'||!(e.windowMs>0))continue;
  const key=(e.sampleId??e.ts)+'/'+e.roomId,old=wireWindows.get(key)??{bytes:0,json:0,ms:e.windowMs};
  old.bytes+=e.socket.wireBytes;old.json+=e.socket.jsonBytes??0;wireWindows.set(key,old);}
 if(wireWindows.size){const rows=[...wireWindows.values()],rate=peak(rows,e=>e.bytes/e.ms*1000/1048576);
  console.log('Wire TCP payload (compressed WS framing): peak room',rate.toFixed(2),'MiB/s | raw JSON peak',peak(rows,e=>e.json/e.ms*1000/1048576).toFixed(2),'MiB/s');}
 const resumed=c.filter(e=>e.backgroundResumes>0).sort((a,b)=>b.backgroundResumeMaxMs-a.backgroundResumeMaxMs);
 if(resumed.length)console.log('Background resume windows:',resumed.length,'| max',peak(resumed,e=>e.backgroundResumeMaxMs),'ms (not foreground stutter)');
 if(mixed.length){
  console.log('Legacy mixed visibility windows:',mixed.length,'| max',peak(mixed,e=>e.frameMaxMs),'ms (not ranked as foreground)');
  for(const e of mixed.filter(e=>e.level==='warn').sort((a,b)=>severity(b)-severity(a)).slice(0,4)){
    console.log(e.ts,e.playerId,'legacy visibility mixed','frame',e.frameMaxMs,'render',e.renderMaxMs,'render p99',e.renderP99Ms??'n/a','>=16ms frames',e.renderOverBudgetFrames??'n/a','snap gap',e.snapshotGapMaxMs,'ack',e.ackMaxMs);
  }
 }
 const suspicious=front.filter(e=>e.level==='warn').sort((a,b)=>severity(b)-severity(a)).slice(0,12);
 for(const e of suspicious){
  const hs=related(h,e),rs=related(r,e,x=>x.roomId===e.roomId),ps=related(p,e,x=>x.roomId===e.roomId&&x.playerId===e.playerId);
  const host=peak(hs,x=>x.loopMaxMs),sim=peak(rs,x=>x.simulation?.maxMs),snap=peak(rs,x=>x.snapshot?.maxMs);
  const callback=peak(rs,x=>x.callback?.maxMs);
  const skipped=ps.reduce((n,x)=>n+(x.socket?.snapshotSkipped??0),0);
  const hints=[];
  if(sim>=25||snap>=25||callback>=33.34)hints.push('server simulation/snapshot work');
  if(host>=50&&sim<25&&snap<25&&callback<33.34)hints.push('server scheduling/host contention or GC');
  if(e.hidden||e.hiddenFrames>0||e.visibilityChanges>0)hints.push('tab visibility change');
  if(e.renderMaxMs>=40)hints.push('client render CPU work');
  if((e.renderP99Ms??0)>=16)hints.push('render P99 exceeds 16ms budget');
  else if(e.frameMaxMs>=80)hints.push('browser scheduling/compositor gap (not necessarily game render)');
  if(skipped||e.ackMaxMs>=150||e.snapshotGapMaxMs>=150||e.pingMaxMs>=150){
    hints.push(skipped?'network/queue candidate (server skipped snapshots)':'network or client message scheduling candidate');
  }
  console.log(e.ts,e.playerId,'frame',e.frameMaxMs,'at',e.frameMaxAtMs?new Date(e.frameMaxAtMs).toISOString():'unknown','render',e.renderMaxMs,'render p99',e.renderP99Ms??'n/a','>=16ms frames',e.renderOverBudgetFrames??'n/a','snap gap',e.snapshotGapMaxMs,'ack',e.ackMaxMs,
    '| walk stall/reverse/sample',e.walkStallFrames??'n/a',e.walkReverseFrames??'n/a',e.walkFrames??'n/a','position error',e.walkAuthorityErrorMax??'n/a','remote bridge',e.remoteWalkBridgeFrames??'n/a',
    '| host',host,'simulation',sim,'snapshot',snap,'callback',callback,'skipped',skipped,'|',hints.join('; ')||'inspect window');
 }
 for(const e of [...h,...r,...p,...g.events].filter(e=>e.level==='warn'||e.level==='error').sort((a,b)=>Date.parse(b.ts)-Date.parse(a.ts)).slice(0,12)){
  if(e.event==='host_perf')console.log(e.ts,e.event,'loop',e.loopMaxMs,'ms; GC',e.gcMaxMs,'ms; CPU',e.hostCpuPct,'%');
  else if(e.event==='room_perf')console.log(e.ts,e.event,e.roomId,'tickHz',e.tickHz,'dropped',e.droppedMs,'ms; scheduler',e.scheduler?.maxWakeGapMs,'ms');
  else if(e.event==='peer_perf')console.log(e.ts,e.event,e.playerId,'skipped',e.socket?.snapshotSkipped,'buffer peak',e.socket?.maxBufferedBytes,'input wait',e.input?.maxWaitMs,'ms');
  else if(e.event==='peer_disconnected')console.log(e.ts,e.event,e.playerId??'','code',e.code??'unknown');
  else console.log(e.ts,e.event,e.playerId??'');
 }
}
console.log('\nHints are correlation, not proof; missing client reports are not evidence of a healthy browser.');
