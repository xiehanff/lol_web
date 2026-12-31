import type {SnapshotProjectile,SnapshotZone,VfxEvent} from '../protocol';
import {instantQVisualLine} from '../instantQVisualLine';
import {luxRVisualLine} from '../luxRVisualLine';
import data from './pixelEffectAtlas.json';
export type PixelEffectId=keyof typeof data.effects;
export type PixelCue={effect:PixelEffectId;x:number;y:number;angle:number;size:number;alpha:number;ground?:boolean};
type Rule=[PixelEffectId,number,number?];
// Scale is a fraction of the confirmed radius, clamped to a modest accent.
// Each rule is deliberately bound to a semantic event, not champion color.
const areas:Record<string,Rule>={
  ahri_p:['heal',2],ahri_r:['light_hit',1.8],
  akali_p_hit:['quick_cut',2],akali_e:['smoke_bomb',1.5],
  annie_q:['ember_burst',2],annie_r:['explosion',1.3],
  ashe_r:['ice_shatter',1.4],
  blitzcrank_e:['gear_burst',2],blitzcrank_r:['lightning_strike',1.4],
  blitzcrank_p:['block_spark',2],blitzcrank_w:['lightning_strike',1.5],
  braum_p:['ice_shatter',1.7],braum_w:['block_spark',1.5],
  garen_q:['heavy_hit',1.8],garen_w:['block_spark',2],garen_r:['lightning_strike',2.3],
  jinx_e:['explosion',1.1],jinx_r:['explosion',1.4],jinx_q:['ember_burst',1.8],
  jinx_p:['light_hit',1.8],
  ezreal_q_hit:['light_hit',1.15,.85],ezreal_w_mark:['block_spark',1.3,.8],ezreal_w_burst:['light_hit',2.1],ezreal_e_blink:['smoke_bomb',1.4,.55],ezreal_e_hit:['light_hit',1.5],ezreal_r_hit:['light_hit',1.6],
  janna_q_hit:['cold_mist',1.45,.7],janna_e:['block_spark',1.6,.65],janna_r_start:['cold_mist',.8,.45],
  leesin_q:['heavy_hit',1.7],leesin_w:['block_spark',1.6],leesin_e:['combo_burst',.95],
  leona_w:['ember_burst',1.25],leona_r:['flame_pillar',1.15],leona_p:['light_hit',1.5],leona_q:['heavy_hit',2],
  lucian_w:['light_hit',1.6],lux_p:['light_hit',1.7],lux_e:['ember_burst',1.3],lux_w:['block_spark',1.8],
  maokai_q:['leaf_gust',1.6],maokai_w:['root_snare',1.5],maokai_e:['thorn_burst',1.4],
  masteryi_e:['light_hit',1.5],masteryi_p:['quick_cut',1.7],
  morgana_p:['heal',1.5],morgana_q:['shadow_hands',1.5],morgana_e:['block_spark',1.8],morgana_r:['shadow_hands',1.05],
  pantheon_w:['heavy_hit',2],pantheon_r:['explosion',1.3],
  swain_p:['blood_burst',1.8],swain_w:['nightmare_eye',1.45],swain_e:['blood_burst',1.5],swain_r:['shadow_hands',1.15],
  syndra_q:['dark_spikes',1.2],syndra_w:['dark_spikes',1.1],
  tryndamere_q:['heal',2],tryndamere_w:['smoke_bomb',1.1],tryndamere_e:['quick_cut',1.7],tryndamere_r:['flame_pillar',2],
  veigar_w:['meteor',1.35],
  xinzhao_r:['heavy_hit',1.25],
  vayne_tumble:['smoke_bomb',1.7],vayne_w_proc:['light_hit',2.1],vayne_wall_slam:['heavy_hit',2],vayne_r:['smoke_bomb',1.6],
  malphite_q_hit:['heavy_hit',1.55],malphite_shield_break:['shield_break',2],
  vi_q_blocked:['block_spark',2],vi_q_hit:['gear_burst',2],vi_w_proc:['gear_burst',1.8],vi_r_slam:['earth_slam',1.8],vi_shield:['block_spark',2],
};
const cones:Record<string,Rule>={
  annie_w:['ember_burst',.5],
  syndra_e:['shadow_hands',.5],pantheon_e:['block_spark',.38],
  xinzhao_w:['quick_cut',.55],malphite_w_cone:['shield_break',.5],vi_e_cone:['gear_burst',.5],
};
const zones:Record<string,Rule>={
  braum_r_fissure:['cold_mist',.85,.38],akali_smoke:['smoke_bomb',.85,.42],
  missfortune_e:['ember_burst',1],morgana_w:['shadow_hands',.9],
  jinx_e_trap:['gear_burst',1.2],leona_w:['ember_burst',1],
};
const cue=(r:Rule,x:number,y:number,radius:number,angle=0):PixelCue=>({
  effect:r[0],x,y,angle:Number.isFinite(angle)?angle:0,size:Math.max(24,Math.min(120,radius*r[1])),alpha:r[2]??.85,
});
export function eventPixelCues(e:VfxEvent):PixelCue[]{
  if(e.telegraph||!Number.isFinite(e.x+e.y))return [];
  if(e.kind==='vayne_tumble')return [cue(['smoke_bomb',1.35,.65],e.x,e.y,32)];
  if(!e.radius||!Number.isFinite(e.radius)||e.radius<=0)return [];
  if(e.kind==='malphite_r_impact'){
    // Visible body-level burst plus dust and short radial ground fractures.
    // The actual landing center and knock-up collision remain on the ground.
    const r=e.radius;
    return [cue(['heavy_hit',.62,.9],e.x,e.y-36,r),
      {...cue(['smoke_bomb',1.25,.42],e.x,e.y+4,r),ground:true},
      ...Array.from({length:4},(_,i)=>({...cue(['ground_crack',.66,.78],e.x,e.y,r,i*Math.PI/2+Math.PI/4),ground:true}))];
  }
  if(e.kind==='malphite_e'){
    // E is radial: use four short authored fracture directions, never a
    // long south-facing sprite that makes a ground AoE look directional.
    return Array.from({length:4},(_,i)=>({...cue(['ground_crack',.72,.9],e.x,e.y,e.radius!,i*Math.PI/2),ground:true}));
  }
  const key=e.visual??e.kind;
  // Cutthroat is an instant blink, not a missile/beam. Two anchored body-level
  // puffs describe departure and arrival; never reveal a rectangular hitbox.
  if(key==='talon_e'&&e.kind==='hero_line'&&Number.isFinite(e.x2!+e.y2!))
    return [cue(['smoke_bomb',1.8,.65],e.x,e.y-35,e.radius),cue(['smoke_bomb',1.8,.68],e.x2!,e.y2!-35,e.radius),cue(['quick_cut',1.4,.8],e.x2!,e.y2!-35,e.radius,Math.atan2(e.y2!-e.y,e.x2!-e.x))];
  if(key==='talon_q_ready'&&e.kind==='hero_area')return [cue(['light_hit',1.25,.9],e.x,e.y-40,e.radius,e.angle??0)];
  if(key==='talon_q'&&e.kind==='hero_area'){
    // The empowered strike uses an authored 8-way slash plus contact flash.
    // The blade/attacker location is presentation metadata, not a hit area.
    const angle=e.angle??0;
    return [cue(['quick_cut',3.25,1],e.x-Math.cos(angle)*12,e.y-40-Math.sin(angle)*12,e.radius,angle),
      cue(['heavy_hit',2.1,.9],e.x,e.y-40,e.radius,angle)];
  }
  if(key==='talon_blood'&&e.kind==='hero_area')return [cue(['blood_burst',2.15,.95],e.x,e.y-38,e.radius,e.angle??0)];
  if(key==='talon_r'&&e.kind==='hero_area')return [cue(['smoke_bomb',1.8,.7],e.x,e.y-38,Math.min(38,e.radius))];
  if(e.kind==='hero_line'){
    // Never invent a foot-origin line. These helpers are the exact painted axis.
    // Small terminal glint, not a second beam or a new hitbox.
    const l=instantQVisualLine(e)??(key==='lux_r'?luxRVisualLine(e):undefined);
    if(l&&key!=='swain_q'&&key!=='swain_r_q')return [cue(['light_hit',.65,.65],l.end.x,l.end.y,e.radius,l.angle)];
    if(key==='masteryi_q'||key==='leesin_r')return Number.isFinite(e.x2!+e.y2!)?[cue(['quick_cut',1.3],e.x2!,e.y2!,e.radius,e.angle??0)]:[];
    return [];
  }
  const c=cones[key];
  if(c&&(e.kind==='hero_cone'||e.kind==='vi_e_cone'||e.kind==='malphite_w_cone')){
    const a=Number.isFinite(e.angle)?e.angle!:0;
    // A local burst inside a confirmed cone; the original cone owns its outline.
    return [cue(c,e.x+Math.cos(a)*e.radius*.38,e.y-(['annie_w','xinzhao_w'].includes(key)?40:0)+Math.sin(a)*e.radius*.38,e.radius,a)];
  }
  const r=areas[key];if(!r)return [];
  const c0=cue(r,e.x,e.y,e.radius,e.angle??0);
  if(replacesLegacyBurst(e))c0.size=Math.max(32,Math.min(220,e.radius*r[1]));
  return [c0];
}
export function zonePixelCue(z:SnapshotZone):PixelCue|undefined{
  const r=zones[z.visual];return r&&Number.isFinite(z.x+z.y+z.radius+z.remaining+z.duration)&&z.radius>0&&z.remaining>=z.duration-.2?{...cue(r,z.x,z.y,z.radius),ground:true}:undefined;
}
// Native moving bodies only on visually compatible effects. Unique hero weapons,
// returning orbs, dual-gun rain, chains and marked projectiles keep their art.
const flight:Record<string,PixelEffectId>={
  ezreal_q:'air_bullet',annie_q:'fireball',ahri_q_out:'orb',ahri_w:'orb',ahri_r:'orb',
  morgana_q:'shadow_bolt',veigar_q:'plasma_shot',malphite_q:'rock_throw',
};
export function projectilePixelCue(p:SnapshotProjectile):PixelCue|undefined{
  const effect=flight[p.visual??''];
  if(!effect||!(p.radius>0)||!Number.isFinite(p.x+p.y+p.vx+p.vy)||Math.hypot(p.vx,p.vy)<1)return;
  return{effect,x:p.x,y:p.y,angle:Math.atan2(p.vy,p.vx),size:p.visual==='malphite_q'?Math.min(108,p.radius*6):Math.max(15,Math.min(84,p.radius*3.5)),alpha:1};
}
const PROJECTED_DIRECTIONS=Array.from({length:8},(_,i)=>{
  const a=Math.PI/2-i*Math.PI/4;
  return Math.atan2(Math.sin(a)*Math.sin(40*Math.PI/180),Math.cos(a));
});
export function pixelDirection(angle:number,rows:number):{row:number;rotation:number}{
  if(rows!==8||!Number.isFinite(angle))return{row:0,rotation:0};
  // Source baker projects 3D azimuth through a 40-degree camera pitch.
  // Correct the residual in screen space, not in unprojected azimuth.
  let row=0,rotation=Infinity;
  for(let i=0;i<8;i++){
    const projected=PROJECTED_DIRECTIONS[i];
    const delta=Math.atan2(Math.sin(angle-projected),Math.cos(angle-projected));
    if(Math.abs(delta)<Math.abs(rotation)){row=i;rotation=delta;}
  }
  return{row,rotation};
}

// Only transient impact paint is replaced; cast telegraphs, weapon trajectories,
// shields, status/nameplates, persistent zones and distinctive ult auras stay.
const replaceArea=new Set([
  'malphite_e','malphite_r_impact','malphite_q_hit','malphite_shield_break','vi_q_hit','vi_q_blocked','vi_w_proc','vi_r_slam',
  'annie_q','annie_r','ashe_r','blitzcrank_e','blitzcrank_r','jinx_e','jinx_r','leesin_e',
  'talon_e','talon_q_ready','talon_q','talon_blood','talon_r','ezreal_w_burst','ezreal_q_hit','ezreal_e_hit','ezreal_r_hit','akali_p_hit','lux_p','lux_e','maokai_e','morgana_q','swain_w','swain_e','syndra_q','syndra_w',
]);
export function replacesLegacyBurst(e:VfxEvent):boolean{
  return !e.telegraph&&(e.duration??0)<1&&replaceArea.has(e.visual??e.kind);
}
