import {createRequire} from 'node:module';
import {networkInterfaces} from 'node:os';
import {writeFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const lan=process.env.LAN_IP??Object.values(networkInterfaces()).flat().find(x=>x?.family==='IPv4'&&!x.internal&&/^192\.168\.|^10\.|^172\.(1[6-9]|2[0-9]|3[01])\./.test(x.address))?.address;
const origins=['http://127.0.0.1:59991',...(lan?['http://'+lan+':59991']:[])];
const results=[];
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try {
 for (const origin of origins) {
  const page=await browser.newPage();
  await page.route(origin+'/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><h1>transport capability only</h1>'}));
  await page.goto(origin+'/');
  const result=await page.evaluate(async ()=>{
   const caps={origin:location.origin,secure:isSecureContext,webTransport:typeof WebTransport,peer:typeof RTCPeerConnection,ua:navigator.userAgent};
   if(typeof RTCPeerConnection==='undefined')return caps;
   const a=new RTCPeerConnection({iceServers:[]}),b=new RTCPeerConnection({iceServers:[]});
   const gather=pc=>new Promise((resolve,reject)=>{
    if(pc.iceGatheringState==='complete')return resolve();
    const t=setTimeout(()=>reject(new Error('gather timeout')),5000);
    pc.addEventListener('icegatheringstatechange',()=>{if(pc.iceGatheringState==='complete'){clearTimeout(t);resolve()}});
   });
   const data=b.createDataChannel('ignore',{negotiated:true,id:9,ordered:false,maxRetransmits:0});
   data.binaryType='arraybuffer';
   const dc=a.createDataChannel('ignore',{negotiated:true,id:9,ordered:false,maxRetransmits:0});dc.binaryType='arraybuffer';
   try{
    await a.setLocalDescription(await a.createOffer());await gather(a);
    await b.setRemoteDescription(a.localDescription);
    await b.setLocalDescription(await b.createAnswer());await gather(b);
    await a.setRemoteDescription(b.localDescription);
    const waitOpen=x=>new Promise((resolve,reject)=>{
      if(x.readyState==='open')return resolve();
      const t=setTimeout(()=>reject(new Error('open timeout')),5000);x.onopen=()=>{clearTimeout(t);resolve()};
    });
    await Promise.all([waitOpen(dc),waitOpen(data)]);
    const payload=new Uint8Array(24576);payload.fill(7);
    const received=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(new Error('receive timeout')),5000);data.onmessage=e=>{clearTimeout(t);const bytes=new Uint8Array(e.data);resolve({length:bytes.length,valid:bytes.every(b=>b===7)})}});
    dc.send(payload.buffer);
    const outcome=await received;
    const stats=await a.getStats();
    const pairs=Array.from(stats.values()).filter(x=>x.type==='candidate-pair'&&x.state==='succeeded').map(x=>({nominated:x.nominated,currentRoundTripTime:x.currentRoundTripTime}));
    return {...caps,open:dc.readyState,ordered:dc.ordered,maxRetransmits:dc.maxRetransmits,maxMessageSize:a.sctp?.maxMessageSize,outcome,pairs};
   }catch(e){return {...caps,error:String(e)}}finally{a.close();b.close()}
  });
  results.push(result);console.log(JSON.stringify(result));await page.close();
 }
 }finally{await browser.close();if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(results,null,2))}
})().catch(e=>{console.error(e);process.exitCode=1});
