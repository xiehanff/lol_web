import test from 'node:test';
import assert from 'node:assert/strict';
import {drawProjectileAim} from '../src/projectileAimIndicator';
import {summonerAimPoint} from '../src/summonerInput';
import type {SkillIndicatorFrame} from '../src/skillIndicators';
import type {SkillGeometry,SnapshotPlayer,SnapshotSummonerState} from '../src/protocol';

function record(){
 const calls:{op:string;args:any[]}[]=[],colors:string[]=[];
 const ctx=new Proxy({globalAlpha:1} as CanvasRenderingContext2D,{
  get(t,k){if(k==='globalAlpha')return t.globalAlpha;return(...args:any[])=>calls.push({op:String(k),args});},
  set(t,k,v){if(k==='strokeStyle')colors.push(String(v));return Reflect.set(t,k,v);}
 });
 return {ctx,calls,colors};
}
const map={bridgeLeft:0,bridgeRight:1000,bridgeTop:0,bridgeBottom:500} as SkillIndicatorFrame['map'];
const me={id:'p',x:800,y:250,facing:0,championId:'garen',skills:{R:{active:false},Q:{active:false}}} as SnapshotPlayer;
const frame={map,cursor:{x:925,y:210},mouseInCanvas:true,target:null,snapshot:{players:[],minions:[],structures:[]},interp:new Map()} as SkillIndicatorFrame;
test('Snowball input and preview share the same continuous body projection even across hover changes',()=>{
 const spell={id:'snowball'} as SnapshotSummonerState,g={kind:'line',range:1050,corridorRadius:15} as SkillGeometry;
 for(const cursor of [{x:940,y:145},{x:940,y:146},{x:940,y:205},{x:940,y:206}]){
  const expected=summonerAimPoint(spell,cursor);
  const angle=Math.atan2(expected.y-me.y,expected.x-me.x);
  for(const target of [null,{id:'enemy',kind:'player'} as const]){
   const r=record();assert.ok(drawProjectileAim(r.ctx,{...frame,cursor,target},me,null,g,true));
   assert.deepEqual(r.calls.find(x=>x.op==='translate')?.args,[me.x,me.y-40]);
   assert.ok(Math.abs(r.calls.find(x=>x.op==='rotate')!.args[0]-angle)<1e-12);
  }
 }
});
test('Pantheon tap/charge circle and golden line retain shared actual wall-clipped geometry',()=>{
 const player={...me,championId:'pantheon',skills:{...me.skills,Q:{active:true,chargeRatio:.5}}} as SnapshotPlayer;
 const g={kind:'line',range:344.5,closeRadius:185,corridorRadius:18} as SkillGeometry;
 const r=record();assert.ok(drawProjectileAim(r.ctx,frame,player,'Q',g,false));
 assert.deepEqual(r.calls.find(x=>x.op==='arc')?.args.slice(0,3),[800,210,185]);
 assert.ok(r.colors.includes('#ffcf81'));
 assert.ok(r.calls.some(x=>x.op==='strokeRect'&&x.args[2]===182&&x.args[3]===36));
 assert.ok(r.calls.some(x=>x.op==='fillText'&&x.args[0]==='50% · 182'));
});
test('Leona E uses golden style but unchanged center-pivot clipped authority preview',()=>{
 const player={...me,championId:'leona'} as SnapshotPlayer;
 const r=record();assert.ok(drawProjectileAim(r.ctx,frame,player,'E',{kind:'line',range:400,corridorRadius:20},false));
 assert.ok(r.colors.includes('#ffcf81'));
 assert.deepEqual(r.calls.find(x=>x.op==='translate')?.args,[800,210]);
 assert.deepEqual(r.calls.find(x=>x.op==='strokeRect')?.args,[0,-20,180,40]);
});

