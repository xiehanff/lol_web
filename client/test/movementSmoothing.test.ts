import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LocalMovementPrediction} from '../src/localMovementPrediction.ts';
import {PositionInterpolator,type Position} from '../src/positionInterpolator.ts';
import type {MapConfig,SnapshotPlayer,SnapshotStructure} from '../src/protocol.ts';
const map={bridgeLeft:0,bridgeRight:7200,bridgeTop:0,bridgeBottom:1160,bushes:[]} as unknown as MapConfig;
const target={x:7000,y:500},speed=188;
const player=(x:number,changes:Partial<SnapshotPlayer>={}):SnapshotPlayer=>({id:'p',x,y:500,z:0,radius:20,alive:true,anim:'walk',facing:0,stats:{ms:speed},...changes} as SnapshotPlayer);
function feed(buffer:PositionInterpolator,tick:number,p:SnapshotPlayer,at:number,structures:SnapshotStructure[]=[],world=map){
 buffer.push(tick,new Map([['p',{x:p.x,y:p.y,z:p.z}]]),at,{players:[p],localId:null,map:world,structures});
}
for(const skipped of [false,true])test(`333ms authority interruption: ${skipped?'skip':'burst'} recovery stays monotonic`,()=>{
 const local=new LocalMovementPrediction(),remote=new PositionInterpolator(),out=new Map<string,Position>();
 let p=player(1000),lastLocal=p.x,lastRemote=p.x;
 for(let f=0;f<120;f++){
  if(f%2===0&&(f<60||f>=78)){
   const ticks=f===78&&!skipped?Array.from({length:10},(_,i)=>30+i):[f/2];
   for(const tick of ticks){p=player(Math.round(1000+tick*speed/30));local.observe({allowed:true,target},0,p,tick);feed(remote,tick,p,f*1000/60);}
  }
  const l=local.advance(1/60,p,map,[]).x;remote.advance(1/60,out);const r=out.get('p')!.x;
  if(f>=60&&f<100){assert.ok(l-lastLocal>.025&&l-lastLocal<5,`local frame ${f}: ${l-lastLocal}`);assert.ok(r-lastRemote>.025&&r-lastRemote<7,`remote frame ${f}: ${r-lastRemote}`);}
  assert.ok(l-p.x<=80.01);assert.ok(r-p.x<=36.01);
  assert.ok(remote.playbackTick<=Math.floor((f<78&&f>=60?58:f)/2));
  lastLocal=l;lastRemote=r;
 }
});
test('long outage remains spatially bounded; authoritative stop reconciles',()=>{
 const local=new LocalMovementPrediction(),remote=new PositionInterpolator(),out=new Map<string,Position>();
 let p=player(1000);
 for(let tick=0;tick<=8;tick++){p=player(1000+tick*speed/30);local.observe({allowed:true,target},0,p,tick);feed(remote,tick,p,tick*1000/30);for(let f=0;f<2;f++){local.advance(1/60,p,map,[]);remote.advance(1/60,out);}}
 for(let f=0;f<180;f++){
  const l=local.advance(1/60,p,map,[]);remote.advance(1/60,out);
  assert.ok(l.x-p.x<=80.01&&out.get('p')!.x-p.x<=36.01);
 }
 const stopped=player(p.x,{anim:'idle'});local.observe({allowed:true,target:null},0,stopped,9);feed(remote,9,stopped,3300);
 for(let tick=10;tick<35;tick++){feed(remote,tick,stopped,3300+tick*1000/30);local.observe({allowed:true,target:null},0,stopped,tick);for(let f=0;f<2;f++){local.advance(1/60,stopped,map,[]);remote.advance(1/60,out);}}
 assert.ok(Math.abs(out.get('p')!.x-p.x)<.1);assert.ok(Math.abs(local.advance(1/60,stopped,map,[]).x-p.x)<.5);
});
test('remote preview never extrapolates a tower, bridge edge, fog, forced motion, or a disappeared unit',()=>{
 const tower={x:1090,y:500,radius:20,alive:true} as SnapshotStructure;
 for(const [structures,world,limit] of [[[tower],map,1050],[[],{...map,bridgeRight:1070},1050],[[],{...map,bushes:[{id:'fog',x:1050,y:400,w:80,h:200}]},1050]] as [SnapshotStructure[],MapConfig,number][]){
  const remote=new PositionInterpolator(),out=new Map<string,Position>();
  for(let t=0;t<8;t++){feed(remote,t,player(1000+t*6),t*1000/30,structures,world);remote.advance(1/60,out);remote.advance(1/60,out);}
  for(let f=0;f<30;f++){remote.advance(1/60,out);assert.ok(out.get('p')!.x<=limit+.01);}
 }
 const remote=new PositionInterpolator(),out=new Map<string,Position>();
 for(let t=0;t<8;t++){feed(remote,t,player(1000+t*6),t*1000/30);remote.advance(1/60,out);remote.advance(1/60,out);}
 for(let f=0;f<10;f++)remote.advance(1/60,out);
 assert.ok(remote.bridgingWalk);
 const dashed=player(1050,{anim:'dash',dashKind:'hero_dash'});feed(remote,8,dashed,400);remote.advance(1/60,out);assert.equal(remote.bridgingWalk,false);
 remote.push(9,new Map(),433,{players:[],localId:null,map,structures:[]});remote.advance(1/60,out);assert.equal(out.has('p'),false);
 feed(remote,10,player(3000),466);remote.advance(1/60,out);assert.equal(out.get('p')!.x,3000);
 remote.resume();assert.equal(remote.bridgingWalk,false);
});

