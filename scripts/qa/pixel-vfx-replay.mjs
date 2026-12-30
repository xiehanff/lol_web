// Compare identical authority replay in a baseline and candidate private build.
// Run serially; a live game, other browser or video capture would affect timings.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const before=process.env.QA_BASELINE??'http://127.0.0.1:5295',after=process.env.QA_URL??'http://127.0.0.1:5294';
for(const u of [before,after])assert.match(u,/^http:\/\/127\.0\.0\.1:\d+$/);
const output=process.env.QA_OUTPUT??'logs/pixel-vfx/replay';
const w=Number(process.env.QA_WIDTH??3840),h=Number(process.env.QA_HEIGHT??2160);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const result=[];
try{
 for(const group of (process.env.QA_GROUPS??'1,2').split(',')){
  for(const [label,root] of [['baseline',before],['candidate',after]].filter(([label])=>!process.env.QA_ONLY||label===process.env.QA_ONLY)){
   const p=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});
   const errors=[];p.on('pageerror',e=>errors.push(String(e)));
   await p.goto(root+'/test/fxReplay.html?renderer=webgl&group='+group+'&w='+w+'&h='+h);
   await p.waitForFunction(()=>window.fxReplay?.ready===true,{},{timeout:60000});
   await p.waitForTimeout(600);await p.evaluate(()=>window.fxReplay.start());
   await p.waitForFunction(()=>!!window.fxReplay?.result,{},{timeout:180000});
   const report=await p.evaluate(()=>window.fxReplay.result);
   assert.equal(errors.length,0);assert.ok(report.frames>=1000);
   result.push({label,group,...report,errors});
   await writeFile(output+'/report.json',JSON.stringify(result,null,2));
   console.log(label,group,JSON.stringify(report));await p.close();
  }
 }
}finally{await browser.close();}
