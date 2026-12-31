import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {encode,decode} from '@msgpack/msgpack';
import {MotionReceiver} from './motionPackets.mjs';
import {motionTrace} from './motionTrace.mjs';

const trace=process.argv[2],out=process.argv[3],frames=[],sizes=[];
let fences=0;
for await(const {id,snapshot,packet,fence} of motionTrace(trace)){
 const encoded=encode(packet);sizes.push(encoded.byteLength);if(fence)fences++;
 assert.ok(encoded.byteLength<=1000,'position packet exceeds research MTU budget');
 if(id==='0')frames.push({snapshot,packet,fence,encoded});
}
const quantile=(v,p)=>[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.floor(v.length*p))]??0;
const stats=v=>({p50:+quantile(v,.5).toFixed(2),p95:+quantile(v,.95).toFixed(2),p99:+quantile(v,.99).toFixed(2),max:+Math.max(...v).toFixed(2)});
const tickMs=1000/30;
function model({loss,baseLatency,jitter,penalty,burst}){
 let seed=27;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const reliable=[],unreliable=[],authority=[];
 let previous=0,drops=0;
 for(const [i,frame] of frames.entries()){
  const sent=i*tickMs,lateBy=(random()-.5)*2*jitter;
  const dropped=random()<loss||burst&&i%180>=70&&i%180<77;
  const firstArrival=sent+Math.max(0,baseLatency+lateBy);
  // Illustrative retransmission/HOL scheduling, not a TCP packet simulator.
  const arrive=Math.max(previous,firstArrival+(dropped?penalty:0));previous=arrive;
  reliable.push({at:arrive,i});
  if(!dropped)unreliable.push({at:firstArrival,i});else drops++;
  // Same reliable authority for visibility (a candidate would also retain
  // reliable skill/event/ACK traffic). Keep every 15 ticks for this model.
  if(i%15===0||frame.fence)authority.push({at:arrive,i});
 }
 unreliable.sort((a,b)=>a.at-b.at);
 function freshness(events,withAuthority){
  const timeline=withAuthority?[...events.map(e=>({...e,authority:false})),
    ...authority.map(e=>({...e,authority:true}))].sort((a,b)=>a.at-b.at||Number(b.authority)-Number(a.authority)):events;
  let cursor=0,last=-1,discarded=0,arrivals=[],rejected=0,unconfirmedGenerationSamples=0;
  const age=[],playerAge=[],r=new MotionReceiver();
  for(let t=0;t<(frames.length+10)*tickMs;t+=tickMs){
   while(cursor<timeline.length&&timeline[cursor].at<=t){
    const e=timeline[cursor++];
    if(e.authority){
      r.applyAuthority(frames[e.i].packet);
      if(e.i>last){last=e.i;arrivals.push(e.at);}
      continue;
    }
    if(e.i<=last){discarded++;continue;}
    if(withAuthority&&!r.receive(decode(frames[e.i].encoded))){rejected++;continue;}
    last=e.i;arrivals.push(e.at);
   }
   if(last>=0&&t<frames.length*tickMs){
    age.push(t-last*tickMs);
    if(withAuthority){
      const current=frames[Math.min(frames.length-1,Math.floor(t/tickMs))].packet[2];
      for(const [id,generation] of current){
        const row=r.rows.get(id);
        if(!row||row.generation!==generation){unconfirmedGenerationSamples++;continue;}
        playerAge.push(t-(row.tick-frames[0].snapshot.tick)*tickMs);
      }
    }
   }
  }
  const gaps=arrivals.slice(1).map((a,i)=>a-arrivals[i]);
  return {packetAgeMs:stats(age),gapMs:stats(gaps),over150:gaps.filter(g=>g>=150).length,discarded,rejected,received:arrivals.length,
    ...(withAuthority?{confirmedPlayerMotionAgeMs:stats(playerAge),unconfirmedGenerationSamples}:{})};
 }
 return {loss,baseLatency,jitter,penalty,burst,drops,reliable:freshness(reliable,false),unreliable:freshness(unreliable,true)};
}
const results={frames:frames.length,viewerPackets:sizes.length,visibilityOrDiscontinuityFences:fences,bytes:stats(sizes),scenarios:[
 model({loss:0,baseLatency:5,jitter:2,penalty:150,burst:false}),
 model({loss:.01,baseLatency:20,jitter:12,penalty:150,burst:false}),
 model({loss:.03,baseLatency:35,jitter:30,penalty:200,burst:false}),
 model({loss:.05,baseLatency:50,jitter:30,penalty:250,burst:true}),
],limitations:'Packet arrival age, not renderer/visual latency. Application frame loss and deterministic delay model only; not a real Wi-Fi/TCP/QUIC loss test. Reliable authority may still be delayed by TCP; unconfirmed generations cannot provide usable movement. Report accepted observations across all visible players, not per-player renderer age. Fences include every visibility change and explicit authority discontinuity marker.'};
writeFileSync(out,JSON.stringify(results,null,2));console.log(JSON.stringify(results));
