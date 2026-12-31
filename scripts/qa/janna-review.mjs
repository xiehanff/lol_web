// Isolated real training tests for the reviewed Q wall and R recast regressions.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {decodeObservedFrame} from './snapshotWire.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5297',out=process.env.QA_OUTPUT??'logs/hero-acceptance/janna/review-fixes/browser';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const results=[];
try{
 for(const mode of ['webgl','canvas']){
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:mode==='webgl'?2:1});
  let latest;const samples=[],casts=[],ends=[],errors=[];let disconnects=0;
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('close',()=>disconnects++);
   ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast')casts.push(m);}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m?.type==='snapshot'){latest=m;samples.push(m);}for(const p of m?.projectileEnds??[])ends.push(p);}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId==='janna'&&!p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<400;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(mode+': '+label);};
  const screen=async(x,y)=>{const v=await page.evaluate(()=>window.__pixelView);return{x:(x-v.originX)*v.zoom,y:(y-v.originY)*v.zoom};};
  const key=async(k,x,y)=>{const pos=await screen(x,y);await page.mouse.move(pos.x,pos.y);await page.keyboard.press(k);};
  try{
   await page.addInitScript(()=>{window.__pixelTrace=[];});
   await page.goto(root+'/?artLab=janna&renderer='+mode);
   await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
   await until(()=>page.evaluate(()=>!!window.__pixelView),'camera');
   await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();
   await until(()=>latest.training.dummies===0,'clear');
   const p=me(),top=180;
   // First pan away from the top HUD overlay before clicking the wall.
   const mid=await screen(p.x-90,340);await page.mouse.click(mid.x,mid.y,{button:'right'});
   await until(()=>me().y<355,'approach wall');await page.keyboard.press('s');await page.waitForTimeout(180);
   const point=await screen(me().x,top+p.radius+2);
   await page.mouse.click(point.x,point.y,{button:'right'});
   await until(()=>me().y<top+34,'near top wall');await page.keyboard.press('s');await page.waitForTimeout(180);
   const before=me();assert.ok(before.y<top+36);
   await key('q',before.x+100,before.y-100);
   await until(()=>me().skills.Q.active,'Q charging');
   const zone=latest.zones.find(z=>z.visual==='janna_q_charge');assert.ok(zone);
   await page.screenshot({path:out+'/'+mode+'-wall-charge.png'});
   await key('q',before.x+100,before.y-100);
   await until(()=>ends.some(p=>p.visual==='janna_q')||samples.some(s=>s.projectileEnds?.some(p=>p.visual==='janna_q')),'wall terminal');
   const terminal=ends.find(p=>p.visual==='janna_q')??samples.flatMap(s=>s.projectileEnds??[]).find(p=>p.visual==='janna_q');
   assert.ok(Math.abs(terminal.y-top)<1,'terminal hits actual wall');
   assert.ok(Math.hypot(terminal.x-zone.x,terminal.y-zone.y)>0,'nonzero travel');
   const n=samples.length;
   await page.keyboard.press('r');await until(()=>me().skills.R.active,'first channel');
   await page.keyboard.press('s');await page.keyboard.press('r');
   await until(()=>me().skills.R.active&&casts.filter(c=>c.skill==='R').length>=2,'second channel');
   await page.waitForTimeout(650);
   assert.ok(me().skills.R.active,'new channel was cancelled');assert.equal(latest.zones.filter(z=>z.visual==='janna_r').length,1);
   assert.ok(samples.slice(n).every(s=>s.zones.filter(z=>z.visual==='janna_r').length<=1));
   await page.screenshot({path:out+'/'+mode+'-recast.png'});
   await page.keyboard.press('s');await until(()=>!me().skills.R.active,'cancel');
   assert.equal(errors.length,0);assert.equal(disconnects,0);
   const row={mode,zone:{x:zone.x,y:zone.y,angle:zone.angle},terminal:{x:terminal.x,y:terminal.y},distance:Math.hypot(terminal.x-zone.x,terminal.y-zone.y),recast:true,errors};
   results.push(row);console.log(row);
  }catch(e){await page.screenshot({path:out+'/'+mode+'-failed.png'});throw e;}
  finally{await writeFile(out+'/'+mode+'.json',JSON.stringify({results,samples:samples.slice(-240),casts,ends,errors},null,2));await page.close();}
 }
}finally{await browser.close();}
