import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
const root=new URL('../../client/',import.meta.url);
const read=path=>readFileSync(new URL(path,root));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
test('lobby previews are compact and track every current authored hero atlas',()=>{
 const roster=JSON.parse(read('src/lobbyRoster.json'));
 const ids=[...readdirSync(new URL('src/heroV2Manifests/',root)).filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5)),'vi'].sort();
 assert.deepEqual(roster.ids,ids);
 const sheet=read('public/art/lobby-roster.webp');
 assert.ok(sheet.length<200*1024);
 assert.equal(roster.revision,hash(sheet).slice(0,16));
 for(const id of ids)assert.equal(roster.sourceHashes[id],hash(read('public/art/'+id+'-v2/atlas.png')),id+' preview stale: regenerate lobby roster');
});
