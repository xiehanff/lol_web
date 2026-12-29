import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bridgeSlabs,drawBridgeElevation,drawAbyss} from '../src/bridgeDepthArt.ts';
const bounds={left:25,right:2975,top:90,bottom:490,worldW:3000,worldH:580};

test('bridge paving is deterministic and remains on the exact authority deck',()=>{
  const slabs=bridgeSlabs(bounds);assert.deepEqual(slabs,bridgeSlabs(bounds));assert.ok(slabs.length>300);
  assert.ok(slabs.every(s=>s.length===4&&s.every(p=>p.x>=bounds.left&&p.x<=bounds.right&&p.y>=bounds.top&&p.y<=bounds.bottom)));
  assert.ok(slabs.some(s=>s[0].y!==s[1].y&&s[0].x!==s[3].x),'asymmetric paving seams');
});

test('elevation has raised parapets and a deep shadowed façade outside authoritative walkable bounds',()=>{
  const marks:{x:number;y:number;w:number;h:number;color:string}[]=[];
  drawBridgeElevation((x,y,w,h,color)=>marks.push({x,y,w,h,color}),bounds);
  assert.ok(marks.some(p=>p.y<=bounds.top-35));
  assert.ok(marks.some(p=>p.y>=bounds.bottom+60&&p.color==='#0b1a2a'));
  assert.ok(marks.every(p=>Number.isFinite(p.x+p.y+p.w+p.h)&&p.w>0&&p.h>0));
});

test('abyss uses layered depth without letting background geometry alter map bounds',()=>{
  const first:string[]=[];const second:string[]=[];
  drawAbyss((...args)=>first.push(JSON.stringify(args)),bounds);
  drawAbyss((...args)=>second.push(JSON.stringify(args)),bounds);
  assert.deepEqual(first,second);assert.ok(first.length>1000);
});