import {projectSkillBodyAim,rayCircle} from '../src/aim';
test('Akali E direct lower-body hover minimally corrects otherwise missed rays without selecting a target',()=>{
 const player={...me,championId:'akali',team:'blue'} as SnapshotPlayer;
 const enemy={id:'target',x:950,y:250,radius:22,alive:true,hp:1000,team:'red',invisible:false,untargetable:false} as SnapshotPlayer;
 const g={kind:'line',range:517.5,corridorRadius:13} as SkillGeometry;
 const snapshot={players:[enemy],minions:[],structures:[]};
 const target={id:'target',kind:'player'} as const,interp=new Map();
 for(const dy of [0,5,20,27]){
  const cursor={x:enemy.x,y:enemy.y+dy};
  const raw={x:cursor.x,y:cursor.y+40};
  const corrected=projectSkillBodyAim(player,'E',cursor,g,target,snapshot,interp);
  const angle=Math.atan2(corrected.y-player.y,corrected.x-player.x);
  const hit=rayCircle(player.x,player.y,Math.cos(angle),Math.sin(angle),enemy.x,enemy.y,35);assert.ok(hit!==null&&hit<=517.5);
  assert.ok(corrected.y<raw.y,'lower body miss should be minimally pulled inside the existing corridor');
  assert.ok(corrected.y>enemy.y,'never snap to target center');
  assert.deepEqual(projectSkillBodyAim(player,'E',cursor,g,null,snapshot,interp),raw,'off target no correction');
  const r=record();assert.ok(drawProjectileAim(r.ctx,{...frame,cursor,target,snapshot,interp},player,'E',g,false));
  assert.ok(Math.abs((r.calls.find(x=>x.op==='rotate')?.args[0]??0)-angle)<1e-12,'preview and actual point use identical correction');
 }
 const torso={x:950,y:210};
 assert.deepEqual(projectSkillBodyAim(player,'E',torso,g,target,snapshot,interp),{x:950,y:250},'already hitting body does not move aim');
 const foot={x:950,y:270};
 assert.deepEqual(projectSkillBodyAim(player,'E',foot,g,target,{...snapshot,players:[{...enemy,invisible:true}]},interp),{x:950,y:310},'hidden target cannot correct aim');
 const far={...enemy,x:2000};
 assert.deepEqual(projectSkillBodyAim(player,'E',{x:2000,y:270},g,target,{...snapshot,players:[far]},interp),{x:2000,y:310},'out of range cannot correct aim');
});

test('Snowball uses the same minimum valid corridor correction as Akali E only when directly hovering a visible enemy',()=>{
 const player={...me,team:'blue'} as SnapshotPlayer;
 const g={kind:'line',range:1050,corridorRadius:15} as SkillGeometry;
 const spell={id:'snowball',geometry:g} as SnapshotSummonerState;
 const enemy={id:'target',x:950,y:250,radius:22,alive:true,hp:1000,team:'red'} as SnapshotPlayer;
 const cursor={x:enemy.x,y:enemy.y+20},target={id:enemy.id,kind:'player'} as const,interp=new Map();
 const snapshot={players:[enemy],minions:[],structures:[]},context={me:player,hover:target,snapshot,interp};
 const raw={x:cursor.x,y:cursor.y+40},aim=summonerAimPoint(spell,cursor,context);
 assert.ok(aim.y<raw.y&&aim.y>enemy.y);
 const angle=Math.atan2(aim.y-player.y,aim.x-player.x);
 const hit=rayCircle(player.x,player.y,Math.cos(angle),Math.sin(angle),enemy.x,enemy.y,37);
 assert.ok(hit!==null&&hit<=g.range);
 const r=record();assert.ok(drawProjectileAim(r.ctx,{...frame,cursor,target,snapshot,interp},player,null,g,true));
 assert.ok(Math.abs(r.calls.find(x=>x.op==='rotate')!.args[0]-angle)<1e-12);
 for(const alternative of [
  {...context,hover:null},
  {...context,snapshot:{...snapshot,players:[{...enemy,invisible:true}]}},
  {...context,snapshot:{...snapshot,players:[{...enemy,untargetable:true}]}},
  {...context,snapshot:{...snapshot,players:[{...enemy,team:'blue'}]}},
  {...context,snapshot:{...snapshot,players:[{...enemy,x:2000}]}},
 ])assert.deepEqual(summonerAimPoint(spell,cursor,alternative),raw);
 const torso={x:950,y:210};
 assert.deepEqual(summonerAimPoint(spell,torso,context),{x:950,y:250});
});
