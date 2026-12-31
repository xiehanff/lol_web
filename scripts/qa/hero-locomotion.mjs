import {decodeObservedFrame} from './snapshotWire.mjs';
// Actual game walk-cycle and weapon continuity capture, one private art room.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {recordScreencast} from './record-screencast.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5280';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const hero=process.env.QA_HERO??'lucian',output=process.env.QA_OUTPUT??'logs/hero-acceptance/locomotion';
const width=1280,height=800,zoom=1.08;
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const results=[];
await mkdir(output,{recursive:true});
try{
 for(const mode of process.env.QA_RENDERER?[process.env.QA_RENDERER]:['webgl','canvas']){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:Number(process.env.QA_DPI??1)});
  let latest;const packets=[],errors=[],disconnects=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('close',()=>disconnects.push(performance.now()));
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;packets.push(m);if(packets.length>300)packets.shift();}}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId===hero&&!p.trainingDummy);
  const until=async(pred,label)=>{for(let i=0;i<350;i++){if(pred())return;await page.waitForTimeout(20);}throw Error(label);};
  await page.addInitScript(()=>{window.__pixelTrace=[];});
  await page.goto(root+'/?artLab='+hero+'&renderer='+mode);
  await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
  const backend=await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown');
  assert.equal(backend,mode);
  await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();
  await until(()=>latest?.training?.dummies===0,'clear dummies');
  const screen=(x,y,p)=>{
   const cx=Math.max(0,Math.min(7200-width/zoom,p.x-width/zoom/2));
   const cy=Math.max(-80,Math.min(1160-height/zoom+130,p.y-height/zoom/2+65));
   return {x:(x-cx)*zoom,y:(y-cy)*zoom};
  };
  for(const [dir,angle] of [['right',0],['down',Math.PI/2],['left',Math.PI],['up',-Math.PI/2]]){
   if(process.env.QA_DIRECTION&&dir!==process.env.QA_DIRECTION)continue;
   await page.waitForTimeout(350);
   const p=me(),startTick=latest.tick,disconnectStart=disconnects.length;
   // Prefer the actual render viewport when the disposable QA trace is installed.
   // Keep the legacy camera calculation for uninstrumented art labs.
   const actualView=await page.evaluate(()=>window.__pixelView);
   const d=220,x=p.x+Math.cos(angle)*d,y=p.y+Math.sin(angle)*d;
   const point=actualView?{x:(x-actualView.originX)*actualView.zoom,y:(y-actualView.originY)*actualView.zoom}:screen(x,y,p);
   const dirPath=output+'/'+mode+'-'+hero+'-'+dir;await mkdir(dirPath,{recursive:true});
   const capture=await recordScreencast(page,true);
   await page.mouse.click(point.x,point.y,{button:'right'});
   await until(()=>me()?.anim==='walk','walk did not begin');
   const start=performance.now();
   for(const t of [0,125,250,375,500,625,750,875,1000]){
    await page.waitForTimeout(Math.max(0,t-(performance.now()-start)));
    await page.screenshot({path:dirPath+'/'+String(t).padStart(4,'0')+'.png'});
   }
   await page.keyboard.press('s');await until(()=>me()?.anim==='idle','stop did not idle');
   await page.waitForTimeout(250);await page.screenshot({path:dirPath+'/idle.png'});
   assert.ok(await page.locator('#battle-fps').isVisible(),'invalid QA: battle HUD disappeared at idle');
   const captureResult=await capture.stop(dirPath+'/composited');
   const states=packets.filter(s=>s.tick>=startTick).map(s=>({tick:s.tick,player:s.players.find(q=>q.id===p.id)}));
   const walk=states.filter(s=>s.player?.anim==='walk'),m=me();
   assert.equal(disconnects.length,disconnectStart,'reconnected during capture');
   assert.equal(m?.id,p.id,'training player changed');
   assert.ok(walk.length>=20,'walking did not span a complete cycle');
   const actual=walk[Math.floor(walk.length/2)].player.facing;
   assert.ok(Math.abs(Math.atan2(Math.sin(actual-angle),Math.cos(actual-angle)))<.15,'wrong movement direction');
   assert.ok(Math.hypot(m.x-p.x,m.y-p.y)>65,'insufficient movement');
   assert.equal(errors.length,0,errors.join('; '));
   const report={hero,mode,backend,dir,walkSnapshots:walk.length,actual,frames:captureResult.frames,maxFrameGapMs:captureResult.maxGapMs,overflow:captureResult.overflow,status:'captured; visual review required'};
   results.push(report);await writeFile(dirPath+'/timeline.json',JSON.stringify({report,states},null,2));console.log(JSON.stringify(report));
  }
  await page.close();
 }
 if(!results.length)throw Error('No locomotion QA scenarios executed');
}finally{await browser.close();await writeFile(output+'/report.json',JSON.stringify(results,null,2));}
