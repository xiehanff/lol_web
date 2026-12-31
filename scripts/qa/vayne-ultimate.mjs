import {decodeObservedFrame} from './snapshotWire.mjs';
// Actual browser R-form, AA/E/Q and expiry verification in an isolated training room.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {recordScreencast} from './record-screencast.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5286';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const output=process.env.QA_OUTPUT??'logs/hero-acceptance/vayne-ultimate';
const width=1280,height=800,zoom=1.08;
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const results=[];
await mkdir(output,{recursive:true});
try{
 for(const mode of process.env.QA_RENDERER?[process.env.QA_RENDERER]:['webgl','canvas']){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:mode==='webgl'?2:1});
  let latest;const snapshots=[],inputs=[],errors=[],disconnects=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('close',()=>disconnects.push(Date.now()));
   ws.on('framesent',f=>{try{inputs.push(JSON.parse(f.payload));}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;snapshots.push(m);if(snapshots.length>1800)snapshots.shift();}}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId==='vayne'&&!p.trainingDummy);
  const until=async(pred,label)=>{for(let i=0;i<800;i++){if(pred())return;await page.waitForTimeout(20);}throw Error(mode+' '+label);};
  const screen=(x,y,p)=>{
   const cx=Math.max(0,Math.min(7200-width/zoom,p.x-width/zoom/2));
   const cy=Math.max(-80,Math.min(1160-height/zoom+130,p.y-height/zoom/2+65));
   return {x:(x-cx)*zoom,y:(y-cy)*zoom};
  };
  const path=output+'/'+mode;await mkdir(path,{recursive:true});
  await page.goto(root+'/?artLab=vayne&renderer='+mode);
  await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
  const backend=await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown');
  assert.equal(backend,mode);
  const clear=async()=>{await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear dummies');};
  await clear();await page.waitForTimeout(650);
  await page.screenshot({path:path+'/ordinary.png'});
  const initial=me(),tick=latest.tick;
  const positionDummy=async(angle)=>{
   await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();
   const p=me(),pt=screen(p.x+Math.cos(angle)*160,p.y+Math.sin(angle)*160,p);
   await page.mouse.click(pt.x,pt.y);await page.locator('#dev-toggle').click();
   await until(()=>latest?.training?.dummies===1,'dummy placement');
  };
  await positionDummy(0);
  const dummy=()=>latest.players.find(p=>p.trainingDummy);
  const aimDummy=async()=>{const d=dummy(),pt=screen(d.x,d.y,me());await page.mouse.move(pt.x,pt.y);return pt;};
  const shotsSince=(start,visual)=>snapshots.filter(s=>s.tick>=start).flatMap(s=>[...s.projectiles,...(s.projectileEnds??[])]).filter(p=>p.ownerId===initial.id&&p.visual===visual);
  let pt=await aimDummy(),start=latest.tick;
  await page.mouse.click(pt.x,pt.y,{button:'right'});
  await until(()=>shotsSince(start,'vayne_aa').length>0,'ordinary AA launched');
  await page.keyboard.press('s');await clear();
  const dirs=[['right',0],['down',Math.PI/2],['left',Math.PI],['up',-Math.PI/2]];
  for(const [dir,angle] of dirs){
   const dirPath=path+'/'+dir;await mkdir(dirPath,{recursive:true});
   const capture=await recordScreencast(page,true);
   const moveStart=latest.tick;
   await page.keyboard.press('r');await until(()=>me()?.vayneRRemaining>0,'R active');
   await page.waitForTimeout(450);
   const p=me(),move=screen(p.x+Math.cos(angle)*125,p.y+Math.sin(angle)*125,p);
   await page.mouse.click(move.x,move.y,{button:'right'});await until(()=>me()?.anim==='walk','walk');
   for(let i=0;i<4;i++){await page.waitForTimeout(125);await page.screenshot({path:dirPath+'/walk-'+i+'.png'});}
   await page.keyboard.press('s');await until(()=>me()?.anim==='idle','idle');
   await page.waitForTimeout(120);await page.screenshot({path:dirPath+'/idle.png'});
   await positionDummy(angle);const begin=latest.tick;
   pt=await aimDummy();await page.mouse.click(pt.x,pt.y,{button:'right'});
   await until(()=>shotsSince(begin,'vayne_r_aa').length>0,'R AA launched');
   await page.screenshot({path:dirPath+'/aa.png'});
   await aimDummy();await page.keyboard.press('e');
   await until(()=>shotsSince(begin,'vayne_r_e').length>0,'R E launched');
   await page.screenshot({path:dirPath+'/e.png'});
   await page.keyboard.press('s');await clear();
   const p2=me(),q=screen(p2.x-Math.cos(angle)*85,p2.y-Math.sin(angle)*85,p2);
   await page.mouse.move(q.x,q.y);const qStart=latest.tick;await page.keyboard.press('q');
   await until(()=>me()?.dashKind==='vayne_q'||snapshots.some(s=>s.tick>=qStart&&s.players.some(p=>p.id===initial.id&&p.dashKind==='vayne_q')),'Q dash');
   await page.screenshot({path:dirPath+'/q.png'});
   await until(()=>!me()?.dashKind&&me()?.vayneQEmpowered,'Q empowered');
   const video=await capture.stop(dirPath+'/composited');
   const shots=Object.fromEntries(['vayne_r_aa','vayne_r_e'].map(v=>[v,shotsSince(begin,v)]));
   const samples=snapshots.filter(s=>s.tick>=moveStart).map(s=>({tick:s.tick,player:s.players.find(p=>p.id===initial.id)}));
   await writeFile(dirPath+'/timeline.json',JSON.stringify({dir,angle,shots,samples,inputs,video:{frames:video.frames,durationMs:video.durationMs,maxGapMs:video.maxGapMs}},null,2));
   for(const [visual,projs] of Object.entries(shots)){
    const launch=projs.find(p=>p.launch?.facing!==undefined)?.launch;
    assert.ok(launch,visual+' launch metadata');
    assert.ok(Math.abs(Math.atan2(Math.sin(launch.facing-angle),Math.cos(launch.facing-angle)))<.35,visual+' wrong aim');
   }
   results.push({mode,dir,frames:video.frames,overflow:video.overflow,aa:shots.vayne_r_aa.length,e:shots.vayne_r_e.length,errors:[...errors]});
   console.log(mode,dir,'recorded',video.frames,'frames');
  }
  await until(()=>me()?.skills.R.active===false,'R expiry');await page.waitForTimeout(400);
  await page.screenshot({path:path+'/restored.png'});
  await positionDummy(0);pt=await aimDummy();start=latest.tick;
  await page.mouse.click(pt.x,pt.y,{button:'right'});await until(()=>shotsSince(start,'vayne_aa').length>0,'normal AA restored');
  assert.equal(disconnects.length,0,'unexpected disconnect');
  assert.equal(errors.length,0,errors.join(';'));
  results.push({mode,tick,expired:true,normalAARestored:true,backend});
  await page.close();
 }
}finally{await browser.close();await writeFile(output+'/report.json',JSON.stringify(results,null,2));}
