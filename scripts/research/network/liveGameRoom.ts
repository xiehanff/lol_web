// Run this isolated research harness via server/node_modules/.bin/tsx. It uses
// actual GameRoom.step/broadcastSnapshots, loopback WebSockets and the exact
// live socket compression settings. No production service or browser required.
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {writeFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {Session} from 'node:inspector';
import {performance,PerformanceObserver} from 'node:perf_hooks';
import {setTimeout as sleep} from 'node:timers/promises';
import {GameRoom} from '../../../server/src/gameRoom.js';
import {computeStats} from '../../../server/src/combat.js';
import {executeCast} from '../../../server/src/skills.js';
import {spawnMinionWave} from '../../../server/src/roomWorld.js';
import {DT,LANE_Y,WORLD_W} from '../../../server/src/constants.js';
import {broadcastSnapshots} from '../../../server/src/roomSnapshots.js';
import {installSnapshotResearchSink} from '../../../server/src/snapshotResearchHook.js';
import {registerSocketTransport,sendRawPacket,takeSocketMetrics} from '../../../server/src/socketDelivery.js';
import {lanCompression} from '../../../server/src/wsOptions.js';
import {SnapshotSender,TickDiffCache,registerCollectionView,registerCommonCollection} from './snapshotDelta.mjs';
import {DeltaJsonCache,serializeDeltaJson} from './deltaJson.mjs';
import type {ChampionId} from '../../../server/src/champions.js';
import type {WebSocket as Ws} from '../../../server/node_modules/ws/index.js';

const require=createRequire(new URL('../../../server/package.json',import.meta.url));
const {WebSocketServer}=require('ws');
const groups:ChampionId[][]=[
  ['lucian','lux','braum','vi','ashe','morgana','jinx','syndra','malphite','maokai'],
  ['vayne','annie','blitzcrank','xinzhao','garen','leesin','swain','ahri','missfortune','tryndamere'],
];
const count=Number(process.env.GAME_TICKS??360),warmup=Number(process.env.GAME_WARMUP??30);
const selected=(process.env.GAME_GROUPS??'1,2').split(',').map(n=>Number(n)-1);
const order=process.env.GAME_ORDER==='delta-first'?['delta','baseline']:['baseline','delta'];
const output=process.argv[2]??'logs/network-research/live-game-room.json';
const captureProfile=process.env.GAME_PROFILE==='1';
const overlayDiff=process.env.GAME_OVERLAY!=='0';
const commonDirect=process.env.GAME_COMMON!=='0';
const profilePost=(session:Session,method:string,params:Record<string,unknown>={})=>new Promise<any>((resolve,reject)=>session.post(method,params,(error,result)=>error?reject(error):resolve(result)));
assert.ok(count>warmup&&warmup>=0);
const stats=(values:number[])=>{
  if(!values.length)return {mean:0,p95:0,p99:0,max:0};
  const v=[...values].sort((a,b)=>a-b),q=(p:number)=>v[Math.min(v.length-1,Math.floor(v.length*p))];
  return {mean:+(v.reduce((a,b)=>a+b,0)/v.length).toFixed(3),p95:+q(.95).toFixed(3),p99:+q(.99).toFixed(3),max:+v.at(-1)!.toFixed(3)};
};
async function waitFor(check:()=>boolean,timeout=10000){
  const end=Date.now()+timeout;
  while(Date.now()<end){if(check())return;await sleep(10);}
  throw Error('wait timeout');
}
type ClientRow={tick:number;arrival:number;decodeMs:number;digest:string};
type ClientReport={rows:ClientRow[];errors:string[];last:unknown};
async function run(group:number,mode:string){
  const ids=groups[group];assert.ok(ids);
  // A new real room for every run. Preserve deterministic fixture parity.
  let seed=13;
  const previousRandom=Math.random;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const room=new GameRoom();
  const peers=new Map<number,Ws>(),senders=new Map<Ws,SnapshotSender>();
  const wss=new WebSocketServer({port:0,host:'127.0.0.1',perMessageDeflate:lanCompression});
  wss.on('connection',(ws:Ws,req:any)=>{
    const id=Number(new URL(req.url,'http://localhost').searchParams.get('id'));
    registerSocketTransport(ws,req.socket);peers.set(id,ws);
  });
  await new Promise<void>((resolve,reject)=>{wss.once('listening',resolve);wss.once('error',reject);});
  const port=wss.address().port;
  const child=fork(fileURLToPath(new URL('liveGameRoomClients.mjs',import.meta.url)),[String(port),mode],{execArgv:[],stdio:['ignore','inherit','inherit','ipc']});
  let ready=false,received:ClientReport[]|undefined,childError:Error|undefined;
  child.on('message',(msg:any)=>{if(msg.type==='ready')ready=true;else if(msg.type==='report')received=msg.clients;});
  child.on('error',e=>{childError=e;});
  child.on('exit',code=>{if(code&&code!==0)childError=Error('Client process exited '+code);});
  let dispose=()=>{};
  let profiler:Session|undefined;
  try{
    await waitFor(()=>{if(childError)throw childError;return ready&&peers.size===10;});
    const players=ids.map((championId,i)=>{
      const ws=peers.get(i)!;senders.set(ws,new SnapshotSender());
      const id=room.handleConnect(ws),team=i<5?'blue':'red';
      room.handleMessage(id,JSON.stringify({type:'join',username:championId,championId,team}));
      const p=room.players.get(id)!;
      p.level=18;p.ranks={Q:5,W:5,E:5,R:3};computeStats(p,room);
      p.x=WORLD_W/2+(team==='blue'?-1:1)*(100+(i%5)*32);p.y=LANE_Y+(i%5-2)*88;p.moveTarget=null;
      return p;
    });
    for(let wave=0;wave<3;wave++)spawnMinionWave(room);
    for(const [i,m] of [...room.minions.values()].entries()){
      m.x=WORLD_W/2+(m.team==='blue'?-1:1)*(260+i%8*32);m.y=LANE_Y+(i%8-3.5)*44;
    }
    let cache:TickDiffCache|undefined,wireCache:DeltaJsonCache|undefined;
    if(mode==='baseline')dispose=installSnapshotResearchSink(room,{send(ws,dto){return sendRawPacket(ws,JSON.stringify(dto),'snapshot');}});
    if(mode==='delta'&&process.env.GAME_PRODUCTION_DELTA!=='1'){
      dispose=installSnapshotResearchSink(room,{
        beginTick(){cache=new TickDiffCache();wireCache=new DeltaJsonCache();},
        ...(overlayDiff?{collectionView:registerCollectionView}:{}),
        ...(commonDirect?{commonCollections(collections){for(const rows of collections)registerCommonCollection(rows);}}:{}),
        send(ws,dto){
          const prepared=senders.get(ws)!.prepare(dto,cache);
          const sent=sendRawPacket(ws,serializeDeltaJson(prepared.packet,wireCache),'snapshot');
          if(sent)prepared.commit();return sent;
        },
      });
    }
    await waitFor(()=>[...peers.values()].every(ws=>ws.bufferedAmount===0));
    // Let initial lobby packets drain and exclude connection/setup from timings.
    await sleep(200);
    for(const ws of peers.values())takeSocketMetrics(ws);
    const frameMs:number[]=[],simulationMs:number[]=[],totalMs:number[]=[],wakeJitter:number[]=[],heaps:number[]=[],gcMs:number[]=[];
    const gcCounts:Record<string,number>={};
    const gc=new PerformanceObserver(list=>{
      for(const e of list.getEntries()){
        const kind=String((e as any).detail?.kind??'other');
        gcMs.push(e.duration);gcCounts[kind]=(gcCounts[kind]??0)+1;
      }
    });
    // CPU/heap/GC cover the measured server process window, not client
    // reconstruction, and CPU includes asynchronous zlib work on this process.
    let cpu=process.cpuUsage(),started=performance.now(),measureStart=started;
    const accepted:Record<string,number>={};
    let mapsBuilt=0,stableArrays=0,collectionHits=0,serializedRowHits=0,serializedCollectionHits=0,overlayCollections=0,overlayRowsCompared=0,directCommonRows=0;
    let initialHeap=process.memoryUsage().heapUsed;
    let measuredSockets:ReturnType<typeof takeSocketMetrics>[]=[];
    for(let tick=0;tick<count;tick++){
      const target=started+tick*1000/30,delay=target-performance.now();if(delay>0)await sleep(delay);
      if(tick===warmup){
        await waitFor(()=>[...peers.values()].every(ws=>ws.bufferedAmount===0));
        for(const ws of peers.values())takeSocketMetrics(ws);
        cpu=process.cpuUsage();measureStart=performance.now();
        initialHeap=process.memoryUsage().heapUsed;
        gc.observe({entryTypes:['gc']});
        if(captureProfile){profiler=new Session();profiler.connect();await profilePost(profiler,'Profiler.enable');await profilePost(profiler,'Profiler.setSamplingInterval',{interval:200});await profilePost(profiler,'Profiler.start');}
      }
      const begin=performance.now();
      for(const [i,p] of players.entries()){
        if(!p.alive)continue;
        p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;const enemy=players[(i+5)%10];
        if((tick+i*7)%60===0){
          const skill=(['Q','W','E','R'] as const)[Math.floor((tick+i*7)/60)%4];
          if(executeCast(room,p,skill,enemy.x,enemy.y,enemy.id))accepted[p.championId]=(accepted[p.championId]??0)+1;
        }
        if(tick%90===0)p.moveTarget={x:WORLD_W/2+(p.team==='blue'?-1:1)*(130+i%5*42),y:LANE_Y+Math.sin(tick/90+i)*240};
      }
      room.step(DT,false);
      const sendBegin=performance.now();
      broadcastSnapshots(room);room.effects=[];
      const end=performance.now();
      if(tick>=warmup){
        simulationMs.push(sendBegin-begin);frameMs.push(end-sendBegin);totalMs.push(end-begin);
        wakeJitter.push(Math.max(0,begin-target));heaps.push(process.memoryUsage().heapUsed);
        if(cache){mapsBuilt+=cache.mapsBuilt;stableArrays+=cache.stableArrays;collectionHits+=cache.collectionHits??0;overlayCollections+=cache.overlayCollections;overlayRowsCompared+=cache.overlayRowsCompared;directCommonRows+=cache.directCommonRows;}
        if(wireCache){serializedRowHits+=wireCache.rowHits;serializedCollectionHits+=wireCache.collectionHits;}
      }
    }
    await waitFor(()=>[...peers.values()].every(ws=>ws.bufferedAmount===0));
    const elapsed=performance.now()-measureStart,cpuUsage=process.cpuUsage(cpu);
    if(profiler){const {profile}=await profilePost(profiler,'Profiler.stop');writeFileSync(output+'.g'+(group+1)+'.'+mode+'.cpuprofile',JSON.stringify(profile));await profilePost(profiler,'Profiler.disable');profiler.disconnect();profiler=undefined;}
    await sleep(10);gc.disconnect();
    measuredSockets=[...peers.values()].map(takeSocketMetrics);
    // Ensure the client process reconstructed every tick, not only the end.
    child.send({type:'report'});
    await waitFor(()=>{if(childError)throw childError;return !!received;});
    let attempt=0;
    while(received!.some(c=>c.rows.length<count)&&attempt++<50){
      received=undefined;await sleep(20);child.send({type:'report'});
      await waitFor(()=>!!received);
    }
    const clientReports=received!;
    for(const client of clientReports){
      assert.deepEqual(client.errors,[]);assert.equal(client.rows.length,count);
      for(let i=0;i<count;i++)assert.equal(client.rows[i].tick,i+1);
    }
    const frames=count-warmup;
    const wire=measuredSockets.map(m=>m.wireBytes??0);
    const clientDecode=clientReports.flatMap(c=>c.rows.slice(warmup).map(r=>r.decodeMs));
    const clientGaps=clientReports.flatMap(c=>c.rows.slice(warmup+1).map((r,i)=>r.arrival-c.rows[warmup+i].arrival));
    const sent=measuredSockets.reduce((sum,m)=>sum+m.snapshotSent,0),skipped=measuredSockets.reduce((sum,m)=>sum+m.snapshotSkipped,0);
    assert.equal(sent,frames*10);assert.equal(skipped,0);
    const report={mode,group:group+1,heroes:ids,frames,warmup,observers:10,receivedPerPeer:count,
      snapshotBuildEncodeSendTenMs:stats(frameMs),simulationMs:stats(simulationMs),totalTickMs:stats(totalMs),
      schedulerLatenessMs:stats(wakeJitter),overBudgetTicks:totalMs.filter(n=>n>1000/30).length,
      cpuUserMs:+(cpuUsage.user/1000).toFixed(3),cpuSystemMs:+(cpuUsage.system/1000).toFixed(3),
      cpuPercent:+((cpuUsage.user+cpuUsage.system)/1000/elapsed*100).toFixed(2),measuredElapsedMs:+elapsed.toFixed(3),
      gcCount:gcMs.length,gcCounts,gcMs:stats(gcMs),gcTotalMs:+gcMs.reduce((s,v)=>s+v,0).toFixed(3),
      heapStartMiB:+(initialHeap/2**20).toFixed(2),heapSamplePeakMiB:+(Math.max(...heaps)/2**20).toFixed(2),heapSampleEndMiB:+(heaps.at(-1)!/2**20).toFixed(2),
      wireBytes:wire.reduce((s,v)=>s+v,0),wireMbps30Hz:+(wire.reduce((s,v)=>s+v,0)*30/frames*8/1e6).toFixed(3),
      wireBytesPerViewerFrame:stats(wire.map(n=>n/frames)),rawBytes:measuredSockets.reduce((s,m)=>s+m.jsonBytes,0),
      maxBufferedBytes:Math.max(...measuredSockets.map(m=>m.maxBufferedBytes)),sent,skipped,accepted,
      deltaCache:{mapsBuilt,stableArrays,collectionHits,overlayCollections,overlayRowsCompared,directCommonRows,directCommonRowsPerTick:+(directCommonRows/frames).toFixed(3),overlayCollectionsPerTick:+(overlayCollections/frames).toFixed(3),overlayRowsComparedPerTick:+(overlayRowsCompared/frames).toFixed(3),serializedRowHits,serializedCollectionHits,serializedRowHitsPerTick:+(serializedRowHits/frames).toFixed(3),serializedCollectionHitsPerTick:+(serializedCollectionHits/frames).toFixed(3),collectionHitsPerTick:+(collectionHits/frames).toFixed(3),mapsPerTick:+(mapsBuilt/frames).toFixed(3),stableArraysPerTick:+(stableArrays/frames).toFixed(3)},
      clientDecodeMs:stats(clientDecode),clientGapMs:stats(clientGaps),clientGapOver150:clientGaps.filter(n=>n>=150).length};
    return {report,clients:clientReports};
  }finally{
    profiler?.disconnect();Math.random=previousRandom;dispose();child.send?.({type:'stop'});
    for(const ws of peers.values())ws.terminate();
    await new Promise<void>(resolve=>wss.close(resolve));
    if(child.connected){await Promise.race([new Promise<void>(resolve=>child.once('exit',()=>resolve())),sleep(1000)]);if(child.connected)child.kill();}
  }
}
const reports=[];
mkdirSync(dirname(output),{recursive:true});
for(const group of selected){
  const results=[];for(const mode of order){
    const result=await run(group,mode);results.push(result);
    console.log(JSON.stringify(result.report));
  }
  const baseline=results.find(r=>r.report.mode==='baseline')!,delta=results.find(r=>r.report.mode==='delta')!;
  // Canonical SHA-256 hashes are computed independently in the child process.
  // Every observer, every tick must exactly match the original full JSON.
  for(let peer=0;peer<10;peer++)for(let i=0;i<count;i++){
    assert.equal(delta.clients[peer].rows[i].digest,baseline.clients[peer].rows[i].digest,
      'DTO/delta differs from original full snapshot: group '+(group+1)+' peer '+peer+' tick '+(i+1));
  }
  assert.deepEqual(delta.report.accepted,baseline.report.accepted);
  reports.push({group:group+1,verifiedSnapshots:count*10,results:results.map(r=>r.report)});
  writeFileSync(output,JSON.stringify(reports,null,2));
}
