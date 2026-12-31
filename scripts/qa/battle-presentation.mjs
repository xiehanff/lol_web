import {decodeObservedFrame} from './snapshotWire.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5306',out=process.env.QA_OUTPUT??'/tmp/presentation-qa-results';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const rows=[];
try{
 for(const mode of ['webgl','canvas']){
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,
    userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'});
  let latest;const errs=[];
  page.on('pageerror',e=>errs.push(String(e)));
  page.on('websocket',ws=>ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m}catch{}}));
  await page.addInitScript(()=>{
    window.__backingWrites=[];
    for(const key of ['width','height']){
      const d=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,key);
      Object.defineProperty(HTMLCanvasElement.prototype,key,{...d,set(v){
        if(this.id==='game-canvas')window.__backingWrites.push({key,old:d.get.call(this),next:v,at:performance.now()});
        d.set.call(this,v);
      }});
    }
  });
  try{
   await page.goto(root+'/?artLab=vi&renderer='+mode);
   const until=async(fn,label)=>{for(let i=0;i<500;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(mode+': '+label)};
   await until(()=>latest?.players.some(p=>p.championId==='vi'&&!p.trainingDummy&&p.level===18),'training ready');
   await page.waitForTimeout(1500);
   const before=await page.evaluate(mode=>{const c=document.querySelector('#game-canvas');const ctx=c.getContext(mode==='webgl'?'webgl':'2d');return {attributes:ctx.getContextAttributes(),writes:window.__backingWrites.length,width:c.width,height:c.height,diag:window.__presentationDiagnostics,actualPlatform:navigator.userAgentData?.platform};},mode);
   await page.evaluate(()=>{for(let i=0;i<20;i++)window.dispatchEvent(new Event('resize'));});
   await page.waitForTimeout(250);
   const unchanged=await page.evaluate(()=>({writes:window.__backingWrites.length,diag:window.__presentationDiagnostics}));
   await page.setViewportSize({width:1600,height:960});
   await until(()=>page.evaluate(()=>document.querySelector('#game-canvas').width===1600),'actual resize');
   await page.waitForTimeout(400);
   await page.mouse.move(1100,450);await page.mouse.click(1100,450,{button:'right'});await page.keyboard.press('e');
   await page.waitForTimeout(400);await page.screenshot({path:out+'/'+mode+'.png'});
   const after=await page.evaluate(()=>({writes:window.__backingWrites,diag:window.__presentationDiagnostics,width:document.querySelector('#game-canvas').width,height:document.querySelector('#game-canvas').height}));
   assert.equal(before.attributes.desynchronized,false);
   if(mode==='webgl')assert.equal(before.attributes.preserveDrawingBuffer,false);
   assert.equal(unchanged.writes,before.writes,'unchanged viewport mutated visible backing store');
   assert.equal(after.writes.length-before.writes,2,'actual viewport required extra backing buffer changes');
   assert.equal(after.diag.resize.applied,1);assert.equal(after.width,1600);assert.equal(after.height,960);
   assert.equal(errs.length,0);
   const row={mode,before,unchanged,after,errors:errs};rows.push(row);console.log(JSON.stringify(row));
  }finally{await page.close();}
 }
}finally{await browser.close();await writeFile(out+'/report.json',JSON.stringify(rows,null,2));}
