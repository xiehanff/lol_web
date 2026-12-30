import {drawSyndraV2Zone} from '../src/syndraV2Effects.ts';
import {drawVeigarV2Meteor} from '../src/veigarV2Art.ts';
import {drawLeonaV2Zone} from '../src/leonaV2Effects.ts';
import {drawPantheonV2Zone} from '../src/pantheonV2Effects.ts';
import {drawSwainV2Zone} from '../src/swainV2Effects.ts';
import {drawAsheVision} from '../src/asheV2Art.ts';
import type {GameRenderer} from '../src/renderer';
import type {SnapshotZone} from '../src/protocol';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {drawSkillBurst} from '../src/skillBurstArt.ts';import {drawViV2Burst} from '../src/viV2Effects.ts';import {drawLuxV2Burst} from '../src/luxV2Effects.ts';import {drawXinV2Burst} from '../src/xinV2Effects.ts';import {drawPantheonV2Burst} from '../src/pantheonV2Effects.ts';import {softDisc,softCorridor} from '../src/skillVisualField.ts';import type {ActiveVfx} from '../src/renderer';
function record(){const strokes:unknown[][]=[],stops:unknown[][]=[],dashes:unknown[][]=[];let path:unknown[]=[];const ctx=new Proxy({globalAlpha:1} as CanvasRenderingContext2D,{get(t,k){if(k==='globalAlpha')return t.globalAlpha;if(k==='createRadialGradient'||k==='createLinearGradient')return()=>({addColorStop:(...a:unknown[])=>stops.push(a)});if(k==='beginPath')return()=>{path=[];};if(k==='setLineDash')return(a:unknown[])=>{if(a.length)dashes.push(a);};if(k==='stroke')return()=>strokes.push([...path]);if(k==='strokeRect')return(...a:unknown[])=>strokes.push([['rect',...a]]);return(...a:unknown[])=>{if(['moveTo','lineTo','arc','rect','closePath'].includes(String(k)))path.push([k,...a]);};}});return {ctx,strokes,stops,dashes};}
const v:ActiveVfx={kind:'hero_line',visual:'lux_r',x:10,y:20,x2:610,y2:20,radius:36.45,color:'#ffaa00',life:.2,maxLife:.4};
const exactEdge=(strokes:unknown[][],r:number)=>strokes.some(path=>path.some(a=>Array.isArray(a)&&((a[0]==='arc'&&a[3]===r)||(a[0]==='rect'&&a[2]===-r&&a[4]===r*2))));
test('Lux and Xin use soft warning and release visuals without hitbox outlines',()=>{
 for(const [draw,visual] of [[drawLuxV2Burst,'lux_r'],[drawXinV2Burst,'xinzhao_w']] as const){const actual=record(),warning=record();assert.ok(draw(actual.ctx,{...v,visual},.3));assert.ok(draw(warning.ctx,{...v,visual,telegraph:true},.3));assert.equal(exactEdge(actual.strokes,v.radius),false);assert.equal(exactEdge(warning.strokes,v.radius),false);assert.equal(warning.dashes.length,0);assert.ok(warning.stops.some(s=>s[1]==='transparent'));assert.ok(actual.stops.some(s=>s[1]==='transparent'));}
});
test('V2 impact cones and thrusts keep particles without outlining their authority geometry',()=>{
 for(const [draw,ev] of [[drawViV2Burst,{...v,kind:'vi_e_cone',halfAngle:.4,radius:240}],[drawPantheonV2Burst,{...v,visual:'pantheon_q'}],[drawSkillBurst,{...v,kind:'hero_cone',visual:'annie_w',halfAngle:.5,radius:150}],[drawSkillBurst,{...v,kind:'hero_area',visual:'syndra_q',radius:100}]] as const){const q=record();assert.ok(draw(q.ctx,ev as ActiveVfx,.3));assert.equal(exactEdge(q.strokes,ev.radius),false);assert.ok(q.strokes.length>0||q.stops.length>0);}
});
test('feathered fields terminate at transparent edges and never stroke the hitbox',()=>{const q=record();softDisc(q.ctx,0,0,100,'#fff',.2);softCorridor(q.ctx,300,30,'#fff');assert.equal(q.strokes.length,0);assert.equal(q.stops.filter(s=>s[1]==='transparent').length,3);});


test('Generic area, cone and line cast warnings do not draw authority outlines',()=>{
 for(const ev of [{...v,visual:'unknown',kind:'hero_area'},{...v,visual:'unknown',kind:'hero_cone',halfAngle:.5},{...v,visual:'unknown',kind:'hero_line'}]){
  const q=record();assert.ok(drawSkillBurst(q.ctx,{...ev,telegraph:true} as ActiveVfx,.3));assert.equal(exactEdge(q.strokes,ev.radius),false);assert.equal(q.dashes.length,0);assert.ok(q.stops.some(s=>s[1]==='transparent'));
 }
});
test('Active area warnings and vision retain visual energy without an exact perimeter',()=>{
 const z:SnapshotZone={id:'z',team:'blue',visual:'',color:'#ffbaff',x:100,y:100,radius:70,remaining:.4,duration:1};
 for(const [draw,visual] of [[drawSyndraV2Zone,'syndra_q_warning'],[drawSyndraV2Zone,'syndra_w_minion_warning'],[drawVeigarV2Meteor,'veigar_w_warning'],[drawLeonaV2Zone,'leona_r'],[drawPantheonV2Zone,'pantheon_r'],[drawAsheVision,'ashe_vision']] as const){
  const q=record();assert.ok(draw(q.ctx,{...z,visual},.3),visual);assert.equal(exactEdge(q.strokes,z.radius),false,visual);assert.equal(q.dashes.length,0,visual);assert.ok(q.stops.some(s=>s[1]==='transparent'),visual);
 }
 for(const visual of ['swain_w','swain_r']){
  const q=record();assert.ok(drawSwainV2Zone({animClock:.3} as GameRenderer,q.ctx,{...z,visual}));assert.equal(exactEdge(q.strokes,z.radius),false);if(visual==='swain_r')assert.ok(!q.strokes.some(path=>path.some(a=>Array.isArray(a)&&a[0]==='arc')),'R must not paint perimeter arcs');assert.equal(q.dashes.length,0);assert.ok(q.stops.some(s=>s[1]==='transparent'));
 }
});