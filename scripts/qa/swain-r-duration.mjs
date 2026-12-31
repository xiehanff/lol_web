import {decodeObservedFrame} from './snapshotWire.mjs';
// Actual Chrome training room R lifecycle in both renderers.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5321';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const dir=process.env.QA_OUTPUT??'logs/hero-acceptance/swain-r-duration';await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
try {
 const results=await Promise.all(['webgl','canvas'].map(async mode=>{
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  let latest;const samples=[],errors=[],events=new Map();
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>ws.on('framereceived',f=>{try{
   const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;samples.push({tick:m.tick,zone:m.zones.find(z=>z.visual==='swain_r'),player:m.players.find(p=>p.championId==='swain'&&!p.trainingDummy)});}
   for(const e of m.effects??[])events.set(e.id,e);
  }catch{}}));
  const until=async(fn,label)=>{for(let i=0;i<850;i++){if(fn())return;await page.waitForTimeout(20);}throw Error(mode+' '+label);};
  const zone=()=>latest?.zones.find(z=>z.visual==='swain_r');
  try{
   await page.goto(url+'/?artLab=swain&renderer='+mode);
   await until(()=>latest?.players.some(p=>p.championId==='swain'&&p.level===18),'training');
   await page.keyboard.press('r');await until(()=>zone(),'R began');
   assert.equal(zone().duration,12);
   await until(()=>zone()?.remaining<=3&&zone()?.remaining>0,'R alive beyond old duration');
   await page.screenshot({path:dir+'/'+mode+'-after-9s.png'});
   await until(()=>!zone(),'R expires');
   assert.equal([...events.values()].filter(e=>e.kind==='hero_area'&&e.visual==='swain_r').length,1);
   assert.equal(errors.length,0);
   await writeFile(dir+'/'+mode+'-timeline.json',JSON.stringify(samples));
   return{mode,duration:12,burstCount:1,errors};
  }finally{await page.close();}
 }));
 console.log(JSON.stringify(results));await writeFile(dir+'/report.json',JSON.stringify(results,null,2));
}finally{await browser.close();}
