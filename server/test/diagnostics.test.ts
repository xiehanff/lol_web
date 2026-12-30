import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,readdir,rm,writeFile,utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {DiagnosticLog} from '../src/diagnosticLog.js';
import {pruneGameLogs} from '../src/logRetention.js';
import {ServerDiagnostics} from '../src/serverDiagnostics.js';
import {LobbyCoordinator} from '../src/lobbyCoordinator.js';
import {GameRoom} from '../src/gameRoom.js';
import {parseClientPerf} from '../src/clientPerfProtocol.js';
import {TickMetrics} from '../src/fixedTickLoop.js';

test('async log retains JSON lines, rotates, bounds its backlog and keeps unrelated files',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'lol-diag-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 await writeFile(join(dir,'keep.txt'),'unrelated');
 const logger=new DiagnosticLog(dir,300,600);
 logger.log('first',{value:12});await logger.flush();
 logger.log('second',{detail:'x'.repeat(100)});await logger.flush();
 for(let i=0;i<25;i++)logger.log('burst',{i,detail:'x'.repeat(100)});
 await logger.close();
 const files=(await readdir(dir)).filter(f=>f.endsWith('.ndjson'));
 assert.ok(files.length>=2);
 const entries=(await Promise.all(files.map(f=>readFile(join(dir,f),'utf8')))).flatMap(s=>s.trim().split('\n').map(line=>JSON.parse(line)));
 assert.ok(entries.some(e=>e.event==='first'&&e.value===12));
 assert.ok(entries.some(e=>e.event==='second'));
 assert.ok(entries.some(e=>e.event==='log_dropped'&&e.overflow>0));
 assert.ok(entries.every(e=>e.runId===logger.runId&&Number.isFinite(Date.parse(e.ts))));
 assert.equal(await readFile(join(dir,'keep.txt'),'utf8'),'unrelated');
});
test('diagnostic log fails open if directory unavailable',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'lol-diag-error-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const path=join(dir,'file');await writeFile(path,'not a directory');
 const logger=new DiagnosticLog(path);
 logger.log('test');await logger.flush();await logger.close();
 assert.equal(await readFile(path,'utf8'),'not a directory');
});
test('overlapping log flushes drain events queued during append',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'lol-diag-flush-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const logger=new DiagnosticLog(dir);
 logger.log('first');const first=logger.flush();
 logger.log('second');const second=logger.flush();
 await Promise.all([first,second]);
 const files=(await readdir(dir)).filter(f=>f.endsWith('.ndjson'));
 const entries=JSON.parse('['+(await readFile(join(dir,files[0]),'utf8')).trim().split('\n').join(',')+']');
 assert.deepEqual(entries.map((e:{event:string})=>e.event),['first','second']);
 await logger.close();
});
test('failed rotation preserves prior segments and loss counters until recovery',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'lol-diag-rotation-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const logger=new DiagnosticLog(dir,150,500);
 for(let i=0;i<24;i++){logger.log('segment',{i,detail:'x'.repeat(80)});await logger.flush();}
 const files=(await readdir(dir)).filter(f=>f.endsWith('.ndjson')).sort();
 assert.equal(files.length,24);
 const blocked=join(dir,files[0].replace(/-000\.ndjson$/,'-024.ndjson'));
 await mkdir(blocked); // append fails deterministically, even when tests run as root
 logger.log('write-failed');logger.log('overflow',{data:'x'.repeat(600)});
 const cyclic:Record<string,unknown>={};cyclic.self=cyclic;logger.log('cyclic',cyclic);
 await logger.flush();
 assert.ok((await readdir(dir)).includes(files[0]),'failed write cannot retire old segment');
 await rm(blocked,{recursive:true});
 // The scheduled retry must publish pending loss counts even without new events.
 for(let i=0;i<30&&(await readdir(dir)).includes(files[0]);i++)await sleep(50);
 await logger.close();
 assert.ok(!(await readdir(dir)).includes(files[0]));
 const recovered=(await readFile(blocked,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
 assert.deepEqual(recovered.map(e=>[e.event,e.overflow,e.failed]),[['log_dropped',1,2]]);
});
test('rolling health statistics and window statistics are independent',()=>{
 const metrics=new TickMetrics();for(let i=0;i<150;i++)metrics.record(2);metrics.record(100);
 assert.equal(metrics.takeWindow().maxMs,100);
 for(let i=0;i<150;i++)metrics.record(3);
 assert.equal(metrics.takeWindow().maxMs,3);
 assert.equal(metrics.summary().maxMs,100);
});
test('host sampler identifies a real isolated event-loop stall',async()=>{
 const entries:{event:string;fields:any;level?:string}[]=[];
 const lobby=new LobbyCoordinator(),diagnostics=new ServerDiagnostics(lobby,(event,fields,level)=>entries.push({event,fields,level}),5000);
 diagnostics.start();
 try{
   await sleep(40);
   const until=performance.now()+140;
   while(performance.now()<until){} // test process only, not the running game
   await sleep(40);diagnostics.sample();
   const host=entries.find(e=>e.event==='host_perf')!;
   assert.ok(host.fields.loopMaxMs>=100,JSON.stringify(host));
   assert.equal(host.level,'warn');assert.ok(host.fields.cpuCorePct>0);
 }finally{diagnostics.stop();lobby.stop();}
});
test('multi-player peer_perf logs from the same sample share a sampleId',()=>{
 const entries:{event:string;fields:any;level?:string}[]=[];
 const lobby=new LobbyCoordinator(),diagnostics=new ServerDiagnostics(lobby,(event,fields,level)=>entries.push({event,fields,level}),5000);
 try{
  const wsA={readyState:1,send(){}} as any,wsB={readyState:1,send(){}} as any;
  const game=new GameRoom(undefined,undefined,'room_1');
  const pA=game.handleConnect(wsA),pB=game.handleConnect(wsB);
  game.handleMessage(pA,JSON.stringify({type:'join',username:'a',championId:'vayne',team:'blue'}));
  game.handleMessage(pB,JSON.stringify({type:'join',username:'b',championId:'lux',team:'red'}));
  lobby.rooms.set('room_1',{id:'room_1',name:'r',hostId:'a',members:new Map(),game,revision:1,lastStatus:'playing'});
  diagnostics.sample();
  const peers=entries.filter(e=>e.event==='peer_perf');
  assert.equal(peers.length,2);
  assert.equal(typeof peers[0].fields.sampleId,'number');
  assert.equal(peers[0].fields.sampleId,peers[1].fields.sampleId);
 }finally{diagnostics.stop();lobby.stop();}
});
test('client diagnostic packet is sanitized and bounded; extra content never forwarded',()=>{
 const input={type:'client_perf',windowMs:6000,frames:300,frameP95Ms:17,frameMaxMs:180,frameMaxAtMs:Date.now(),renderP95Ms:4,renderMaxMs:8,longFrames:1,
  snapshotCount:180,snapshotGapMaxMs:180,snapshotWorkMaxMs:3,pingMaxMs:5,ackMaxMs:50,ackCount:10,lastTick:300,hidden:false,focused:true,
  hiddenFrames:0,focusChanges:2,visibilityChanges:0,clientTimeMs:Date.now(),secret:'do not log'};
 const parsed=parseClientPerf(input)!;assert.equal(parsed.frameMaxMs,180);assert.equal('secret' in parsed,false);
 for(const patch of [{frameMaxMs:Infinity},{frames:-1},{hidden:'false'},{longFrames:301},{windowMs:1},{focusChanges:1e9}])
   assert.equal(parseClientPerf({...input,...patch}),null);
});

test('directory-wide log retention keeps live current files and unrelated files',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'lol-retention-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const prefix='game-2026-12-29T01-00-00.000Z-',now=Date.now();
 const names=[prefix+'10-aabbccdd-000.ndjson',prefix+'10-aabbccdd-001.ndjson',prefix+'20-aabbccdd-000.ndjson',prefix+'30-aabbccdd-000.ndjson'];
 for(let i=0;i<names.length;i++){
  const path=join(dir,names[i]);await writeFile(path,'x'.repeat(10));await utimes(path,new Date(now-10000+i*1000),new Date(now-10000+i*1000));
 }
 const aged=prefix+'40-aabbccdd-000.ndjson';await writeFile(join(dir,aged),'old');await utimes(join(dir,aged),new Date(now-8*86400000),new Date(now-8*86400000));
 await writeFile(join(dir,'unrelated.ndjson'),'keep');
 await pruneGameLogs(dir,20,2,now,pid=>pid===10);
 assert.deepEqual((await readdir(dir)).sort(),[names[1],names[3],'unrelated.ndjson'].sort());
});
test('visibility telemetry is optional for old clients but new fields are validated',()=>{
 const input={type:'client_perf',windowMs:6000,frames:300,frameP95Ms:17,frameMaxMs:20,frameMaxAtMs:Date.now(),renderP95Ms:4,renderMaxMs:8,longFrames:0,
  snapshotCount:180,snapshotGapMaxMs:40,snapshotWorkMaxMs:3,pingMaxMs:5,ackMaxMs:50,ackCount:10,lastTick:300,hidden:false,focused:true,
  hiddenFrames:0,focusChanges:2,visibilityChanges:2,clientTimeMs:Date.now()};
 assert.equal(parseClientPerf(input)?.backgroundResumes,undefined);
 const walk={walkFrames:120,walkStallFrames:8,walkReverseFrames:1,walkAuthorityErrorMax:80,remoteWalkBridgeFrames:15};
 assert.equal(parseClientPerf({...input,...walk})?.walkAuthorityErrorMax,80);
 assert.equal(parseClientPerf({...input,...walk,walkStallFrames:120}),null);
 assert.equal(parseClientPerf({...input,...walk,remoteWalkBridgeFrames:301}),null);
 assert.equal(parseClientPerf({...input,...walk,walkAuthorityErrorMax:Infinity}),null);
 assert.equal(parseClientPerf({...input,walkFrames:1}),null);
 assert.equal(parseClientPerf({...input,renderP99Ms:7,renderOverBudgetFrames:0})?.renderP99Ms,7);
 assert.equal(parseClientPerf({...input,renderP99Ms:3,renderOverBudgetFrames:0}),null);
 assert.equal(parseClientPerf({...input,renderP99Ms:7,renderOverBudgetFrames:301}),null);
 assert.equal(parseClientPerf({...input,renderP99Ms:7}),null);
 assert.equal(parseClientPerf({...input,backgroundResumes:1,backgroundResumeMaxMs:40000})?.backgroundResumeMaxMs,40000);
 assert.equal(parseClientPerf({...input,backgroundResumes:301,backgroundResumeMaxMs:40000}),null);
 assert.equal(parseClientPerf({...input,backgroundResumes:1}),null);
});
