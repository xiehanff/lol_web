import {decodeObservedFrame} from './snapshotWire.mjs';
// Real control and actual Phaser/Canvas paint acceptance for Lux R and Malphite Q/R.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5296',mode=process.env.QA_RENDERER??'webgl',output=process.env.QA_OUTPUT??'logs/lux-rock/'+mode;
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
await mkdir(output,{recursive:true});const rows=[];
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const dirs=['right','down-right','down','down-left','left','up-left','up','up-right'];
const angleOf=d=>dirs.indexOf(d)*Math.PI/4;
const distanceToAxis=(p,a,b)=>Math.abs((p.x-a.x)*(b.y-a.y)-(p.y-a.y)*(b.x-a.x))/Math.hypot(b.x-a.x,b.y-a.y);
function axis(paint){
 const pairs=paint.ops.flatMap((v,i)=>v.kind==='moveTo'&&paint.ops[i+1]?.kind==='lineTo'?[[v.point,paint.ops[i+1].point]]:[]);
 return pairs.filter(([a,b])=>Math.hypot(b.x-a.x,b.y-a.y)>900).at(-1);
}
const luxCases=dirs.flatMap(dir=>[150,285].map(distance=>({hero:'lux',skill:'R',dir,distance})));
const rockCases=['right','down','left','up'].flatMap(dir=>['Q','R'].map(skill=>({hero:'malphite',skill,dir,distance:skill==='Q'?210:225})));
const cases=[...luxCases,...rockCases].filter(c=>!process.env.QA_HERO||c.hero===process.env.QA_HERO).filter(c=>!process.env.QA_DIR||process.env.QA_DIR.split(',').includes(c.dir)).filter(c=>!process.env.QA_DISTANCE||c.distance===+process.env.QA_DISTANCE).filter(c=>!process.env.QA_SKILL||c.skill===process.env.QA_SKILL);
try{
 for(const c of cases){
  const name=c.hero+'-'+c.skill+'-'+c.dir+'-'+c.distance,angle=angleOf(c.dir),dx=Math.cos(angle),dy=Math.sin(angle);
  const page=await browser.newPage({viewport:{width:1440,height:1060},deviceScaleFactor:mode==='webgl'?2:1});
  let latest,disconnected=false;const packets=[],events=[],casts=[],errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('close',()=>disconnected=true);
   ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast')casts.push(m);}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;packets.push(m);}if(m.effects)events.push(...m.effects);}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId===c.hero&&!p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<250;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(label);};
  try{
   await page.addInitScript(()=>{window.__battleFrames=[];window.__heroPaint=[];window.__beamPaint=[];window.__beamAim=[];window.__pixelTrace=[];window.__rockWake=[];});
   await page.goto(root+'/?artLab='+c.hero+'&renderer='+mode);
   await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
   await until(()=>page.evaluate(()=>window.__battleFrames.length>0),'geometry trace ready');
   const backend=await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':'canvas');assert.equal(backend,mode);
   await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await until(()=>latest.training.dummies===0,'clear');
   const p=me(),v=await page.evaluate(()=>window.__battleFrames.at(-1)),screen=(x,y)=>({x:(x-v.originX)*v.zoom,y:(y-v.originY)*v.zoom});
   const target={x:p.x+dx*c.distance,y:p.y+dy*c.distance};
   // Place the target at ground coordinates; aim at the body for Lux's beam,
   // and at the target's selectable body for Malphite Q.
   await page.locator('#dev-place').click();const ground=screen(target.x,target.y);
   await page.mouse.click(ground.x,ground.y);await page.locator('#dev-toggle').click();
   await until(()=>latest.training.dummies===1,'place actual dummy');
   const dummy=latest.players.find(p=>p.trainingDummy);assert.ok(dummy);assert.ok(Math.hypot(dummy.x-target.x,dummy.y-target.y)<5,'dummy placement did not match intended point');
   const click={x:dummy.x,y:dummy.y-(c.hero==='lux'||c.skill==='Q'?40:0)},pt=screen(click.x,click.y);
   await page.evaluate(()=>{window.__battleFrames.length=window.__heroPaint.length=window.__beamPaint.length=window.__beamAim.length=window.__pixelTrace.length=window.__rockWake.length=0;});
   if(c.hero==='lux'){
    await page.locator('[data-skill="R"]').click();await page.mouse.move(pt.x,pt.y);await page.waitForTimeout(120);
    await until(()=>page.evaluate(()=>window.__beamAim.length>0),'real R aim preview');
    await page.mouse.click(pt.x,pt.y);
    await until(()=>page.evaluate(()=>window.__beamPaint.some(p=>p.event.telegraph)),'actual warning');
    await page.screenshot({path:output+'/'+name+'-warning.png'});
    await until(()=>page.evaluate(()=>window.__beamPaint.some(p=>!p.event.telegraph)),'actual release');
    await page.screenshot({path:output+'/'+name+'-release.png'});
   }else{
    await page.mouse.move(pt.x,pt.y);await page.keyboard.press(c.skill.toLowerCase());
    if(c.skill==='Q')await until(()=>page.evaluate(()=>window.__battleFrames.some(f=>f.projectiles.some(p=>p.kind==='malphite_q'))),'real stone projectile');
    else await until(()=>page.evaluate(()=>window.__heroPaint.some(f=>f.dash==='malphite_r')),'authoritative dash');
    await page.screenshot({path:output+'/'+name+'-flight.png'});
    await until(()=>c.skill==='Q'?latest.players.find(p=>p.id===dummy.id)?.hp<dummy.hp:events.some(e=>e.kind==='malphite_r_impact'),'actual damage/landing');
    await page.screenshot({path:output+'/'+name+'-impact.png'});
    if(c.skill==='R'){await page.waitForTimeout(240);await page.screenshot({path:output+'/'+name+'-mid.png'});}
   }
   await page.waitForTimeout(c.hero==='malphite'&&c.skill==='R'?900:600);
   const trace=await page.evaluate(()=>({frames:window.__battleFrames,poses:window.__heroPaint,paint:window.__beamPaint,aim:window.__beamAim,pixels:window.__pixelTrace,wake:window.__rockWake}));
   const row={...c,name,mode,cast:casts.at(-1),hit:latest.players.find(p=>p.id===dummy.id)?.hp<dummy.hp,errors};
   assert.ok(casts.length>0&&!disconnected&&errors.length===0,'invalid browser run');
   if(c.hero==='lux'){
    const fired=trace.paint.filter(p=>!p.event.telegraph).map(axis).filter(Boolean),warnings=trace.paint.filter(p=>p.event.telegraph).map(axis).filter(Boolean);
    const aim=trace.aim.at(-1);
    const real=trace.frames.findLast(f=>f.pointer&&Math.hypot(f.pointer.x-click.x,f.pointer.y-click.y)<5)?.pointer??click;
    assert.ok(fired.length&&warnings.length,'missing actual painted center line');
    const [a,b]=fired[0];row.cursorError=distanceToAxis(real,a,b);row.warningError=distanceToAxis(real,...warnings[0]);row.previewError=distanceToAxis(real,{x:aim.x,y:aim.y},{x:aim.x+Math.cos(aim.angle)*aim.len,y:aim.y+Math.sin(aim.angle)*aim.len});row.start=a;
    const pose=trace.poses.find(p=>p.pose==='castR');assert.ok(pose);row.pose=pose;
    // Independent pixel measurement in 320px grid. Unrelated old cells are unchanged.
    const tips=JSON.parse(process.env.QA_ORB_TIPS??'{"down":[161.5,165.3],"right":[268.7,153.1],"up":[158.3,32.7],"left":[46.8,150.2]}');
    const t=tips[pose.direction];row.anchorError=Math.hypot(a.x-(pose.x+(t[0]/320-.5)*pose.width),a.y-(pose.y+(t[1]/320-.91)*pose.width+4-pose.z));
    row.paintFrames=fired.length;row.warningFrames=warnings.length;
    row.centerAxisError=distanceToAxis({x:p.x,y:p.y-40},a,b);
    row.warningAxisError=distanceToAxis({x:p.x,y:p.y-40},...warnings[0]);
   }else if(c.skill==='Q'){
    const ps=packets.flatMap(s=>[...s.projectiles,...(s.projectileEnds??[])]).filter(p=>p.kind==='malphite_q'),projectile=ps[0];
    row.speed=Math.hypot(projectile.vx,projectile.vy);row.height=projectile.visualHeight;row.launch=projectile.launch;
    row.nativeFrames=trace.pixels.filter(t=>t.cue?.effect==='rock_throw').length;
    row.actualFrames=trace.frames.filter(f=>f.projectiles.some(p=>p.kind==='malphite_q')).length;
    const pose=trace.poses.find(p=>p.pose==='castQ'),t={down:[72,157],right:[270,158],up:[268,96],left:[36,150]}[pose?.direction];
    if(pose&&projectile.launch&&t)row.anchorError=Math.hypot(projectile.launch.x-(pose.x+(t[0]/320-.5)*pose.width),projectile.launch.y-(projectile.visualHeight??40)-(pose.y+(t[1]/320-.91)*pose.width+4));
   }else{
    const impact=events.find(e=>e.kind==='malphite_r_impact');row.impact=impact;row.dashFrames=trace.poses.filter(p=>p.dash==='malphite_r'&&p.pose==='castR').length;
    row.landingPose=trace.poses.some(p=>!p.dash&&p.anim==='cast'&&p.pose==='castE');
    const cracks=trace.pixels.filter(t=>t.cue?.effect==='ground_crack');row.rocks=cracks.length;row.rockFrames=new Set(cracks.map(t=>t.frame)).size;
    row.wakeFrames=trace.wake.length;row.wakeError=trace.wake.reduce((n,t)=>Math.max(n,Math.hypot(t.x-t.body.x,t.y-(t.body.y-39-t.body.z))),0);
    row.impactError=Math.hypot(impact.x-dummy.x,impact.y-dummy.y);
    row.knockup=packets.some(s=>s.players.find(p=>p.id===dummy.id)?.ccType==='knockup');
   }
   await writeFile(output+'/'+name+'.json',JSON.stringify({row,trace,events,casts}));
   if(process.env.QA_BASELINE!=='1'){
    assert.ok(row.hit,'actual target not damaged');
    if(c.hero==='lux'){assert.ok(row.cursorError<2&&row.warningError<2&&row.previewError<2,'beam/preview does not cross real pointer');assert.ok(row.centerAxisError<.1&&row.warningAxisError<.1,'beam or warning violates authority center ray');}
    else if(c.skill==='Q'){assert.ok(Math.abs(row.speed-650)<2&&row.height===40&&row.anchorError<4&&row.nativeFrames>1,'incorrect Q speed/palm/native flight');}
    else assert.ok(row.impactError<5&&row.landingPose&&row.dashFrames>2&&row.rocks>0&&row.rockFrames>=50&&row.knockup&&row.wakeFrames>0&&row.wakeError<.01,'R dash/impact/knockup mismatch');
   }
   rows.push({...row,pass:true});console.log('PASS',JSON.stringify(row));
  }catch(error){const row={...c,name,mode,pass:false,error:String(error),errors};rows.push(row);console.error('FAIL',JSON.stringify(row));await page.screenshot({path:output+'/'+name+'-failed.png'}).catch(()=>{});}
  finally{await page.close();await writeFile(output+'/report.json',JSON.stringify(rows,null,2));}
 }
}finally{await browser.close();}
if(rows.some(r=>!r.pass))process.exitCode=1;
