import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawAkaliRing,drawAkaliAura,drawAkaliBurst} from '../src/akaliEffects.ts';
import {akali} from '../src/akaliArt.ts';
import type {SnapshotPlayer,SnapshotZone} from '../src/protocol.ts';

function recordingContext(){
  const calls:Array<[PropertyKey,...unknown[]]>=[];
  const ctx=new Proxy({} as CanvasRenderingContext2D,{
    get(_target,key){return (...args:unknown[])=>{
      calls.push([key,...args]);
      if(key==='createRadialGradient')return {addColorStop(){}};
    };},
  });
  return {ctx,calls};
}
test('Akali ring shows outward chevrons only to owner, and subtle boundary rings to allies/enemies',()=>{
  const z={visual:'akali_ring',ownerId:'p1',team:'blue',x:120,y:200,radius:215,remaining:2,duration:4} as SnapshotZone;
  const own=recordingContext();
  assert.equal(drawAkaliRing(own.ctx,z,0,{playerId:'p1',team:'blue'}),true);
  const circles=own.calls.filter(c=>c[0]==='arc');
  assert.ok(circles.every(([,x,y,r])=>x===120&&y===200&&Number(r)<=215));
  assert.deepEqual(circles.at(-1),['arc',120,200,215,-Math.PI/2,Math.PI/2]);
  assert.equal(own.calls.filter(c=>c[0]==='rotate').length,8);
  assert.equal(own.calls.at(-1)?.[0],'restore');
  for(const viewer of [{playerId:'p2',team:'blue' as const},{playerId:'p3',team:'red' as const}]){
    const other=recordingContext();
    assert.equal(drawAkaliRing(other.ctx,z,0,viewer),true);
    assert.equal(other.calls.filter(c=>c[0]==='rotate').length,0);
    assert.equal(other.calls.filter(c=>c[0]==='fill').length,0);
    assert.ok(other.calls.some(c=>c[0]==='setLineDash'));
    assert.equal(other.calls.at(-1)?.[0],'restore');
  }
});
test('Akali sprite stays strictly inside the 36x36 pixel canvas in every combat pose',()=>{
  const c={id:'e',name:'e',hex:'#10b981',light:'#6ee7b7',dark:'#065f46'};
  const poses=['idle','breathe','walk1','walk2','walk3','walk4','windup','attack','recover','dashQ','castQ','castW','castE','castR'];
  for(const pose of poses){
    const walk=pose.startsWith('walk'),step=pose==='walk1'?-3:pose==='walk2'?-1:pose==='walk3'?3:pose==='walk4'?1:0;
    const m={walk,step,rearLift:pose==='walk2'?2:pose==='walk3'?1:0,frontLift:pose==='walk4'?2:pose==='walk1'?1:0,
      dash:pose==='dashQ'||pose==='dashR',wind:pose==='windup',attack:pose==='attack',recover:pose==='recover',
      charge:false,stagger:false,skill:pose.startsWith('cast')?pose.slice(-1):'',
      y:(pose==='breathe'||pose==='walk2'||pose==='walk4'?1:0)+(pose==='windup'?2:0),
      lean:pose==='dashQ'||pose==='dashR'?3:pose==='attack'?2:pose==='windup'||pose==='recover'?-1:0};
    let minX=99,maxX=-99,minY=99,maxY=-99;
    const rect=(x:number,y:number,w:number,h:number)=>{if(w<=0||h<=0)return;const rx=Math.round(x),ry=Math.round(y),rw=Math.round(w),rh=Math.round(h);minX=Math.min(minX,rx);maxX=Math.max(maxX,rx+rw-1);minY=Math.min(minY,ry);maxY=Math.max(maxY,ry+rh-1);};
    const poly=(pts:[number,number][])=>{const lo=Math.floor(Math.min(...pts.map(p=>p[1]))),hi=Math.ceil(Math.max(...pts.map(p=>p[1])));for(let y=lo;y<hi;y++){const cuts:number[]=[];for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];if((a[1]<=y+.5&&b[1]>y+.5)||(b[1]<=y+.5&&a[1]>y+.5))cuts.push(a[0]+(y+.5-a[1])*(b[0]-a[0])/(b[1]-a[1]));}cuts.sort((a,b)=>a-b);for(let i=0;i+1<cuts.length;i+=2){const x=Math.round(cuts[i]),w=Math.round(cuts[i+1])-x;rect(x,y,w,1);}}};
    const segment=([x0,y0]:[number,number],[x1,y1]:[number,number],w:number)=>{const n=Math.ceil(Math.max(Math.abs(x1-x0),Math.abs(y1-y0),1));for(let i=0;i<=n;i++){const t=i/n;rect(x0+(x1-x0)*t-Math.floor(w/2),y0+(y1-y0)*t-Math.floor(w/2),w,w);}};
    akali({rect,poly,segment},c,m,true);
    assert.ok(minX>=0&&maxX<=35&&minY>=0&&maxY<=35,`${pose} OOB: [${minX},${maxX}]x[${minY},${maxY}]`);
  }
});
test('Akali aura draws only for alive, armed Akali, not ring-only or other champions',()=>{
  for(const [championId,alive,passiveActive] of [
    ['akali',true,false],['akali',false,true],['masteryi',true,true],['akali',true,true],
  ]){
    const {ctx,calls}=recordingContext();
    const p={championId,alive,radius:18,skills:{passiveActive}} as SnapshotPlayer;
    drawAkaliAura(ctx,p,{x:310,y:420},.2);
    if(championId==='akali'&&alive&&passiveActive){
      assert.ok(calls.some(c=>c[0]==='arc'&&c[1]===310&&c[2]===420));
      assert.equal(calls.at(-1)?.[0],'restore');
    }else assert.equal(calls.length,0);
  }
});
test('Akali ready and hit bursts use specific visuals without drawing generic skill AoE',()=>{
  for(const visual of ['akali_p_ready','akali_p_hit','akali_q']){
    const {ctx,calls}=recordingContext();
    const handled=drawAkaliBurst(ctx,{visual,x:12,y:23,radius:40},.3);
    if(visual==='akali_q'){
      assert.equal(handled,false);assert.equal(calls.length,0);
    }else{
      assert.equal(handled,true);
      assert.deepEqual(calls[1],['translate',12,23]);
      assert.ok(calls.filter(c=>c[0]==='arc').every(c=>Number(c[3])<=28));
      assert.equal(calls.at(-1)?.[0],'restore');
    }
  }
});
