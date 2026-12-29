import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('analyzer separates legacy background gaps, ranks mixed foreground symptoms and prints close code',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'lol-analyzer-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const base={ts:new Date().toISOString(),runId:'test-run',level:'warn',roomId:'test-room'};
 const samples=[
  {...base,event:'client_perf',playerId:'legacy',frameMaxMs:40000,visibilityChanges:2,renderMaxMs:1},
  {...base,event:'client_perf',playerId:'new',frameMaxMs:60,renderMaxMs:4,snapshotGapMaxMs:300,ackMaxMs:20,backgroundResumes:1,backgroundResumeMaxMs:20000,visibilityChanges:2},
  {...base,event:'peer_disconnected',playerId:'new',code:4002},
 ];
 await writeFile(join(dir,'game-2026-test-000.ndjson'),samples.map(x=>JSON.stringify(x)).join('\n'));
 const script=fileURLToPath(new URL('../../scripts/analyze-perf.mjs',import.meta.url));
 const output=execFileSync(process.execPath,[script,'--dir',dir,'--minutes','60'],{encoding:'utf8'});
 assert.match(output,/foreground frame gap max 60 ms/);
 assert.match(output,/Legacy mixed visibility windows: 1 \| max 40000 ms/);
 assert.match(output,/Background resume windows: 1 \| max 20000 ms/);
 assert.match(output,/new frame 60 .*snap gap 300 .*network or client message scheduling candidate/);
 assert.match(output,/peer_disconnected new code 4002/);
});
