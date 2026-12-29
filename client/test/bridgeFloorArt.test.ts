import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawBridgeFloorDetails} from '../src/bridgeFloorArt.ts';

const bounds={left:25,right:2975,top:90,bottom:490,tileW:28,tileH:22};
function draw(){
  const marks:{x:number;y:number;w:number;h:number;color:string}[]=[];
  drawBridgeFloorDetails((x,y,w,h,color)=>marks.push({x,y,w,h,color}),bounds);
  return marks;
}

test('bridge weathering is deterministic and consists of short pixel-art surface marks',()=>{
  const marks=draw();
  assert.deepEqual(marks,draw());
  assert.ok(marks.length>1000);
  assert.ok(marks.every(p=>Number.isFinite(p.x+p.y+p.w+p.h)&&p.w>0&&p.h>0&&p.w<=57&&p.h<=8));
  for(const color of ['#96aeb7','#6d8792','#71828a','#788578']){
    assert.ok(marks.some(mark=>mark.color===color),'missing layer: '+color);
  }
});

test('bright snow bands stay at the parapets, leaving central combat area muted',()=>{
  const highlights=draw().filter(p=>p.color==='#a9bec6');
  assert.ok(highlights.length>0);
  for(const mark of highlights){
    assert.ok(Math.min(Math.abs(mark.y-bounds.top),Math.abs(mark.y-bounds.bottom))<36);
  }
});
