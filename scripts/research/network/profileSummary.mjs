import {readFileSync,writeFileSync} from 'node:fs';
import {basename} from 'node:path';
const [output,...files]=process.argv.slice(2);
if(!output||!files.length)throw Error('usage: node profileSummary.mjs <summary.json> <profile.cpuprofile> ...');
function summarize(file){
 const p=JSON.parse(readFileSync(file,'utf8')),nodes=new Map(p.nodes.map(n=>[n.id,n])),parent=new Map();
 for(const n of p.nodes)for(const child of n.children??[])parent.set(child,n.id);
 const label=n=>{
  const f=n.callFrame,raw=f.url??'';
  const url=raw.includes('/lol_web-network-research/')?raw.split('/lol_web-network-research/').at(-1):raw.startsWith('node:')?raw:basename(raw);
  return (f.functionName||'(anonymous)')+(url?' @ '+url+':'+(f.lineNumber+1):'');
 };
 const self=new Map(),inclusive=new Map(),areas=new Map();
 let idle=0,total=0,active=0;
 for(let i=0;i<p.samples.length;i++){
  const id=p.samples[i],weight=p.timeDeltas[i]??0,n=nodes.get(id);
  if(!n)continue;total+=weight;
  if(n.callFrame.functionName==='(idle)'){idle+=weight;continue;}
  active+=weight;
  const key=label(n);self.set(key,(self.get(key)??0)+weight);
  const stack=new Set();let current=id;
  while(current!==undefined){
   const entry=nodes.get(current);if(!entry)break;stack.add(label(entry));current=parent.get(current);
  }
  for(const k of stack)inclusive.set(k,(inclusive.get(k)??0)+weight);
  const match=pattern=>[...stack].some(k=>pattern.test(k));
  const bucket=match(/broadcastSnapshots @/)?'broadcast':match(/GameRoom\.step|step @ server\/src\/gameRoom/)?'simulation':key.includes('(garbage collector)')?'gc':'other';
  areas.set(bucket,(areas.get(bucket)??0)+weight);
 }
 const rank=(v,limit=30)=>[...v.entries()].sort((a,b)=>b[1]-a[1]).slice(0,limit)
  .map(([fn,us])=>({fn,ms:+(us/1000).toFixed(3),fraction:+(us/active*100).toFixed(2)}));
 return {file:basename(file),sampledMs:+(total/1000).toFixed(3),activeMs:+(active/1000).toFixed(3),idleMs:+(idle/1000).toFixed(3),
  areas:rank(areas),self:rank(self),inclusive:rank(inclusive),
  caveat:'V8 sampled main JS thread only; idle excluded, async zlib thread CPU is not captured. Profiling perturbs timing.'};
}
const reports=files.map(summarize);writeFileSync(output,JSON.stringify(reports,null,2));
for(const r of reports){console.log(r.file,r.areas);console.log(r.self.slice(0,15));}
