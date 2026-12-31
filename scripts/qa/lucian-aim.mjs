import {decodeObservedFrame} from './snapshotWire.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {recordScreencast} from './record-screencast.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5287';assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/,'private loopback only');
const output=process.env.QA_OUTPUT??'logs/hero-acceptance/lucian-aim',mode=process.env.QA_RENDERER??'webgl',browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
await mkdir(output,{recursive:true});const reports=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:mode==='webgl'?2:1});
 await page.addInitScript(()=>{window.__aimTrace=[];});
 let latest,disconnects=0;const casts=[],errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('websocket',ws=>{ws.on('close',()=>disconnects++);
 ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast')casts.push(m);}catch{}});
 ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m;}catch{}});});
 const me=()=>latest?.players.find(p=>p.championId==='lucian'&&!p.trainingDummy);
 const until=async(fn,label)=>{for(let i=0;i<300;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(label);};
 await page.goto(root+'/?artLab=lucian&renderer='+mode);
 await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');
 assert.equal(await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown'),mode);
 const clear=async()=>{await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear')};
 await clear();await page.waitForTimeout(700);
 const rect=await page.locator('#game-canvas').boundingBox();
 // Add a non-interactive marker at the actual OS pointer for screenshot review.
 await page.evaluate(()=>{const m=document.createElement('div');m.id='qa-cursor';m.style.cssText='position:fixed;width:13px;height:13px;border-radius:100%;border:2px solid magenta;transform:translate(-50%,-50%);pointer-events:none;z-index:999999';document.body.append(m);document.addEventListener('mousemove',e=>{m.style.left=e.clientX+'px';m.style.top=e.clientY+'px';});});
 const pointer=async(x,y)=>page.mouse.move(rect.x+x,rect.y+y);
 for(const dir of [-1,1])for(const d of [130,230]){
   const trace=await page.evaluate(()=>window.__aimTrace.at(-1)),ground={x:trace.me.x,y:trace.me.y+dir*d*1.08};
   await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();await page.mouse.click(rect.x+ground.x,rect.y+ground.y);await page.locator('#dev-toggle').click();
   await until(()=>latest?.training?.dummies===1,'dummy');
   const dummy=latest.players.find(p=>p.trainingDummy);
   await page.waitForTimeout(300);
   const t=await page.evaluate(()=>window.__aimTrace.at(-1));
   const pt={x:t.me.x+(dummy.x-me().x)*1.08,y:t.me.y+(dummy.y-me().y-40)*1.08};
   await pointer(pt.x,pt.y);await page.waitForTimeout(100);await page.evaluate(()=>window.__aimTrace.length=0);
   const hp=dummy.hp,before=casts.length,ws=disconnects;
   const rec=await recordScreencast(page,process.env.QA_RECORD==='1');
   await page.keyboard.press('q');await until(()=>casts.length>before,'Q cast');await until(()=>page.evaluate(()=>window.__aimTrace.some(f=>f.beams?.length)), 'Q beam');
   await page.screenshot({path:output+'/q-'+dir+'-'+d+'.png'});await page.waitForTimeout(240);
   const frames=await page.evaluate(()=>window.__aimTrace),beam=frames.flatMap(f=>f.beams??[]).find(Boolean);
   const x=beam.start.x+(beam.end.x-beam.start.x)*(pt.y-beam.start.y)/(beam.end.y-beam.start.y);
   const report={skill:'Q',dir,d,point:pt,beam,crossError:Math.abs(x-pt.x),hpBefore:hp,hpAfter:latest.players.find(p=>p.id===dummy.id)?.hp,cast:casts.at(-1),disconnects:disconnects-ws,errors};
   const video=await rec.stop(output+'/q-'+dir+'-'+d+'-frames');report.capture=video?.frames;
   reports.push(report);console.log(JSON.stringify(report));await writeFile(output+'/q-'+dir+'-'+d+'.json',JSON.stringify({report,frames},null,2));assert.ok(report.crossError<1&&report.hpAfter<report.hpBefore&&report.disconnects===0&&!errors.length,'Q missed target or visible beam axis');await clear();
 }
 for(const dir of [-1,1])for(const d of [70,180]){
   const t=await page.evaluate(()=>window.__aimTrace.at(-1)),pt={x:t.me.x,y:t.me.y+dir*d*1.08},before=casts.length,ws=disconnects;
   await pointer(pt.x,pt.y);await page.waitForTimeout(100);await page.evaluate(()=>window.__aimTrace.length=0);
   const rec=await recordScreencast(page,process.env.QA_RECORD==='1');await page.keyboard.press('r');
   await until(()=>casts.length>before&&me()?.skills.R.active,'R cast');await page.waitForTimeout(500);await page.screenshot({path:output+'/r-'+dir+'-'+d+'.png'});
   await page.waitForTimeout(2700);
   const frames=await page.evaluate(()=>window.__aimTrace),shots=new Map();let maxDeviation=0;
   for(const f of frames)for(const p of f.projectiles.filter(p=>p.visual==='lucian_r')){
     let arr=shots.get(p.id);if(!arr)shots.set(p.id,arr=[]);arr.push(p);
     const l=p.launch,speed=Math.hypot(p.velocity.x,p.velocity.y);
     if(l&&speed>0){const x=p.world.x-l.x,y=p.world.y-l.y+40;maxDeviation=Math.max(maxDeviation,Math.abs(x*p.velocity.y-y*p.velocity.x)/speed);}
   }
   const cast=casts[before],aim={x:cast.targetX,y:cast.targetY-40},crossings=[];
   for(const [id,path] of shots){
     const first=path[0],last=path.at(-1),l=first.launch;
     if(!l)continue;
     const dx=first.velocity.x,dy=first.velocity.y,from={x:l.x,y:l.y-40};
     const cross=from.x+dx*(aim.y-from.y)/dy;
     if(Number.isFinite(cross))crossings.push({id,x:cross});
     const len=Math.hypot(last.world.x-from.x,last.world.y-from.y);
     if(len>1)for(const p of path)maxDeviation=Math.max(maxDeviation,Math.abs((p.world.x-from.x)*(last.world.y-from.y)-(p.world.y-from.y)*(last.world.x-from.x))/len);
   }
   const centerError=Math.abs(crossings.reduce((s,p)=>s+p.x,0)/crossings.length-aim.x);
   const report={skill:'R',dir,d,point:pt,shots:shots.size,crossings,maxDeviation,centerError,cast,disconnects:disconnects-ws,errors};
   const video=await rec.stop(output+'/r-'+dir+'-'+d+'-frames');report.capture=video?.frames;
   reports.push(report);console.log(JSON.stringify(report));await writeFile(output+'/r-'+dir+'-'+d+'.json',JSON.stringify({report,frames},null,2));
   assert.ok(report.shots>=20&&crossings.length>=20&&maxDeviation<.01&&centerError<1&&report.disconnects===0&&!errors.length,'R path bent or center missed');
   await until(()=>!me()?.skills.R.active,'end R');
 }
 await page.close();
}finally{await browser.close();await writeFile(output+'/report.json',JSON.stringify(reports,null,2))}
