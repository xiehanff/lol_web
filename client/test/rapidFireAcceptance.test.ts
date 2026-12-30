import {freeProjectileRay} from '../../server/src/projectilePlane.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import lucian from '../../server/src/config/lucian.json' with {type:'json'};
import {projectileVisualPoint} from '../src/projectileMuzzle.ts';
import {drawMissFortuneV2Burst} from '../src/missFortuneV2Art.ts';
import type {SnapshotProjectile} from '../src/protocol';
import type {ActiveVfx} from '../src/renderer';

// Independent visual-reference coordinates measured on actual detail.webp R
// cells (320px scaled inspection, 92 world-unit sprite, pivot .91 + 4px).
const reference={
 lucian:{down:[[121,150],[195,150]],right:[[287,133],[282,159]],up:[[139,18],[182,18]],left:[[29,132],[31,158]]},
 missfortune:{down:[[131,166],[192,166]],right:[[279,144],[278,171]],up:[[144,8],[167,8]],left:[[42,145],[43,177]]}
} as const;
const dirs={right:0,down:Math.PI/2,left:Math.PI,up:-Math.PI/2} as const;
function muzzleRefs(id:keyof typeof reference,dir:keyof typeof dirs,x:number,y:number){
 return reference[id][dir].map(([a,b])=>({x:x+(a/320-.5)*92,y:y+(b/320-.91)*92+4}));
}
function near(a:{x:number;y:number},b:{x:number;y:number},tol=2.2){
 return Math.hypot(a.x-b.x,a.y-b.y)<=tol;
}
test('Lucian R full-flight: shared center authority, fixed rays, cursor centered and no terminal change',()=>{
 for(const [dir,a] of Object.entries(dirs) as [keyof typeof dirs,number][]){
  for(const angle of [a,a+.60,a-.60])for(const aimDistance of [60,240,650]){
   const x=420+Math.sin(angle)*90,y=580,range=650,speed=lucian.skills.R.params.speed;
   const center=freeProjectileRay({x,y},'lucian_r',angle,aimDistance,range)!;
   const sides=[0,1].map(hand=>freeProjectileRay({x,y},'lucian_r',angle,aimDistance,range,hand)!);
   const refs=muzzleRefs('lucian',dir,x,y);
   for(let hand=0;hand<2;hand++){
    const ray=sides[hand],make=(d:number):SnapshotProjectile=>({id:'shot_'+hand,kind:'hero_skillshot',visual:'lucian_r',ownerId:'p',team:'blue',ownerColor:'#fff',
      x:ray.x+ray.dx*d,y:ray.y+ray.dy*d,vx:ray.dx*speed,vy:ray.dy*speed,radius:23.8,visualHeight:ray.height});
    const first=projectileVisualPoint(make(0),undefined);
    assert.deepEqual([ray.x,ray.y],[x,y]);
    assert.deepEqual([first.x,first.y],[x,y-40]);
    assert.equal(ray.angle,center.angle);
    for(let i=0;i<=100;i++){
      const d=ray.length*i/100,raw=make(d),s=projectileVisualPoint(raw,undefined);
      assert.ok(Math.abs((s.x-first.x)*ray.dy-(s.y-first.y)*ray.dx)<1e-7,dir+' bent ray');
      assert.equal(s.vx,raw.vx);assert.equal(s.vy,raw.vy);
      const terminal=projectileVisualPoint({...raw,endedAtTick:22},undefined);assert.deepEqual([terminal.x,terminal.y],[s.x,s.y]);
    }
   }
   const target={x:x+Math.cos(angle)*aimDistance,y:y+Math.sin(angle)*aimDistance};
   if((target.x-center.x)*Math.cos(angle)+(target.y-center.y)*Math.sin(angle)>1){
    assert.ok(Math.abs((target.x-center.x)*center.dy-(target.y-center.y)*center.dx)<1e-7);
   }
  }
 }
});
type Point={x:number;y:number};
function recordWorldCores(){
 let m=[1,0,0,1,0,0];const stack:number[][]=[],cores:Point[]=[];
 const target={fillStyle:'',globalAlpha:1,save(){stack.push([...m]);},restore(){m=stack.pop()!;},
  translate(x:number,y:number){m[4]+=m[0]*x+m[2]*y;m[5]+=m[1]*x+m[3]*y;},
  rotate(a:number){const c=Math.cos(a),s=Math.sin(a),[A,B,C,D]=m;m=[A*c+C*s,B*c+D*s,C*c-A*s,D*c-B*s,m[4],m[5]];},
  ellipse(x:number,y:number){cores.push({x:m[0]*x+m[2]*y+m[4],y:m[1]*x+m[3]*y+m[5]});}
 };
 return {cores,ctx:new Proxy(target,{get(t,k){return k in t?Reflect.get(t,k):()=>{};}}) as unknown as CanvasRenderingContext2D};
}
test('Miss Fortune R rendered lanes stay within the center fan throughout every wave',()=>{
 for(const angle of Object.values(dirs))for(const a of [angle,angle+.60,angle-.60]){
   const e:ActiveVfx={kind:'hero_cone',visual:'missfortune_r',x:300,y:580,angle:a,halfAngle:26*Math.PI/180,radius:500,life:.35,maxLife:.35,color:'#fff'};
   const frames=[.15,.35,.6,.85,1].map(t=>{const r=recordWorldCores();drawMissFortuneV2Burst(r.ctx,e,t);assert.equal(r.cores.length,24);return r.cores;});
   for(let i=0;i<24;i++){
    const end=frames.at(-1)![i],dx=end.x-e.x,dy=end.y-e.y+40,len=Math.hypot(dx,dy);
    assert.ok(Math.abs(len-e.radius)<2,'wrong authority extent');
    assert.ok((dx*Math.cos(a)+dy*Math.sin(a))/len>=Math.cos(e.halfAngle!)-1e-8);
    let prev=0;
    for(const f of frames){
     const x=f[i].x-e.x,y=f[i].y-e.y+40,d=(x*dx+y*dy)/len;
     assert.ok(d>prev,'particle stagnates or reverses');prev=d;
     assert.ok(Math.abs(x*dy-y*dx)/len<1e-6,'particle left center fan axis');
    }
   }
 }
});
// A changed atlas requires the measured fixture to be independently rechecked.
const measuredAtlasHashes={
  "lucian-v2/atlas.png": "87503ddf43f73002f1476af859ae65bab6144688397211ce6997565ddf73d7ee",
  "lucian-v2/detail.webp": "c50026de2c5fc468a678999aacb62e66367b96be3515cbfa241eb44a7e287fed",
  "missfortune-v2/atlas.png": "441a1f4088e4016d791481f134ed29c8d15416f12d5dc40c117c2960431a8a17",
  "missfortune-v2/detail.webp": "91158deda7c4958f8dfc7d92d59e231db941249dd4d5b147f3f6e1eca6ec4cce"
};
test('rapid-fire source atlases are the revisions independently inspected for gun tip measurements',()=>{
 for(const [file,hash] of Object.entries(measuredAtlasHashes)){
  const actual=createHash('sha256').update(readFileSync(new URL('../public/art/'+file,import.meta.url))).digest('hex');
  assert.equal(actual,hash,'Re-measure the actual R frame gun tips after changing '+file);
 }
});

test('Lucian R parallel barrel spacing never changes across 360 degrees and near/far aim',()=>{
 for(let degrees=-180;degrees<180;degrees++)for(const aimDistance of [0,20,40,60,70,80,125,240,650]){
   const angle=degrees*Math.PI/180,origin={x:1000,y:580};
   const a=freeProjectileRay(origin,'lucian_r',angle,aimDistance,650,0)!;
   const b=freeProjectileRay(origin,'lucian_r',angle,aimDistance,650,1)!;
   assert.equal(a.dx,b.dx);assert.equal(a.dy,b.dy);
   assert.ok([a.x,a.y,b.x,b.y,a.dx,a.dy,a.length,b.length].every(Number.isFinite));
   const lateral=(p:typeof a)=>p.x*a.dy-p.y*a.dx;
   const distance=Math.min(a.length,b.length);
   assert.ok(Math.abs((lateral({...a,x:a.x+a.dx*distance,y:a.y+a.dy*distance})-lateral({...b,x:b.x+b.dx*distance,y:b.y+b.dy*distance}))-(lateral(a)-lateral(b)))<1e-7);
 }
});
