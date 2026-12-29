/** Development-only browser benchmark. The app entry and network are unused.
 * Note: fixed 1/60s render step consuming one 30Hz snapshot every 2 frames;
 * frameP95/frameP99 are comparable only on the same machine and refresh rate. */
import Phaser from 'phaser';
import {GameRenderer} from '../src/renderer';
import {SoundEngine} from '../src/audio';
import type {MapConfig,SnapshotMessage,VfxEvent} from '../src/protocol';

interface Trace {map:MapConfig;playerId:string;frames:SnapshotMessage[]}
interface Report{frames:number;p50:number;p95:number;p99:number;frameP95:number;frameP99:number;long:number;peak:number;maxHeap:number}
const trace:Trace=await fetch('./.fx-replay.json').then(r=>{if(!r.ok)throw new Error('Generate test/.fx-replay.json first');return r.json();});
const percentile=(a:number[],q:number)=>{const v=a.slice().sort((a,b)=>a-b);return v[Math.min(v.length-1,Math.floor(q*v.length))]??0;};
let seed=12345;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
let renderer:GameRenderer;let frame=0,started=false,done=false,pre=0,prev=0,peak=0,maxHeap=0;
const cpu:number[]=[],interval:number[]=[];
const heap=()=>((performance as Performance&{memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize??0)/1048576;
const api={ready:false,start:()=>{started=true;},result:undefined as Report|undefined,stress:()=>{
  const fx=renderer.fx;if(!fx)return null;fx.reset();fx.setQuality('low');
  const p:VfxEvent={id:0,kind:'hero_line',visual:'lux_r',x:2700,y:550,x2:3400,y2:550,radius:48};
  const bounds={left:2500,right:3500,top:300,bottom:900};
  for(let i=0;i<50;i++)fx.queue({...p,id:i});
  fx.update(1/60,bounds,[],[],new Map());
  const peak=fx.aliveCount;fx.setSuspended(true);const hidden=fx.aliveCount;
  fx.queue({...p,id:100});fx.update(1/60,bounds,[],[],new Map());
  const hiddenStill=fx.aliveCount;fx.setSuspended(false);fx.setQuality('medium');
  return{peak,hidden,hiddenStill,resumed:fx.aliveCount};
}};
Object.assign(window,{fxReplay:api});
class Replay extends Phaser.Scene{
  create(){
    const audio=new SoundEngine();audio.muted=true;
    renderer=new GameRenderer(this,audio);
    renderer.map=trace.map;renderer.localPlayerId=trace.playerId;renderer.localTeam='blue';
    renderer.onSnapshot(trace.frames[0]);renderer.centerCameraOnPlayer();
    this.game.events.on('prestep',()=>{pre=performance.now()});
    this.game.events.on('postrender',()=>{
      if(!started||done)return;
      const now=performance.now();
      if(frame>90){
        cpu.push(now-pre);if(prev)interval.push(now-prev);
        peak=Math.max(peak,(renderer.fx?.aliveCount??0));maxHeap=Math.max(maxHeap,heap());
      }
      prev=now;
      if(frame>=trace.frames.length*2){
        done=true;
        api.result={frames:cpu.length,p50:percentile(cpu,.5),p95:percentile(cpu,.95),p99:percentile(cpu,.99),
          frameP95:percentile(interval,.95),frameP99:percentile(interval,.99),long:interval.filter(x=>x>=33.3).length,peak,maxHeap};
        console.log('FX replay result',api.result);
      }
    });
    api.ready=true;
  }
  update(){
    if(!started||done)return;
    if(frame%2===0)renderer.onSnapshot(trace.frames[frame/2]);
    renderer.render(1/60,new Set());frame++;
  }
}
new Phaser.Game({type:Phaser.CANVAS,canvas:document.getElementById('game-canvas') as HTMLCanvasElement,
  width:1280,height:720,backgroundColor:'#071222',pixelArt:true,scene:[Replay]});