test('remote turn abandons the old heading and converges on the new authority path',()=>{
 const b=new PositionInterpolator(),out=new Map<string,Position>();
 for(let t=0;t<10;t++){feed(b,t,player(1000+t*6),t*1000/30);b.advance(1/60,out);b.advance(1/60,out);}
 for(let f=0;f<16;f++)b.advance(1/60,out);
 assert.ok(b.bridgingWalk);const ahead=out.get('p')!.x;
 for(let t=10;t<34;t++){
  const turned=player(1054,{y:500+(t-9)*6,facing:Math.PI/2});feed(b,t,turned,600+(t-10)*1000/30);b.advance(1/60,out);b.advance(1/60,out);
  assert.ok(out.get('p')!.x<=ahead+.01);
 }
 assert.ok(Math.abs(out.get('p')!.x-1054)<.1);assert.ok(out.get('p')!.y>600);assert.equal(b.bridgingWalk,false);
});

test('a shorter repeated destination remains the local preview limit even when ack stalls',()=>{
 const local=new LocalMovementPrediction();let p=player(1000);
 for(let t=0;t<5;t++){p=player(1000+t*6);local.observe({allowed:true,target},0,p,t);local.advance(1/60,p,map,[]);local.advance(1/60,p,map,[]);}
 const dest=p.x+25;local.input({type:'move',x:dest,y:500},1);
 for(let f=0;f<30;f++)assert.ok(local.advance(1/60,p,map,[]).x<=dest+.01);
});

test('a dropped 533ms snapshot interval does not turn a plausible long walk into a teleport',()=>{
 const local=new LocalMovementPrediction(),remote=new PositionInterpolator(),out=new Map<string,Position>();
 let p=player(1000),lx=p.x,rx=p.x;
 for(let f=0;f<130;f++){
  if(f%2===0&&(f<60||f>=90)){p=player(Math.round(1000+f/2*speed/30));local.observe({allowed:true,target},0,p,f/2);feed(remote,f/2,p,f*1000/60);}
  const l=local.advance(1/60,p,map,[]).x;remote.advance(1/60,out);const r=out.get('p')!.x;
  if(f>=60){assert.ok(l-lx>=-.025&&l-lx<5.5);assert.ok(r-rx>=-.025&&r-rx<7);}
  lx=l;rx=r;
 }
});

