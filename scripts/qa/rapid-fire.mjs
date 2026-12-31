import {decodeObservedFrame} from './snapshotWire.mjs';
// Reproducible actual-training-browser QA. Does not launch/stop live server.
// PLAYWRIGHT_MODULE may point to a preinstalled Playwright module; otherwise
// use a local playwright dependency. Run against a private loopback art lab.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {recordScreencast} from './record-screencast.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5280';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/,'private loopback only');
const output=process.env.QA_OUTPUT??'logs/hero-acceptance/rapid-fire';
if(process.env.QA_RENDERER)assert.ok(['webgl','canvas'].includes(process.env.QA_RENDERER));
if(process.env.QA_HERO)assert.ok(['lucian','missfortune'].includes(process.env.QA_HERO));
const quick=process.argv.includes('--quick');
const dims={width:1440,height:900};
const zoom=1.08;
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
await mkdir(output,{recursive:true});
const reports=[];
try{
 for(const mode of process.env.QA_RENDERER?[process.env.QA_RENDERER]:quick?['webgl']:['webgl','canvas']){
  for(const hero of process.env.QA_HERO?[process.env.QA_HERO]:['lucian','missfortune']){
   const page=await browser.newPage({viewport:dims,deviceScaleFactor:Number(process.env.QA_DPI??(mode==='webgl'?2:1))});
   const errors=[],events=[],casts=[],snapshots=[],disconnects=[];let latest;
   page.on('pageerror',e=>errors.push(String(e)));
   page.on('websocket',ws=>{
    ws.on('close',()=>disconnects.push(performance.now()));
    ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast')casts.push(m);}catch{}});
    ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){
     latest=m;snapshots.push(m);if(snapshots.length>250)snapshots.shift();
    }if(m.type==='battle_effects'||m.type==='snapshot'){for(const e of m.effects??[])if(e.visual==='missfortune_r')events.push(e);}}catch{}});
   });
   const me=()=>latest?.players.find(p=>p.championId===hero&&!p.trainingDummy);
   const until=async(pred,label)=>{for(let i=0;i<350;i++){if(pred())return;await page.waitForTimeout(20);}throw Error(hero+' '+mode+' '+label);};
   await page.addInitScript(()=>{
    const samples=[];let prev=performance.now();
    const tick=now=>{samples.push(now-prev);prev=now;if(samples.length>600)samples.shift();requestAnimationFrame(tick);};requestAnimationFrame(tick);
    Object.defineProperty(window,'__qaFrameTimes',{value:samples,configurable:false});
   });
   await page.goto(root+'/?artLab='+hero+'&renderer='+mode);
   await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
   const actualBackend=await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown');
   assert.equal(actualBackend,mode,'actual browser rendering backend');
   await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();
   await until(()=>latest?.training?.dummies===0,'clear dummies');
   await page.waitForTimeout(600);
   const screen=(x,y,p)=>{
    const cx=Math.max(0,Math.min(7200-dims.width/zoom,p.x-dims.width/zoom/2));
    const cy=Math.max(-80,Math.min(1160-dims.height/zoom+130,p.y-dims.height/zoom/2+65));
    return {x:(x-cx)*zoom,y:(y-cy)*zoom};
   };
   const angles=quick?[0]:[0,Math.PI/4,Math.PI/2,3*Math.PI/4,Math.PI,-3*Math.PI/4,-Math.PI/2,-Math.PI/4,44*Math.PI/180,46*Math.PI/180];
   const cases=angles.map((angle,i)=>({angle,dist:i%2?280:125,move:false}));
   if(!quick)cases.push({angle:0,dist:530,move:true},{angle:Math.PI,dist:hero==='lucian'?650:500,move:false},{angle:0,dist:45,target:110},{angle:0,dist:530,target:420});
   for(const [i,c] of cases.entries()){
    if(process.env.QA_CASE!==undefined&&!process.env.QA_CASE.split(',').map(Number).includes(i))continue;
    if(c.target){
     const p=me(),point=screen(p.x+c.target,p.y,p);
     await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();
     await page.mouse.click(point.x,point.y);await page.locator('#dev-toggle').click();
     await until(()=>latest?.training?.dummies===1,'place dummy');
    }
    const p=me(),before=casts.length,eventStart=events.length,snapshotStart=latest.tick,disconnectStart=disconnects.length;
    const pt=screen(p.x+Math.cos(c.angle)*c.dist,p.y+Math.sin(c.angle)*c.dist-40,p);
    await page.evaluate(()=>{window.__qaFrameTimes.length=0;});
    const capture=await recordScreencast(page,process.env.QA_RECORD==='1');
    await page.mouse.move(pt.x,pt.y);await page.keyboard.press('r');
    await until(()=>casts.length>before&&me()?.skills.R.active,'R active');
    const initial=me(),actualAngle=initial.skills.R.aimAngle;
    assert.ok(Math.abs(Math.atan2(Math.sin(actualAngle-c.angle),Math.cos(actualAngle-c.angle)))<.12,'actual browser cast direction');
    if(i===8||i===9)assert.equal(Math.abs(Math.cos(actualAngle))>=Math.abs(Math.sin(actualAngle)),i===8,'wrong atlas direction at boundary');
    const name=mode+'-'+hero+'-'+i;
    await mkdir(output+'/'+name,{recursive:true});
    let moved=false;
    const start=performance.now(),frameTimes=[];
    // Full time series, not a single representative frame.
    for(const targetTime of [0,80,180,350,650,1000,1500,2200,2900,3300]){
     await page.waitForTimeout(Math.max(0,targetTime-(performance.now()-start)));
     if(c.move&&!moved&&targetTime>=650){
      const p2=me(),move=screen(p2.x,p2.y+110,p2);
      await page.mouse.click(move.x,move.y,{button:'right'});
      if(hero==='lucian'){await page.mouse.move(move.x+60,move.y);await page.keyboard.press('e');}moved=true;
     }
     frameTimes.push(Math.round(performance.now()-start));
     await page.screenshot({path:output+'/'+name+'/'+String(targetTime).padStart(4,'0')+'.png'});
    }
    const samples=snapshots.filter(s=>s.tick>=snapshotStart).map(s=>({tick:s.tick,player:s.players.find(p=>p.id===initial.id),projectiles:s.projectiles.filter(p=>p.visual==='lucian_r'),ends:(s.projectileEnds??[]).filter(p=>p.visual==='lucian_r')}));
    const shots=new Map(),ends=new Set();
    for(const s of samples){for(const p of s.projectiles)shots.set(p.id,p);for(const p of s.ends){shots.set(p.id,p);ends.add(p.id);}}
    const waves=events.slice(eventStart);
    const frameMs=await page.evaluate(()=>[...window.__qaFrameTimes]);
    const sorted=frameMs.slice().sort((a,b)=>a-b);
    const perf={count:sorted.length,p95Ms:sorted[Math.floor(sorted.length*.95)]??0,maxMs:sorted.at(-1)??0};
    const video=await capture.stop(output+'/'+name+'/composited');
    const captureSummary=video?{frames:video.frames,durationMs:video.durationMs,maxGapMs:video.maxGapMs,overflow:video.overflow}:null;
    const report={mode,actualBackend,hero,dpi:Number(process.env.QA_DPI??(mode==='webgl'?2:1)),perf,capture:captureSummary,angle:c.angle,aim:c.dist,actualAngle,move:!!c.move,target:c.target,cast:casts[before],shots:shots.size,ends:ends.size,waves:waves.length,frameTimes,errors};
    // Preserve raw evidence even if a subsequent assertion fails.
    await writeFile(output+'/'+name+'/timeline.json',JSON.stringify({report:{...report,status:'not-verified'},samples,waves},null,2));
    assert.equal(disconnects.length,disconnectStart,'invalid QA: WebSocket disconnected during case');
    assert.equal(me()?.id,initial.id,'invalid QA: training player changed during case');
    assert.ok(samples.every(s=>s.player?.id===initial.id),'invalid QA: snapshot changed room/player');
    if(hero==='lucian'){
     assert.ok(shots.size>=20,'complete channel must emit real bullets');
     assert.ok(ends.size>=16,'flight terminal packets missing');
     for(const sample of samples)for(const p of [...sample.projectiles,...sample.ends])if(p.launch){const speed=Math.hypot(p.vx,p.vy);assert.ok(Math.abs((p.x-p.launch.x)*p.vy-(p.y-p.launch.y)*p.vx)/speed<.01,'authoritative projectile changed direction');}
     for(const p of shots.values())if(p.launch?.facing!==undefined)assert.ok(Math.abs(Math.atan2(Math.sin(p.launch.facing-actualAngle),Math.cos(p.launch.facing-actualAngle)))<.02,'authority heading changed');
     if(c.move){
      assert.ok(Math.hypot(me().x-initial.x,me().y-initial.y)>30,'movement/E scenario did not move');
      assert.ok(samples.some(s=>s.player?.dashKind==='hero_dash'),'E dash never happened');
      assert.ok(new Set([...shots.values()].map(p=>p.launch?.y)).size>1,'new gun launches did not follow moving caster');
     }
    }else if(c.move){
     assert.ok(waves.length>0&&waves.length<16,'move did not cancel channel');
     assert.ok(Math.hypot(me().x-initial.x,me().y-initial.y)>30,'cancel did not move');
    }else assert.ok(waves.length>=15,'real cone wave events missing');
    if(c.target){
     assert.ok(me().damageDealt>initial.damageDealt||latest.players.some(p=>p.trainingDummy&&p.hp<p.maxHp),'target was not hit');
     if(hero==='lucian')assert.ok([...shots.values()].some(p=>p.endedAtTick!==undefined&&p.launch&&Math.hypot(p.x-p.launch.x,p.y-p.launch.y)<c.target+30),'no early terminal');
    }
    assert.equal(errors.length,0,errors.join('; '));
    report.status='passed';reports.push(report);await writeFile(output+'/'+name+'/timeline.json',JSON.stringify({report,samples,waves},null,2));console.log(JSON.stringify(report));
    await until(()=>!me()?.skills.R.active,'R ended');
    if(c.target){await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear dummies');}

   }
   await page.close();
  }
 }
 if(!reports.length)throw new Error('No QA scenarios executed');
}finally{await browser.close();await writeFile(output+'/report.json',JSON.stringify(reports,null,2));}
