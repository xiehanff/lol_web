import {decodeObservedFrame} from './snapshotWire.mjs';
// Real shared Phaser input regression across champions and both backends.
// The rapid press/up/stop sequence intentionally has no artificial delay.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {recordScreencast} from './record-screencast.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5343';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const output=process.env.QA_OUTPUT??'logs/hero-acceptance/keyboard-event-dedupe';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const results=[];
try{
 for(const mode of ['webgl','canvas'])for(const hero of ['lux','akali','vi']){
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  let latest;const sent=[],errors=[],packets=[];let closed=0;
  await page.addInitScript(()=>{
   window.__keyDedupeQA=[];
   for(const type of ['keydown','keyup'])window.addEventListener(type,e=>window.__keyDedupeQA.push({
    type,key:e.key,code:e.code,repeat:e.repeat,time:e.timeStamp,trusted:e.isTrusted
   }),true);
  });
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('close',()=>closed++);
   ws.on('framesent',f=>{try{sent.push(JSON.parse(f.payload));}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;packets.push(m);}}catch{}});
  });
  const until=async(pred,label)=>{for(let i=0;i<600;i++){if(pred())return;await page.waitForTimeout(20);}throw Error(hero+'/'+mode+': '+label);};
  const me=()=>latest?.players.find(p=>p.championId===hero&&!p.trainingDummy);
  const path=output+'/'+mode+'-'+hero;await mkdir(path,{recursive:true});
  let record;
  try{
   await page.goto(url+'/?artLab='+hero+'&renderer='+mode);
   await until(()=>me()?.level===18&&latest.training?.dummies===3,'private room ready');
   assert.equal(await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown'),mode);
   await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();
   await until(()=>latest.training.dummies===0,'clear');
   await page.mouse.move(905,370);await page.waitForTimeout(200);
   const start=sent.length,startTick=latest.tick;await page.evaluate(()=>window.__keyDedupeQA.length=0);
   record=await recordScreencast(page,true);
   if(hero==='vi'){
    // Different native key path; preserve one charge start and one release.
    await page.keyboard.down('q');
    await until(()=>me()?.viQCharge?.active,'Vi Q charging');
    await page.waitForTimeout(180);
    await page.keyboard.up('q');await page.keyboard.press('s');
    await until(()=>sent.slice(start).some(m=>m.type==='cast_release'&&m.skill==='Q'),'Vi Q released');
   }else{
    const skills=hero==='lux'?['w','q','r','e','w','q']:['q','w','e','r','q','w'];
    for(const skill of skills){
     // Intentionally one trusted keydown/keyup and immediate stop. No wait
     // separates down/up from stop, reproducing Phaser's old queue replay.
     await page.keyboard.press(skill);await page.keyboard.press('s');
     await page.waitForTimeout(110);
    }
   }
   await page.waitForTimeout(450);
   const frames=await record.stop(path+'/frames');record=undefined;
   const keys=await page.evaluate(()=>window.__keyDedupeQA);
   const out=sent.slice(start),casts=out.filter(m=>['cast','cast_start','cast_release'].includes(m.type));
   const keydowns=keys.filter(k=>k.type==='keydown'&&k.trusted&&!k.repeat);
   const groups=Object.fromEntries(['Q','W','E','R'].map(k=>[k,{
     keydowns:keydowns.filter(e=>e.code==='Key'+k).length,
     cast:casts.filter(c=>c.skill===k&&c.type==='cast').length,
     chargeStart:casts.filter(c=>c.skill===k&&c.type==='cast_start').length,
     chargeRelease:casts.filter(c=>c.skill===k&&c.type==='cast_release').length
   }]));
   const stops={keydowns:keydowns.filter(e=>e.code==='KeyS').length,outbound:out.filter(m=>m.type==='stop').length};
   const rapidPairs=keys.filter(k=>k.type==='keyup'&&/^Key[QWER]$/.test(k.code)).map(up=>{
    const next=keys.find(k=>k.type==='keydown'&&k.code==='KeyS'&&k.time>=up.time);
    return next?next.time-up.time:null;
   }).filter(n=>n!==null);
   const row={mode,hero,status:'captured',groups,stops,rapidPairs,frames:frames.frames,overflow:frames.overflow,errors:[...errors],closed};
   await page.screenshot({path:path+'/end.png'});
   await writeFile(path+'/trace.json',JSON.stringify({row,keys,outbound:out,packets:packets.filter(p=>p.tick>=startTick)},null,2));
   assert.ok(rapidPairs.some(ms=>ms<8),'did not reproduce same-frame rapid input');
   assert.equal(stops.keydowns,stops.outbound,'duplicate stop packet');
   if(hero==='vi')assert.deepEqual(groups.Q,{keydowns:1,cast:0,chargeStart:1,chargeRelease:1});
   else{
    assert.equal(Object.values(groups).reduce((n,g)=>n+g.keydowns,0),6);
    for(const g of Object.values(groups)){assert.equal(g.cast,g.keydowns,'duplicated or missing cast');assert.equal(g.chargeStart+g.chargeRelease,0);}
   }
   assert.ok(frames.frames>=3&&!frames.overflow);assert.equal(errors.length,0);assert.equal(closed,0);
   row.status='passed';results.push(row);console.log(JSON.stringify(row));
  }catch(e){
   if(record)await record.stop(path+'/failed-frames').catch(()=>{});
   results.push({mode,hero,status:'failed',error:String(e),errors,closed});console.error(mode,hero,String(e));
  }finally{await page.close();await writeFile(output+'/report.json',JSON.stringify(results,null,2));}
 }
}finally{await browser.close();}
assert.equal(results.length,6);assert.ok(results.every(r=>r.status==='passed'),'shared keyboard regression failed');
