import {decodeObservedFrame} from './snapshotWire.mjs';
// Real training client and real structure damage; dummy deaths cannot trigger Jinx P.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const mode=process.env.QA_RENDERER??'webgl',root=process.env.QA_URL??'http://127.0.0.1:5306',out=process.env.QA_OUTPUT??'/tmp/jinx-passive';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
await mkdir(out,{recursive:true});
const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
await page.addInitScript(()=>{window.__aimTrace=[];window.__jinxActors=[];window.__jinxGuides=[]});
let latest;const errors=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('websocket',ws=>ws.on('framereceived',f=>{try{let m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m;}catch{}}));
const me=()=>latest?.players.find(p=>p.championId==='jinx'&&!p.trainingDummy);
const until=async(fn,label)=>{for(let i=0;i<500;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(label)};
try{
 await page.goto(root+'/?artLab=jinx&renderer='+mode);await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');
 await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear');
 const turrets=latest.structures.filter(s=>s.team==='red'&&s.kind==='turret'&&s.alive&&!s.invulnerable).sort((a,b)=>a.x-b.x),towerId=turrets[0]?.id;
 assert.ok(towerId);
 const tower=()=>latest.structures.find(s=>s.id===towerId);
 const point=async(x,y)=>{const f=await page.evaluate(()=>window.__aimTrace.at(-1));return{x:f.me.x+(x-me().x)*f.zoom,y:f.me.y+(y-me().y)*f.zoom}};
 // Approach outside turret range. No injected positions or direct gameplay calls.
 for(let i=0;i<14&&tower().x-me().x>450;i++){
   const target=await point(Math.min(tower().x-345,me().x+475),tower().y);
   await page.mouse.click(target.x,target.y,{button:'right'});await page.waitForTimeout(1400);
 }
 const start=tower().hp;
 const target=await point(tower().x,tower().y-35);await page.mouse.click(target.x,target.y,{button:'right'});
 await until(()=>tower().hp<start,'actual turret damage');
 await page.locator('#dev-toggle').click();
 for(let i=0;i<140&&tower().alive;i++){
   if(me().hp<me().maxHp*.55)await page.locator('#dev-restore').click();
   if(!me().alive)throw Error('player died attacking turret');
   await page.waitForTimeout(300);
 }
 assert.ok(!tower().alive,'turret not destroyed');await until(()=>me().skills.passiveActive,'passive proc');
 await page.screenshot({path:out+'/P-activation.png'});
 assert.ok(errors.length===0);const result={mode,towerId,towerHpBefore:start,towerHpAfter:tower().hp,passive:me().skills.passiveActive,errors};await writeFile(out+'/report.json',JSON.stringify(result,null,2));console.log(result);
}finally{await browser.close()}
