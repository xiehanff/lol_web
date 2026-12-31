// Real Node/libdatachannel -> Chrome UDP interoperability, no production
// signaling, no public STUN/TURN, and no OS/network configuration changes.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {networkInterfaces} from 'node:os';
import {performance} from 'node:perf_hooks';
import {setTimeout as sleep} from 'node:timers/promises';
import nodeDataChannel from 'node-datachannel';
import {encode} from '@msgpack/msgpack';
import {MotionSender} from './motionPackets.mjs';
import {motionTrace} from './motionTrace.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const lan=process.env.LAN_IP??Object.values(networkInterfaces()).flat().find(x=>x?.family==='IPv4'&&!x.internal&&/^192\.168\.|^10\.|^172\.(1[6-9]|2[0-9]|3[01])\./.test(x.address))?.address;
if(!lan)throw Error('LAN_IP required');
const origin='http://'+lan+':59991',trace=process.argv[2],out=process.argv[3];
const states=[];
for await(const frame of motionTrace(trace)){
 if(frame.id!=='0')continue;
 states.push(frame);if(states.length>=180)break;
}
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage();
const headers={'content-type':'application/javascript'};
await page.route(origin+'/**',r=>{
 const path=new URL(r.request().url()).pathname;
 if(path==='/msgpack.js')return r.fulfill({headers,body:readFileSync(new URL('node_modules/@msgpack/msgpack/dist.umd/msgpack.min.js',import.meta.url))});
 if(path==='/motionPackets.mjs')return r.fulfill({headers,body:readFileSync(new URL('motionPackets.mjs',import.meta.url))});
 return r.fulfill({contentType:'text/html',body:'<html><script src="/msgpack.js"></script></html>'});
});
const peer=new nodeDataChannel.PeerConnection('isolated-research',{iceServers:[],bindAddress:lan,enableIceTcp:false});
const candidates=[];let dc,offer;
peer.onLocalDescription((sdp,type)=>{if(type==='offer')offer={type,sdp};});
peer.onLocalCandidate((candidate,mid)=>candidates.push({candidate,sdpMid:mid}));
async function waitFor(check,timeout=8000){const end=Date.now()+timeout;while(Date.now()<end){if(await check())return;await sleep(20);}throw Error('timeout: '+peer.state()+' '+peer.gatheringState());}
try{
 await page.goto(origin+'/');
 dc=peer.createDataChannel('motion',{unordered:true,maxRetransmits:0});
 await waitFor(()=>offer&&peer.gatheringState()==='complete');
 const answer=await page.evaluate(async ({offer,candidates,initial})=>{
  const {MotionReceiver}=await import('/motionPackets.mjs');
  const receiver=new MotionReceiver();receiver.applyAuthority(initial);
  const pc=new RTCPeerConnection({iceServers:[]});
  const report={received:[],accepted:0,stale:0,regressions:0,open:false,error:null,secure:isSecureContext,webTransport:typeof WebTransport};
  window.__rtc={pc,receiver,report};
  const incoming=[];
  pc.onicecandidate=e=>{if(e.candidate)incoming.push(e.candidate.toJSON());};
  pc.ondatachannel=e=>{
   const channel=e.channel;channel.binaryType='arraybuffer';
   report.ordered=channel.ordered;report.maxRetransmits=channel.maxRetransmits;
   channel.onopen=()=>{report.open=true;};if(channel.readyState==='open')report.open=true;
   channel.onmessage=e=>{
    try{
      const [epoch,tick,rows]=MessagePack.decode(new Uint8Array(e.data));
      report.received.push({epoch,tick,at:Date.now(),bytes:e.data.byteLength});
      const before=new Map([...receiver.rows].map(([id,row])=>[id,row.tick]));
      const n=receiver.receive([epoch,tick,rows]);if(n)report.accepted++;else report.stale++;
      for(const [id,row] of receiver.rows)if(before.has(id)&&row.tick<before.get(id))report.regressions++;
    }catch(error){report.error=String(error);}
   };
  };
  await pc.setRemoteDescription(offer);
  for(const c of candidates)await pc.addIceCandidate(c);
  await pc.setLocalDescription(await pc.createAnswer());
  if(pc.iceGatheringState!=='complete')await new Promise((resolve,reject)=>{
   const tm=setTimeout(()=>reject(Error('ICE gathering timeout')),6000);
   pc.addEventListener('icegatheringstatechange',()=>{if(pc.iceGatheringState==='complete'){clearTimeout(tm);resolve();}});
  });
  return {sdp:pc.localDescription.sdp,candidates:incoming};
 },{offer,candidates,initial:states[0].packet});
 peer.setRemoteDescription(answer.sdp,'answer');
 for(const c of answer.candidates)peer.addRemoteCandidate(c.candidate,c.sdpMid);
 await waitFor(async()=>dc.isOpen()&&await page.evaluate(()=>window.__rtc.report.open));
 const start=performance.now(),sent=[],intentionallyDropped=[];let delayed,wireStart=peer.bytesSent(),maxBuffer=0;
 for(let i=0;i<states.length;i++){
  const target=start+i*1000/30,delay=target-performance.now();if(delay>0)await sleep(delay);
  const {snapshot:s,packet,fence}=states[i];
  // Authority updates via test harness, not transport. In production these
  // belong to the reliable WebSocket; never infer visibility from UDP.
  if(i%15===0||fence)await page.evaluate(packet=>window.__rtc.receiver.applyAuthority(packet),packet);
  const bytes=encode(packet);assert.ok(bytes.byteLength<=1000);
  if(i%47===15){intentionallyDropped.push(s.tick);continue;}
  if(i%53===12){delayed={bytes,tick:s.tick};continue;}
  assert.equal(dc.sendMessageBinary(bytes),true);sent.push(s.tick);
  if(delayed){assert.equal(dc.sendMessageBinary(delayed.bytes),true);sent.push(delayed.tick);delayed=undefined;}
  maxBuffer=Math.max(maxBuffer,dc.bufferedAmount());
 }
 await sleep(500);
 const result=await page.evaluate(async()=>{
  const {pc,report,receiver}=window.__rtc;
  const stats=await pc.getStats(),pair=[...stats.values()].find(v=>v.type==='candidate-pair'&&v.nominated&&v.state==='succeeded');
  const protocol=pair?stats.get(pair.localCandidateId)?.protocol:null;
  return {...report,lastTicks:[...receiver.rows.values()].map(v=>v.tick),protocol};
 });
 assert.equal(result.error,null);assert.equal(result.regressions,0);assert.equal(result.ordered,false);assert.equal(result.maxRetransmits,0);
 assert.equal(result.protocol,'udp');assert.ok(result.received.length>=sent.length*.95);
 assert.ok(!result.received.some(r=>intentionallyDropped.includes(r.tick)));
 const traceWireBytes=peer.bytesSent()-wireStart;
 const orderedHigh=result.received.reduce((n,r)=>Math.max(n,r.tick),-1);
 assert.ok(result.lastTicks.every(t=>t<=Math.max(orderedHigh,states.at(-1).snapshot.tick)));
 // Deterministically force hide/reentry, short blink and death/respawn
 // across the actual UDP channel. Delay reliable authority intentionally
 // while datagrams are delivered; verify each step in browser state.
 const f=new MotionSender(),id='fixture';
 const frame=(tick,x,marker=0,alive=true,epoch=2,visible=true)=>
   f.observe(epoch,{tick,players:visible?[{id,x,y:10,z:0,facing:1,alive}]:[]},
     visible?{[id]:marker}:{});
 const authority=packet=>page.evaluate(packet=>window.__rtc.receiver.applyAuthority(packet),packet);
 const inspect=()=>page.evaluate(id=>{
  const {report,receiver}=window.__rtc;
  return {received:report.received.length,accepted:report.accepted,position:receiver.rows.get(id)?.position??null,
    generation:receiver.rows.get(id)?.generation??null,tick:receiver.rows.get(id)?.tick??null};
 },id);
 const outcomes=[];
 async function deliver(name,packet,expectedX,accepted){
  const before=await inspect();
  assert.equal(dc.sendMessageBinary(encode(packet)),true);
  await waitFor(async()=>(await inspect()).received>before.received);
  const after=await inspect();
  assert.equal(after.accepted-before.accepted,Number(accepted),name+' accepted');
  assert.equal(after.position?.[0]??null,expectedX,name+' position');
  outcomes.push({name,accepted,expectedX,actualX:after.position?.[0]??null,generation:after.generation,tick:after.tick});
 }
 const first=frame(1,10),old=frame(2,11);
 await authority(first.packet);
 const hidden=frame(3,0,0,true,2,false),reentry=frame(4,20),newer=frame(5,21);
 assert.ok(hidden.fence&&reentry.fence);
 await deliver('reentry datagram before reliable generation',newer.packet,10,false);
 await authority(hidden.packet);
 await deliver('old generation after hide',old.packet,null,false);
 await authority(reentry.packet);
 await deliver('old generation after reentry',old.packet,20,false);
 await deliver('confirmed reentry generation',newer.packet,21,true);
 const blink=frame(6,22,1),afterBlink=frame(7,23,1);
 assert.ok(blink.fence);
 await deliver('one-pixel blink generation before reliable fence',afterBlink.packet,21,false);
 await authority(blink.packet);
 // Artificial tick inflation demonstrates generation comparison rather
 // than only relying on the ordinary stale-tick rejection.
 await deliver('old generation with higher tick', [2,99,newer.packet[2]],22,false);
 await deliver('confirmed blink generation',afterBlink.packet,23,true);
 const dead=frame(8,23,1,false),respawn=frame(9,100,1),afterRespawn=frame(10,101,1);
 await authority(dead.packet);
 await deliver('late alive packet after death',afterBlink.packet,null,false);
 await deliver('respawn without reliable confirmation',afterRespawn.packet,null,false);
 await authority(respawn.packet);
 await deliver('confirmed respawn generation',afterRespawn.packet,101,true);
 const room=frame(1,1,0,true,3);
 await authority(room.packet);
 await deliver('late packet from prior room epoch',afterRespawn.packet,1,false);
 const fixtureFinal=await page.evaluate(()=>window.__rtc.report);
 assert.equal(fixtureFinal.error,null);assert.equal(fixtureFinal.regressions,0);
 const report={node:process.version,nativeLibrary:nodeDataChannel.getLibraryVersion(),platform:process.platform,arch:process.arch,origin,
  browserSecure:result.secure,browserWebTransport:result.webTransport,protocol:result.protocol,ordered:result.ordered,maxRetransmits:result.maxRetransmits,
  generated:states.length,visibilityOrDiscontinuityFences:states.filter(s=>s.fence).length,sent:sent.length,received:result.received.length,intentionallyDropped:intentionallyDropped.length,staleOrUnchanged:result.stale,positionTickRegressions:result.regressions,
  maximumPayloadBytes:Math.max(...result.received.map(r=>r.bytes)),maxBufferBytes:maxBuffer,nativeBytesSent:traceWireBytes,
  fenceFixture:{passed:outcomes.length,cases:outcomes},
  caveat:'Application-simulated omissions and reordered sends. Same computer, real UDP/DTLS/SCTP. Not physical Wi-Fi loss; authority applied via test harness.'};
 console.log(JSON.stringify(report));writeFileSync(out,JSON.stringify(report,null,2));
}finally{
 try{await page.evaluate(()=>window.__rtc?.pc.close());}catch{}
 dc?.close();peer.close();await browser.close();nodeDataChannel.cleanup();
}
