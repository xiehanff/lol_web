// Two real opposing clients, ordinary room, loopback DEV only.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {decodeObservedFrame} from './snapshotWire.mjs';
import {recordScreencast} from './record-screencast.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5305',port=Number(process.env.QA_BACKEND_PORT??3405),out=process.env.QA_OUTPUT??'logs/hero-acceptance/ezreal/interrupt';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);assert.notEqual(port,3001);
const health=await fetch('http://127.0.0.1:'+port+'/health').then(r=>r.json());
assert.ok(health.devToolsEnabled&&health.mode==='dev');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const until=async(fn,label,timeout=15000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,20));}throw Error(label);};
async function client(mode){
 const page=await browser.newPage({viewport:{width:1600,height:1000}});let id,latest,lobby;
 const frames=[],sent=[],errors=[],disconnects=[];
 await page.addInitScript(port=>{
  const WS=window.WebSocket;
  window.WebSocket=class extends WS{
   constructor(url,protocols){super(String(url).replace(/^ws:\/\/127\.0\.0\.1:3001(?=\/|$)/,`ws://127.0.0.1:${port}`),protocols);}
  };
  window.__pixelTrace=[];
 },port);
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('websocket',ws=>{
  if(new URL(ws.url()).port!==String(port))return;
  ws.on('close',()=>disconnects.push(Date.now()));
  ws.on('framesent',f=>{try{sent.push(JSON.parse(f.payload));}catch{}});
  ws.on('framereceived',f=>{try{
   const m=decodeObservedFrame(ws,f.payload);
   if(m.type==='welcome')id=m.playerId;
   if(m.type==='room_state')lobby=m.room;
   if(m.type==='snapshot'){latest=m;frames.push(m);}
  }catch(e){errors.push(String(e));}});
 });
 await page.goto(url+'/?renderer='+mode);
 await until(()=>page.locator('[data-action=create]').isEnabled(),'lobby ready');
 return {page,frames,sent,errors,disconnects,get lobby(){return lobby;},get id(){return id;},
  get latest(){return latest;},me:()=>latest?.players.find(p=>p.id===id)};
}
async function maxLevel(c){
 await c.page.locator('#dev-toggle').click();await c.page.locator('#dev-max-skills').click();
 await until(()=>c.me()?.level===18&&c.me().skills.R.rank===3,'DEV max level');
 await c.page.locator('#dev-toggle').click();
}
async function screen(c,x,y){
 const v=await c.page.evaluate(()=>window.__pixelView);
 assert.ok(v,'actual camera available');
 return {x:(x-v.originX)*v.zoom,y:(y-v.originY)*v.zoom};
}
async function travel(c,x,y){
 while(Math.hypot(c.me().x-x,c.me().y-y)>45){
  const p=c.me(),d=Math.hypot(x-p.x,y-p.y),step=Math.min(420,d);
  const tx=p.x+(x-p.x)/d*step,ty=p.y+(y-p.y)/d*step,pt=await screen(c,tx,ty);
  await c.page.mouse.click(pt.x,pt.y,{button:'right'});
  await until(()=>Math.hypot(c.me().x-tx,c.me().y-ty)<38,'actual travel to '+tx+','+ty);
 }
 await c.page.keyboard.press('s');await until(()=>c.me().anim==='idle','stop');
}
let blue,red,record;
try{
 blue=await client('webgl');red=await client('canvas');
 await blue.page.locator('[data-action=create]').click();
 await until(()=>blue.page.locator('[data-action=ready]').isVisible(),'room created');
 await red.page.locator('[data-action=join]').first().click();
 await until(()=>red.page.locator('[data-action=ready]').isVisible(),'joined');
 for(const [c,h,t] of [[blue,'ezreal','blue'],[red,'talon','red']]){
  await c.page.locator('[data-action=team][data-team='+t+']').click();
  await c.page.locator('[data-action=champion][data-champ='+h+']').click();
  await c.page.locator('[data-action=ready]').click();
 }
 await until(()=>blue.page.locator('[data-action=start]').isEnabled(),'both ready');
 await blue.page.locator('[data-action=start]').click();
 await until(()=>blue.me()&&red.me(),'battle joined');
 await Promise.all([blue.page.locator('#loading-screen').waitFor({state:'hidden'}),red.page.locator('#loading-screen').waitFor({state:'hidden'})]);
 await Promise.all([maxLevel(blue),maxLevel(red)]);
 await until(()=>blue.page.evaluate(()=>!!window.__pixelView),'camera');
 await Promise.all([travel(blue,3420,350),travel(red,3620,350)]);
 assert.ok(Math.hypot(blue.me().x-red.me().x,blue.me().y-red.me().y)<275);
 await until(()=>red.latest.players.some(p=>p.id===blue.id),'opponent visible');
 const start=blue.frames.length,otherStart=red.frames.length;
 record=await recordScreencast(blue.page,true);
 const cursor=await screen(blue,red.me().x,red.me().y-40);
 await blue.page.mouse.move(cursor.x,cursor.y);await blue.page.keyboard.press('r');
 await until(()=>blue.me().castSkill==='R'&&blue.me().animTimer>0,'R windup visible');
 const aim=await screen(red,blue.me().x,blue.me().y-40);
 await red.page.mouse.move(aim.x,aim.y);await red.page.keyboard.press('e');
 await until(()=>blue.me().statuses?.some(s=>s.kind==='silence'),'Talon E silences Ezreal');
 const interrupted=blue.me();assert.equal(interrupted.castSkill,undefined);assert.equal(interrupted.animTimer,0);
 const x=interrupted.x,pt=await screen(blue,x-160,interrupted.y);
 await blue.page.mouse.click(pt.x,pt.y,{button:'right'});
 await until(()=>blue.me().x<x-20,'movement works while only silenced');
 await blue.page.waitForTimeout(850);
 const frames=blue.frames.slice(start),opponent=red.frames.slice(otherStart);
 assert.ok(frames.some(f=>f.players.find(p=>p.id===blue.id)?.castSkill==='R'));
 for(const f of [...frames,...opponent])assert.ok(![...(f.projectiles??[]),...(f.projectileEnds??[])].some(p=>p.visual==='ezreal_r'),'interrupted R must never emit a projectile');
 const other=opponent.find(f=>f.players.some(p=>p.id===blue.id&&p.statuses?.some(s=>s.kind==='silence')));
 assert.ok(other,'opposing browser observes interrupted target');
 assert.equal(blue.errors.length+red.errors.length+blue.disconnects.length+red.disconnects.length,0);
 const capture=await record.stop(out+'/frames');record=undefined;
 await blue.page.screenshot({path:out+'/recovered.png'});await red.page.screenshot({path:out+'/opponent.png'});
 await writeFile(out+'/report.json',JSON.stringify({pass:true,frames,opponent,blueSent:blue.sent,redSent:red.sent,interrupted,capture},null,2));
 console.log('Talon E visibly interrupts Ezreal R on both clients; movement resumes, no R projectile.');
}catch(e){
 await record?.stop(out+'/failure-frames').catch(()=>{});
 await blue?.page.screenshot({path:out+'/blue-failed.png'}).catch(()=>{});await red?.page.screenshot({path:out+'/red-failed.png'}).catch(()=>{});
 await writeFile(out+'/failure.json',JSON.stringify({error:String(e),blue:blue?.me(),red:red?.me(),blueSent:blue?.sent,redSent:red?.sent,blueErrors:blue?.errors,redErrors:red?.errors},null,2));throw e;
}finally{await browser.close();}
