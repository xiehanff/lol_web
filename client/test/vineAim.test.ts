import {test} from 'node:test';
import assert from 'node:assert/strict';
import {vineBranches} from '../src/vineAim.ts';
import type {SkillGeometry} from '../src/protocol.ts';
const map={bridgeLeft:50,bridgeRight:5950,bridgeTop:180,bridgeBottom:980};
const g:SkillGeometry={kind:'line',range:740,corridorRadius:400,branchRadius:30,branchCount:14,laneSnapAngleDeg:10};
test('lane-parallel vine preview spans all bridge widths even with caster at either edge',()=>{
 for(const dx of [-1,1])for(const y of [205,580,955]){
   const b=vineBranches(map,{x:3000,y},{dx,dy:0},g).sort((a,b)=>a.y-b.y);
   assert.equal(b.length,14);assert.equal(b[0].y-b[0].radius,map.bridgeTop);
   assert.equal(b.at(-1)!.y+b.at(-1)!.radius,map.bridgeBottom);
   assert.ok(b.every((v,i)=>!i||v.y-b[i-1].y<=v.radius+b[i-1].radius));
   assert.ok(b.every(v=>v.dx===dx&&v.length===740));
 }
});
test('diagonal vine preview never launches off bridge and clips every lane to actual wall',()=>{
 const a=Math.PI/4,b=vineBranches(map,{x:5800,y:930},{dx:Math.cos(a),dy:Math.sin(a)},g);
 assert.ok(b.length>0&&b.length<14);
 for(const v of b){assert.ok(v.x>=map.bridgeLeft+v.radius&&v.y>=map.bridgeTop+v.radius);assert.ok(v.x+v.dx*v.length<=map.bridgeRight-v.radius+.001);assert.ok(v.y+v.dy*v.length<=map.bridgeBottom-v.radius+.001);}
});
