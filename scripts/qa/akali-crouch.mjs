import {decodeObservedFrame} from './snapshotWire.mjs';
// Real browser acceptance of the crouched atlas. Requires the QA-only
// paint/pose probes of a disposable art-lab source copy, never production.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5303';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.QA_OUTPUT??'logs/akali-crouch';await mkdir(out,{recursive:true});
const mode=process.env.QA_RENDERER??'webgl';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const reports=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:mode==='webgl'?2:1});
 await page.addInitScript(()=>{window.__akaliPose=[];window.__akaliFx=[];window.__aimTrace=[];});
 let latest;const errors=[],events=[],casts=[];let closed=0;
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('websocket',ws=>{
   ws.on('close',()=>closed++);
   ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast'||m.type==='cast_release')casts.push(m);}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m;if(m.effects)events.push(...m.effects);}catch{}});
 });
 const me=()=>latest?.players.find(p=>p.championId==='akali'&&!p.trainingDummy);
 async function until(p,label){for(let j=0;j<300;j++){if(await p())return;await page.waitForTimeout(20);}throw Error(label);}
 await page.goto(root+'/?artLab=akali&renderer='+mode);
 await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
 await until(async()=>await page.evaluate(()=>window.__aimTrace.length>0),'camera');
 assert.equal(await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':'canvas'),mode);
 await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();
 await until(()=>latest.training.dummies===0,'clear');
 for(const [direction,angle] of [['down',Math.PI/2],['right',0],['up',-Math.PI/2],['left',Math.PI]]){
   await page.keyboard.press('s');await page.waitForTimeout(350);
   await page.evaluate(()=>{window.__akaliPose.length=0;window.__akaliFx.length=0;});
   const trace=await page.evaluate(()=>window.__aimTrace.at(-1));
   const x=trace.me.x+Math.cos(angle)*150*trace.zoom;
   const y=trace.me.y+Math.sin(angle)*150*trace.zoom;
   await page.mouse.move(x,y);
   const start=casts.length,begin=events.length;await page.keyboard.press('q');
   await until(()=>casts.length>start,'no Q cast');
   await until(()=>page.evaluate(()=>window.__akaliFx.some(f=>f.operations.length>0)),'no actual Q paint');
   await page.screenshot({path:out+'/'+mode+'-q-'+direction+'.png'});
   await page.waitForTimeout(550);
   const [poses,paint]=await page.evaluate(()=>[window.__akaliPose,window.__akaliFx]);
   const visible=poses.filter(p=>p.pose==='castQ'&&p.direction===direction);
   const frames=paint.filter(f=>f.operations.length>0);
   assert.ok(visible.length>0,'expected live Q cast pose '+direction);
   assert.ok(frames.length>=3,'actual Q paint');
   const tip=frames[0].operations.find(op=>op.kind==='moveTo')?.point;
   const evt=frames[0].event;
   const delta={x:tip.x-evt.x,y:tip.y-evt.y};
   const [px,py]=({down:[150,177],right:[250,139],up:[123,6],left:[14,147]})[direction];
   const expected={x:(px/256-.5)*92,y:(py/256-.91)*92+4};
   assert.ok(Math.hypot(delta.x-expected.x,delta.y-expected.y)<.01,'Q paint origin mismatch '+direction);
   const expectedArc=frames[0].operations.find(op=>op.kind==='arc');
   assert.ok(expectedArc&&expectedArc.args[2]===evt.radius,'Q range changed');
   const poseSize=visible[0].width;
   assert.ok(poseSize>90&&poseSize<94,'unexpected hero scale');
   reports.push({mode,direction,poseSize,visualOffset:delta,paintFrames:frames.length,poseFrames:visible.length,events:events.slice(begin).map(e=>e.visual),cast:casts[start]});
 }
 // Actual W smoke, target-selected R and passive-enhanced AA.
 await page.keyboard.press('s');await page.waitForTimeout(350);
 let trace=await page.evaluate(()=>window.__aimTrace.at(-1));
 await page.mouse.move(trace.me.x,trace.me.y);await page.keyboard.press('w');
 await until(()=>latest.zones.some(z=>z.visual==='akali_smoke'),'W smoke zone');
 await page.screenshot({path:out+'/'+mode+'-w.png'});
 await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();
 trace=await page.evaluate(()=>window.__aimTrace.at(-1));
 await page.mouse.click(trace.me.x+95*trace.zoom,trace.me.y);
 await page.locator('#dev-toggle').click();await until(()=>latest.training.dummies===1,'dummy placement');
 const dummy=()=>latest.players.find(p=>p.trainingDummy);
 const aim=async()=>{const p=me(),d=dummy(),camera=await page.evaluate(()=>window.__aimTrace.at(-1));
   const x=camera.me.x+(d.x-p.x)*camera.zoom,y=camera.me.y+(d.y-p.y)*camera.zoom;
   await page.mouse.move(x,y);return {x,y};};
 let pt=await aim(),oldHp=dummy().hp;await page.keyboard.press('q');
 await until(()=>dummy()?.hp<oldHp,'Q on enemy dummy');
 await until(()=>latest.zones.some(z=>z.visual==='akali_ring')||me()?.skills?.passiveActive,'passive ring');
 trace=await page.evaluate(()=>window.__aimTrace.at(-1));
 await page.mouse.click(trace.me.x-280*trace.zoom,trace.me.y,{button:'right'});
 await until(()=>me()?.skills?.passiveActive,'walk outside passive ring');
 await page.keyboard.press('s');await page.waitForTimeout(160);
 await page.screenshot({path:out+'/'+mode+'-passive-ready.png'});
 assert.ok(await page.evaluate(()=>window.__akaliPose.some(p=>p.passive&&p.col>=12)),'passive authored pose missing');
 pt=await aim();await page.mouse.click(pt.x,pt.y,{button:'right'});
 await until(()=>events.some(e=>e.visual==='akali_p_hit'),'passive attack');
 await page.screenshot({path:out+'/'+mode+'-passive-hit.png'});
 await page.keyboard.press('s');await page.waitForTimeout(180);await aim();
 await page.keyboard.press('r');await until(()=>events.some(e=>e.visual==='akali_r'),'R slash');
 await page.screenshot({path:out+'/'+mode+'-r.png'});
 reports.push({mode,scenario:'W P AA R',passivePose:true,events:events.filter(e=>e.visual?.startsWith('akali_')).map(e=>e.visual)});
 assert.equal(closed,0);assert.deepEqual(errors,[]);
 console.log(JSON.stringify(reports));
}finally{await browser.close();await writeFile(out+'/report-'+mode+'.json',JSON.stringify(reports,null,2));}
