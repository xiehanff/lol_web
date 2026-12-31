// Private PRD integration: hold optional assets, suppress idle callbacks,
// interrupt the host during loading and stage an active-match reconnect.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {SnapshotStream} from '../../shared/network/snapshotStream.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5451',out=process.env.QA_OUTPUT??'logs/loading-review/browser';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const health=()=>fetch(url+'/health').then(r=>r.json());assert.equal((await health()).players,0);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const errors=[];
const gate=()=>{let release;const wait=new Promise(r=>release=r);return {wait,release};};
const required=gate(),details=gate(),resumeAsset=gate();
const until=async(check,label,ms=30000)=>{
 const end=Date.now()+ms;while(Date.now()<end){if(check())return;await new Promise(r=>setTimeout(r,50));}throw Error('Timeout: '+label);
};
let reloading=false;
const make=async()=>{
 const page=await browser.newPage({viewport:{width:1280,height:800}}),requests=[],sent=[],rooms=[];
 let room,guestId,joined=0,playerId,welcomeCount=0;
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/art/'))requests.push(new URL(r.url()).pathname);});
 page.on('websocket',ws=>{
  const stream=new SnapshotStream();
  ws.on('framesent',f=>{try{sent.push(JSON.parse(f.payload));}catch{}});
  ws.on('framereceived',f=>{const m=stream.receive(JSON.parse(f.payload));if(m?.type==='lobby_welcome'){guestId=m.guestId;welcomeCount++;}if(m?.type==='room_state'){room=m.room;rooms.push(m.room);}if(m?.type==='joined'){joined++;playerId=m.playerId;}});
 });
 await page.addInitScript(()=>{
  const WS=window.WebSocket;
  window.WebSocket=class extends WS{constructor(...args){super(...args);window.__qaSocket=this;}};
  const idle=window.requestIdleCallback.bind(window),queued=[];
  window.requestIdleCallback=(cb,opt)=>{queued.push([cb,opt]);return queued.length;};
  window.__qaRestoreIdle=()=>{window.requestIdleCallback=idle;for(const [cb,opt] of queued.splice(0))idle(cb,opt);};
 });
 await page.route('**/art/**/detail.webp*',async route=>{await details.wait;try{await route.continue();}catch{}});
 return {page,requests,sent,rooms,get room(){return room;},get guestId(){return guestId;},get joined(){return joined;},get welcomeCount(){return welcomeCount;},get playerId(){return playerId;}};
};
const open=async c=>{await c.page.goto(url);await c.page.locator('.status-dot.connected').waitFor();await c.page.locator('#loading-screen').waitFor({state:'hidden'});};
try{
 const host=await make(),guest=await make();
 await guest.page.route('**/art/world-units-v2/minions.webp*',async route=>{await required.wait;await route.continue();});
 await host.page.route('**/art/masteryi-v2/atlas.png*',async route=>{if(reloading)await resumeAsset.wait;await route.continue();});
 await Promise.all([open(host),open(guest)]);
 await host.page.locator('[data-action=create]').click();await until(()=>host.room?.id,'room');
 await guest.page.locator('[data-action=join]').click();await until(()=>host.room?.members.length===2,'members');
 await host.page.locator('[data-champ=masteryi]').click();
 await until(()=>host.room.members.some(m=>m.championId==='masteryi'),'Yi selection');
 await host.page.locator('[data-action=ready]').click();await guest.page.locator('[data-action=ready]').click();await until(()=>host.room.members.every(m=>m.ready),'ready');
 await host.page.locator('[data-action=start]').click();
 await until(()=>host.room?.members.find(m=>m.guestId===host.guestId)?.loaded,'host loads without idle callbacks or detail');
 const loadingId=host.room.loadingId;
 assert.equal(host.joined,0);assert.equal(guest.joined,0);
 assert.ok(host.requests.includes('/art/masteryi-v2/blade-glow.webp'),'Yi blade glow mandatory');
 assert.equal(host.requests.some(p=>p.endsWith('/detail.webp')),false);
 const since=guest.rooms.length,welcomeBefore=host.welcomeCount,ackBefore=host.sent.filter(m=>m.type==='room_loaded').length;await host.page.evaluate(()=>window.__qaSocket.close());
 await until(()=>guest.rooms.slice(since).some(r=>r?.loadingId===loadingId&&!r.members.find(m=>m.guestId===host.guestId)?.connected),'host offline preserved room');
 await until(()=>host.welcomeCount>welcomeBefore&&host.sent.filter(m=>m.type==='room_loaded').length>ackBefore&&host.room?.loadingId===loadingId&&host.room.members.find(m=>m.guestId===host.guestId)?.loaded,'host resumed same loading round and acknowledged again');
 await host.page.locator('#loading-screen').waitFor({state:'visible'});
 assert.equal((await health()).network.length,0);
 await host.page.screenshot({path:out+'/host-resumed-loading.png'});
 required.release();
 await until(()=>host.joined===1&&guest.joined===1,'simultaneous battle');
 await Promise.all([host.page.locator('#loading-screen').waitFor({state:'hidden'}),guest.page.locator('#loading-screen').waitFor({state:'hidden'})]);
 assert.ok(!host.requests.some(p=>p.endsWith('/detail.webp'))&&!guest.requests.some(p=>p.endsWith('/detail.webp')),'detail cannot delay loading barrier');
 for(const c of [host,guest])await c.page.evaluate(()=>window.__qaRestoreIdle());
 await until(()=>host.requests.some(p=>p.endsWith('/detail.webp'))&&guest.requests.some(p=>p.endsWith('/detail.webp')),'detail background starts after gameplay',10000);
 assert.equal(host.requests.filter(p=>p.endsWith('/detail.webp')).length,1,'one background request at a time');
 assert.equal(guest.requests.filter(p=>p.endsWith('/detail.webp')).length,1);
 await host.page.screenshot({path:out+'/playing-without-details.png'});
 details.release();
 const previous=host.playerId,mark=host.sent.length;
 reloading=true;await host.page.reload();
 await until(()=>host.joined===2,'server joined while local assets pending');
 await host.page.locator('#loading-screen').waitFor({state:'visible'});
 await host.page.waitForTimeout(7000);
 assert.ok(!host.sent.slice(mark).some(m=>m.type==='client_perf'),'no telemetry while reconnect assets blocked');
 assert.equal(host.playerId,previous);
 resumeAsset.release();
 await host.page.locator('#loading-screen').waitFor({state:'hidden'});
 await host.page.evaluate(()=>window.__qaRestoreIdle());
 await until(()=>host.sent.slice(mark).some(m=>m.type==='client_perf'),'telemetry after rendering',12000);
 await host.page.screenshot({path:out+'/resumed-battle.png'});
 assert.deepEqual(errors,[]);
 const report={loadingId,hostPreserved:true,idleCallbacksStalled:true,yiBladeBeforeAck:true,backgroundDetailSingle:true,
   noPerfDuringReconnect:true,resumedPlayer:previous,errors};
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{required.release();details.release();resumeAsset.release();await browser.close();}
