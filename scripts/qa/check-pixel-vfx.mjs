// Combine full representative reports and later targeted polish reruns.
// Later arguments override only the exact hero/skill/backend/direction case.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const expected={
 vayne:['q','smoke_bomb'],malphite:['e','ground_crack'],vi:['q','gear_burst'],
 blitzcrank:['r','lightning_strike'],lux:['e','ember_burst'],ashe:['r','ice_shatter'],
 annie:['q','fireball'],xinzhao:['w','quick_cut'],garen:['w','block_spark'],
 leesin:['e','combo_burst'],swain:['w','nightmare_eye'],ahri:['q','orb'],
 lucian:['w','light_hit'],missfortune:['e','ember_burst'],jinx:['e','gear_burst'],
 tryndamere:['q','heal'],pantheon:['q','light_hit'],syndra:['q','dark_spikes'],
 veigar:['q','plasma_shot'],akali:['w','smoke_bomb'],masteryi:['q','quick_cut'],
 maokai:['q','leaf_gust'],leona:['w','ember_burst'],morgana:['q','shadow_bolt'],
 braum:['r','cold_mist'],
};
const key=(mode,hero,skill,angle)=>[mode,hero,skill,Number(angle??0).toFixed(6)].join('/');
const rows=new Map();
for(const path of process.argv.slice(2))for(const row of JSON.parse(readFileSync(path,'utf8')))rows.set(key(row.mode,row.hero,row.skill,row.angle),row);
let checked=0;
for(const mode of ['webgl','canvas'])for(const [hero,[skill,effect]] of Object.entries(expected)){
 const angles=['annie','ahri','morgana','veigar'].includes(hero)?Array.from({length:8},(_,i)=>i*Math.PI/4):[0];
 for(const angle of angles){
  const k=key(mode,hero,skill,angle),r=rows.get(k);
  assert.ok(r?.pass&&r.effect===effect&&r.draws>0&&r.frames>0&&!r.errors?.length,'missing or invalid actual case '+k);
  checked++;
 }
}
console.log(checked+'/'+checked+' required real native pixel-vfx representative/direction cases verified');