test('a severe backlog rebase abandons speculative recovery instead of replaying stale positions',()=>{
 const b=new PositionInterpolator(),out=new Map<string,Position>();
 for(let t=0;t<10;t++){feed(b,t,player(1000+t*6),t*1000/30);b.advance(1/60,out);b.advance(1/60,out);}
 for(let f=0;f<100;f++)b.advance(1/60,out);
 assert.ok(b.bridgingWalk);
 for(let t=10;t<65;t++)feed(b,t,player(1000+t*6),2100);
 b.advance(1/60,out);assert.equal(b.bridgingWalk,false);assert.ok(out.get('p')!.x>=1000+(64-4)*6-.01);
});

test('extreme local packet loss rebases rather than dragging far behind a moving authority',()=>{
 const g=new LocalMovementPrediction();let p=player(1000);
 for(let t=0;t<6;t++){p=player(1000+t*6);g.observe({allowed:true,target},0,p,t);g.advance(1/60,p,map,[]);g.advance(1/60,p,map,[]);}
 for(let f=0;f<90;f++)g.advance(1/60,p,map,[]);
 p=player(1300);g.observe({allowed:true,target},0,p,50);
 assert.ok(Math.abs(g.advance(1/60,p,map,[]).x-p.x)<5);
});

test('non-predicted authoritative walking under 125ms LAN bursts stays smooth at 120fps',()=>{
 const pred=new LocalMovementPrediction();let tick=1,x=1000,p=player(x);
 pred.observe({allowed:true,target:null},0,p,tick);
 let lastX=pred.advance(1/120,p,map,[]).x;
 let zeroAfterBurst=0,maxStep=0;
 for(let f=1;f<=240;f++){
  if(f%15===0)for(let b=0;b<4;b++){tick++;x+=speed/30;p=player(x);pred.observe({allowed:true,target:null},0,p,tick);}
  const nx=pred.advance(1/120,p,map,[]).x,dx=nx-lastX;
  if(f>=15){if(dx<0.05)zeroAfterBurst++;maxStep=Math.max(maxStep,dx);}
  lastX=nx;
 }
 assert.equal(zeroAfterBurst,0);
 assert.ok(maxStep<(speed/120)*1.3,`maxStep=${maxStep}`);
});

test('14deg forward click after delayed packet does not pull backward',()=>{
 const pred=new LocalMovementPrediction();let tick=0,x=1000,p=player(x);
 for(let t=1;t<=8;t++){tick=t;x+=speed/30;p=player(x);pred.observe({allowed:true,target},0,p,tick);for(let k=0;k<4;k++)pred.advance(1/120,p,map,[]);}
 let last=p as Position;for(let f=0;f<18;f++)last=pred.advance(1/120,p,map,[]);
 tick++;x+=speed/30;p=player(x);pred.observe({allowed:true,target},0,p,tick);
 pred.input({type:'move',x:p.x+1000,y:p.y+1000*Math.tan(14*Math.PI/180)},1,p);
 for(let f=0;f<10;f++){const cur=pred.advance(1/120,p,map,[]);assert.ok(cur.x-last.x>0,`frame ${f}: ${cur.x-last.x}`);last=cur;}
 assert.equal(pred.expectedWalk,true);
});

test('haste to slow transition while ahead holds position instead of walking backward',()=>{
 const pred=new LocalMovementPrediction();let tick=0,x=1000,p=player(x,{stats:{ms:280} as SnapshotPlayer['stats']});
 for(let t=1;t<=8;t++){tick=t;x+=280/30;p=player(x,{stats:{ms:280} as SnapshotPlayer['stats']});pred.observe({allowed:true,target},0,p,tick);for(let k=0;k<4;k++)pred.advance(1/120,p,map,[]);}
 let last=p as Position;for(let f=0;f<30;f++)last=pred.advance(1/120,p,map,[]);
 tick++;x+=280/30;p=player(x,{stats:{ms:130} as SnapshotPlayer['stats']});pred.observe({allowed:true,target},0,p,tick);
 for(let f=0;f<10;f++){const cur=pred.advance(1/120,p,map,[]);assert.ok(cur.x>=last.x-1e-8,`frame ${f}: ${cur.x-last.x}`);last=cur;}
});

