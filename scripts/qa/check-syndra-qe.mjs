import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const names=['fast-right','fast-down','fast-left','fast-up','mature','near-combo','lateral-miss','max-range-qe','out-of-e-range','e-first','direct-e'];
const rows=new Map();
for(const path of process.argv.slice(2))for(const row of JSON.parse(readFileSync(path,'utf8')))rows.set(row.mode+'/'+row.name,row);
let checked=0;
for(const mode of ['webgl','canvas'])for(const name of names){
 const r=rows.get(mode+'/'+name);
 assert.ok(r?.pass&&!r.errors?.length,'missing actual case '+mode+'/'+name);
 const hit=names.indexOf(name)<6||name==='max-range-qe';assert.equal(r.stun,hit);
 if(hit)assert.ok(r.shot);
 if(['direct-e','near-combo'].includes(name))assert.ok(r.knock);
 if(['out-of-e-range','e-first','direct-e'].includes(name))assert.equal(r.shot,false);
 checked++;
}
console.log(checked+'/'+checked+' actual QE cases verified');
