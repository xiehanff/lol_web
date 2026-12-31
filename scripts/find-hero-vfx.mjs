// Query existing packed effects and the pinned 8way catalog. No downloads.
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const atlas=JSON.parse(readFileSync(join(root,'client/src/fx/pixelEffectAtlas.json'),'utf8'));
const path=join(root,'logs/art-toolchain/8way-pixel-effects/docs/effects.json');
const upstream=existsSync(path)?JSON.parse(readFileSync(path,'utf8')).effects:[];
const byId=new Map(upstream.map(e=>[e.id,e]));
for(const [id,e] of Object.entries(atlas.effects))if(!byId.has(id))byId.set(id,{id,...e});
const query=process.argv.slice(2).join(' ').trim().toLowerCase();
const aliases={'风':'wind gale gust tornado','龙卷':'tornado cyclone wind vortex','火':'fire flame ember','冰':'ice frost','盾':'shield block','治疗':'heal holy','闪电':'lightning thunder','爆炸':'explosion burst','刀':'slash cut blade','毒':'poison venom','暗':'shadow dark'};
const terms=new Set(query.split(/\s+/).filter(Boolean));
for(const [zh,en] of Object.entries(aliases))if(query.includes(zh))for(const t of en.split(' '))terms.add(t);
const list=[...byId.values()].map(e=>{
 const hay=[e.id,e.title,e.category,e.description,e.place].filter(Boolean).join(' ').toLowerCase();
 const score=[...terms].reduce((n,q)=>n+(hay.includes(q)?1:0),0);
 return {id:e.id,description:e.description??e.title??'',category:e.category,placement:e.place,
   cell:e.cell,frames:e.frames,fps:e.fps,loop:e.loop,split:e.split,license:e.license,
   integrated:Object.hasOwn(atlas.effects,e.id),score};
}).filter(e=>!terms.size||e.score>0).sort((a,b)=>b.score-a.score||Number(b.integrated)-Number(a.integrated)||a.id.localeCompare(b.id));
console.log(JSON.stringify({catalog:upstream.length,integrated:Object.keys(atlas.effects).length,query,results:list.slice(0,terms.size?30:256)},null,2));
