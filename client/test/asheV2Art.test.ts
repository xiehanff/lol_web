import test from 'node:test';
import assert from 'node:assert/strict';
import {asheRTrailClearance,drawAsheV2Burst,drawAsheV2Projectile} from '../src/asheV2Art';
import type {SnapshotProjectile} from '../src/protocol';
import type {ActiveVfx} from '../src/renderer';

function record(){
 const calls:{op:string;args:number[]}[]=[];
 const gradient={addColorStop(){}};
 const ctx=new Proxy({globalAlpha:1} as CanvasRenderingContext2D,{
   get(t,k){if(k==='globalAlpha')return t.globalAlpha;if(k==='createRadialGradient')return()=>gradient;
     return(...args:number[])=>calls.push({op:String(k),args});},
   set(t,k,v){return Reflect.set(t,k,v);}
 });
 return {ctx,calls};
}
const tips=[[255,188],[160,195],[62,188],[159,10]];
const angles=[0,Math.PI/2,Math.PI,-Math.PI/2];
function projectile(angle:number,distance:number):SnapshotProjectile{
 return {id:'proj_1',kind:'hero_skillshot',visual:'ashe_r',x:100+distance*Math.cos(angle),y:200+distance*Math.sin(angle)-40,
  vx:650*Math.cos(angle),vy:650*Math.sin(angle),radius:24,visualHeight:40,team:'blue',ownerColor:'#aaa',
  launch:{tick:10,x:100,y:200,fromCaster:true,facing:angle,distance:450,aimDistance:220,championId:'ashe'}};
}
test('Ashe R wake is bounded by actual traveled body-plane distance beyond authored bow clearance in four directions',()=>{
 for(const [i,angle] of angles.entries()){
   const [x,y]=tips[i]; const ax=(x/320-.5)*115, ay=(y/320-.91)*115+4;
   const lead=Math.max(0,ax*Math.cos(angle)+(ay+40)*Math.sin(angle));
   for(const available of [0,1,10,30,120]){
     const p=projectile(angle,lead+available),r=record();
     assert.ok(Math.abs(asheRTrailClearance(p)-available)<1e-6);
     assert.ok(drawAsheV2Projectile(r.ctx,p,.3));
     const positions=r.calls.filter(c=>['moveTo','lineTo','fillRect'].includes(c.op)).map(c=>c.args[0]);
     assert.ok(positions.length>0&&positions.every(x=>x>=-available-1e-6),'visible shape crosses behind bow clearance');
   }
 }
});
test('Ashe R explosion is diffuse and has no exact boundary outline',()=>{
 const v={kind:'hero_area',visual:'ashe_r',x:120,y:130,radius:115,life:.2,maxLife:.4,color:'#fff'} as ActiveVfx;
 for(const t of [0,.5,.95]){
  const r=record();assert.ok(drawAsheV2Burst(r.ctx,v,t));
  assert.ok(r.calls.some(c=>c.op==='fill'));
  assert.ok(!r.calls.some(c=>['arc','stroke','strokeRect'].includes(c.op)));
 }
});
