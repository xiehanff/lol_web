import {decodeObservedFrame} from './snapshotWire.mjs';
// Frozen QA only: real mouse/keyboard training casts and actual sprite frame
// trace in the instrumented renderActors entry. No simulated pose selection.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {recordScreencast} from './record-screencast.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5289';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const mode=process.env.QA_RENDERER??'webgl',output=process.env.QA_OUTPUT??'logs/swain-demon/'+mode;
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const results=[];await mkdir(output,{recursive:true});
try{
 const width=1440,height=900,zoom=1.08,page=await browser.newPage({viewport:{width,height},deviceScaleFactor:mode==='webgl'?2:1});
 await page.addInitScript(()=>{window.__swainTrace=[];});
 let latest,closed=0;const errors=[],events=[],packets=[];
 page.on('pageerror',e=>errors.push(String(e)));page.on('websocket',ws=>{
  ws.on('close',()=>closed++);ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;packets.push(m);if(packets.length>2000)packets.shift();}if(m.type==='snapshot'||m.type==='battle_effects')events.push(...(m.effects??[]));}catch{}});
 });
 const me=()=>latest?.players.find(p=>p.championId==='swain'&&!p.trainingDummy);
 const until=async(fn,label)=>{for(let i=0;i<400;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(mode+' '+label);};
 const screen=(x,y,p)=>{const cx=Math.max(0,Math.min(7200-width/zoom,p.x-width/zoom/2)),cy=Math.max(-80,Math.min(1160-height/zoom+130,p.y-height/zoom/2+65));return{x:(x-cx)*zoom,y:(y-cy)*zoom};};
 const allShots=()=>packets.flatMap(s=>[...s.projectiles,...(s.projectileEnds??[])]);
 const clear=async()=>{await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear');};
 await page.goto(root+'/?artLab=swain&renderer='+mode);
 await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');
 assert.equal(await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':'canvas'),mode);
 await clear();await page.waitForTimeout(650);await page.screenshot({path:output+'/ordinary.png'});
 const dirs=[['right',0],['down',Math.PI/2],['left',Math.PI],['up',-Math.PI/2]];
 for(const [dir,angle] of dirs){
  if(process.env.QA_DIR&&process.env.QA_DIR!==dir)continue;
  const dest=output+'/'+dir;await mkdir(dest,{recursive:true});
  await page.evaluate(()=>window.__swainTrace.length=0);const begin=latest.tick,eventStart=events.length,closedAt=closed;
  const video=await recordScreencast(page,true);await page.keyboard.press('r');await until(()=>me()?.skills.R.active,'R active');
  await page.waitForTimeout(250);
  const p=me(),move=screen(p.x+Math.cos(angle)*170,p.y+Math.sin(angle)*170,p);
  await page.mouse.click(move.x,move.y,{button:'right'});await until(()=>me()?.anim==='walk','walk');
  for(let i=0;i<4;i++){await page.waitForTimeout(125);await page.screenshot({path:dest+'/hover-'+i+'.png'});}
  await page.keyboard.press('s');await until(()=>me()?.anim==='idle','idle');await page.waitForTimeout(140);await page.screenshot({path:dest+'/idle.png'});
  const pos=me(),body=screen(pos.x+Math.cos(angle)*165,pos.y+Math.sin(angle)*165,pos);
  await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();await page.mouse.click(body.x,body.y);await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===1,'dummy');
  const dummy=()=>latest.players.find(p=>p.trainingDummy);
  const point=(height=0)=>screen(dummy().x,dummy().y-height,me());let pt=point();
  const start=latest.tick;await page.mouse.click(pt.x,pt.y,{button:'right'});
  await until(()=>allShots().some(p=>p.visual==='swain_r_aa'&&(p.launch?.tick??0)>=start-1),'demon AA');
  await page.screenshot({path:dest+'/aa.png'});await page.keyboard.press('s');await page.waitForTimeout(100);
  pt=point();await page.mouse.move(pt.x,pt.y);await page.keyboard.press('q');
  await until(()=>events.slice(eventStart).some(e=>e.visual==='swain_r_q'),'demon Q');await page.screenshot({path:dest+'/q.png'});await page.waitForTimeout(220);
  pt=point();await page.mouse.move(pt.x,pt.y);await page.keyboard.press('w');
  await until(()=>events.slice(eventStart).some(e=>e.visual==='swain_w'),'demon W');await page.screenshot({path:dest+'/w.png'});await page.waitForTimeout(220);
  pt=point(40);await page.mouse.move(pt.x,pt.y);const eStart=latest.tick;await page.keyboard.press('e');
  await until(()=>allShots().some(p=>p.visual==='swain_r_e_out'&&(p.launch?.tick??0)>=eStart-1),'demon E');
  await page.screenshot({path:dest+'/e.png'});await page.waitForTimeout(300);
  const eShot=allShots().find(p=>p.visual==='swain_r_e_out'&&(p.launch?.tick??0)>=eStart-1);
  assert.equal(eShot.visualHeight,40);assert.ok(eShot.launch.fromCaster);
  if(dir!=='up'){
    await until(()=>me()?.skills.R.waitingConsume||!me()?.skills.R.active,'recast ready');
    if(me()?.skills.R.active)await page.keyboard.press('r');
  }
  await until(()=>!me()?.skills.R.active,'R ends');await page.waitForTimeout(200);await page.screenshot({path:dest+'/restored.png'});
  const trace=await page.evaluate(()=>window.__swainTrace),record=await video.stop(dest+'/composited');
  const walks=trace.filter(t=>t.active&&t.anim==='walk'&&t.direction===dir&&t.pose.startsWith('demonWalk'));
  const poses=[...new Set(trace.filter(t=>t.active).map(t=>t.pose))];
  const report={mode,dir,walkFrames:walks.length,walkCells:[...new Set(walks.map(t=>t.col))],poses,activeWidths:[...new Set(trace.filter(t=>t.active).map(t=>t.width))],normalWidths:[...new Set(trace.filter(t=>!t.active).map(t=>t.width))],aa:true,e:true,restored:trace.some(t=>!t.active&&!t.pose.startsWith('demon')&&t.time>trace.find(t=>t.active).time),frames:record.frames,errors:[...errors],disconnects:closed-closedAt};
  await writeFile(dest+'/timeline.json',JSON.stringify({report,trace,eShot,events:events.slice(eventStart)},null,2));console.log(JSON.stringify(report));results.push(report);
  assert.equal(report.walkCells.length,4,'four distinct rendered hover frames');
  for(const pose of ['demonWindup','demonAttack','demonCastQ','demonCastW','demonCastE','demonCastR'])assert.ok(poses.includes(pose),dir+' missing '+pose);
  assert.ok(report.restored&&report.activeWidths.some(w=>Math.abs(w-138)<1)&&report.normalWidths.some(w=>Math.abs(w-115)<1),'wrong display scale or restore');
  assert.equal(report.disconnects,0);assert.equal(errors.length,0);
  await clear();await page.waitForTimeout(500);
 }
 await page.close();
}finally{await browser.close();await writeFile(output+'/report.json',JSON.stringify(results,null,2));}