test('forward zig-zag clicking at 80ms RTT has zero backward reversals and zero stalls',()=>{
 const pred=new LocalMovementPrediction();let tick=0,x=1000,y=500,p=player(x,{y});
 let curTarget={x:3000,y:500},seq=0,ack=0;const q:{deliverAt:number;seq:number;target:{x:number;y:number}}[]=[];
 let last={x,y};
 for(let f=0;f<360;f++){
  const tMs=f*(1000/120);
  if(f%24===12){seq++;const ang=(seq%2===0?1:-1)*25*Math.PI/180;const nt={x:x+Math.cos(ang)*800,y:y+Math.sin(ang)*800};pred.input({type:'move',x:nt.x,y:nt.y},seq,p);q.push({deliverAt:tMs+80,seq,target:nt});}
  while(q.length&&q[0].deliverAt<=tMs){const m=q.shift()!;ack=m.seq;curTarget=m.target;}
  if(f%4===0){tick++;const dx=curTarget.x-x,dy=curTarget.y-y,d=Math.hypot(dx,dy);if(d>6){x+=dx/d*speed/30;y+=dy/d*speed/30;}p=player(x,{y,facing:Math.atan2(dy,dx)});pred.observe({allowed:true,target:curTarget},ack,p,tick);}
  const cur=pred.advance(1/120,p,map,[]);
  if(f>20){assert.ok(cur.x-last.x>=0,`backward x at f=${f}: ${cur.x-last.x}`);assert.ok(Math.hypot(cur.x-last.x,cur.y-last.y)>=0.025,`stall at f=${f}`);}
  last=cur;
 }
});

test('forward +/-12deg weaving on 125ms LAN bursts has zero backward X reversals',()=>{
 const pred=new LocalMovementPrediction();let tick=0,x=1000,y=500,p=player(x,{y});
 let curTarget={x:7000,y:500},seq=0,ack=0;const q:{deliverAt:number;seq:number;target:{x:number;y:number}}[]=[];
 let last={x,y};
 for(let f=0;f<360;f++){
  const tMs=f*(1000/120);
  if(f%36===18){seq++;const ang=(seq%2===0?1:-1)*12*Math.PI/180;const nt={x:x+Math.cos(ang)*800,y:y+Math.sin(ang)*800};pred.input({type:'move',x:nt.x,y:nt.y},seq,p);q.push({deliverAt:tMs+100,seq,target:nt});}
  if(f>0&&f%15===0)for(let b=0;b<4;b++){const sm=tMs-(3-b)*(1000/30);while(q.length&&q[0].deliverAt<=sm){const m=q.shift()!;ack=m.seq;curTarget=m.target;}tick++;const dx=curTarget.x-x,dy=curTarget.y-y,d=Math.hypot(dx,dy);if(d>6){x+=dx/d*speed/30;y+=dy/d*speed/30;}p=player(x,{y,facing:Math.atan2(dy,dx)});pred.observe({allowed:true,target:curTarget},ack,p,tick);}
  const cur=pred.advance(1/120,p,map,[]);
  if(f>30)assert.ok(cur.x-last.x>=-0.025,`backward x at f=${f}: ${cur.x-last.x}`);
  last=cur;
 }
});

test('unavailable skill casts (rank 0, cooldown, no mana) do not interrupt local walking prediction',()=>{
 const pred=new LocalMovementPrediction();
 const sk=(overrides:Record<string,unknown>)=>({rank:1,cd:0,maxCd:5,manaCost:50,canLevelUp:false,...overrides});
 const me=player(1000,{mp:10,skills:{Q:sk({rank:0}),W:sk({cd:3}),E:sk({manaCost:50}),R:sk({maxCharges:2,charges:0})}} as unknown as Partial<SnapshotPlayer>);
 pred.observe({allowed:true,target},0,me,1);
 let prev=pred.advance(1/60,me,map,[]).x;
 for(const [i,skill] of (['Q','W','E','R'] as const).entries()){
  pred.input({type:'cast',skill},i+1,me);
  const next=pred.advance(1/60,me,map,[]).x;
  assert.ok(next>prev,`skill ${skill} interrupted walking: ${prev} -> ${next}`);
  prev=next;
 }
});
