import {decodeObservedFrame} from './snapshotWire.mjs';
// Actual browser training W/R blade continuity, authored atlas and both backends.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {recordScreencast} from './record-screencast.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const base=process.env.QA_URL??'http://127.0.0.1:5314';
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const mode=process.env.QA_RENDERER??'webgl',fallback=process.env.QA_FALLBACK==='1';
const output=process.env.QA_OUTPUT??`logs/hero-acceptance/talon-blades/${mode}-${fallback?'fallback':'native'}`;
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const dirs=['right','downright','down','downleft','left','upleft','up','upright'];
const cases=['W','R'].flatMap(skill=>dirs.map((dir,i)=>({skill,dir,angle:i*Math.PI/4})))
  .filter(c=>!process.env.QA_SKILL||c.skill===process.env.QA_SKILL)
  .filter(c=>!process.env.QA_DIR||process.env.QA_DIR.split(',').includes(c.dir));
const reports=[];
const deltaAngle=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
const frameFor=(v)=>v==='talon_w_return'?'w-return':v==='talon_r_return'?'r-return':v.startsWith('talon_w')?'w-out':'r-out';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const spin=clock=>(clock%.4)*Math.PI*5;
const expected=(f,s,parked)=>({
  id:(parked?'z:':'p:')+s.id,frame:frameFor(s.visual),x:s.x,y:s.y-(parked?(s.visualHeight??40):0),
  angle:spin(f.spinClock),size:32,
});
/** W now returns immediately. Both phase textures are one spinning blade,
 * linked by the public previous projectile ID rather than a parked zone. */
function inspectImmediateW(frames,packets){
  const outEnds=new Map(),returns=new Map();
  const uniqueOut=new Set();
  for(const snap of packets){
    assert.ok(!snap.zones.some(z=>z.visual==='talon_w_blade'),'W produced an obsolete parked zone');
    for(const p of [...snap.projectiles,...(snap.projectileEnds??[])]){
      if(p.visual==='talon_w_out'){
        uniqueOut.add(p.id);
        if(p.endedAtTick!==undefined)outEnds.set(p.id,p);
      }
      if(p.visual==='talon_w_return'&&!returns.has(p.id))returns.set(p.id,p);
    }
  }
  assert.equal(uniqueOut.size,5);assert.equal(outEnds.size,5);assert.equal(returns.size,5);
  let maxAuthorityDelayTicks=0,maxAuthorityReturnOrigin=0;
  const paired=new Set();
  for(const r of returns.values()){
    assert.ok(r.previousProjectileId&&r.launch,'missing local immediate handoff identity');
    const end=outEnds.get(r.previousProjectileId);assert.ok(end,'return did not link actual outbound endpoint');
    assert.ok(!paired.has(end.id),'multiple returns for one outbound');
    paired.add(end.id);
    const lag=r.launch.tick-end.endedAtTick;
    maxAuthorityDelayTicks=Math.max(maxAuthorityDelayTicks,Math.abs(lag));
    maxAuthorityReturnOrigin=Math.max(maxAuthorityReturnOrigin,dist(r.launch,end));
    assert.ok(Math.abs(lag)<=1,'W return still waits at endpoint');
    assert.ok(dist(r.launch,end)<.02,'return launch shifted from authority endpoint');
  }
  const lastOut=new Map(),firstReturn=new Map(),angles=new Map();
  let maxPos=0,maxAngle=0,outboundFrames=0,returnFrames=0,draws=0,duplicate=0,missing=0;
  for(const [frameIndex,f] of frames.entries()){
    const src=f.moving.filter(p=>p.visual==='talon_w_out'||p.visual==='talon_w_return');
    assert.ok(!f.parked.some(z=>z.visual==='talon_w_blade'),'W still painted parked blade');
    const painted=f.draws.filter(d=>d.frame.startsWith('w-'));
    if(src.some(p=>p.visual==='talon_w_out'))outboundFrames++;
    if(src.some(p=>p.visual==='talon_w_return'))returnFrames++;
    draws+=painted.length;
    const matched=new Set();
    for(const d of painted){
      assert.equal(d.native,!fallback,'wrong actual render path');
      assert.ok(d.visible&&String(d.texture).includes(fallback?'atlas.png?rev=3':'talon-blades-v2:3')&&d.size===32,'not new authored circular atlas');
      const candidates=src.filter(p=>frameFor(p.visual)===d.frame&&(!d.native||d.id==='p:'+p.id)).filter(p=>!matched.has(p.id));
      const p=candidates.sort((a,b)=>dist(a,d)-dist(b,d))[0];
      assert.ok(p,'duplicate or unpaired blade paint');
      if(matched.has(p.id))duplicate++;
      matched.add(p.id);
      const e=expected(f,p,false);
      maxPos=Math.max(maxPos,dist(d,e));maxAngle=Math.max(maxAngle,deltaAngle(d.angle,e.angle));
      const v={...d,id:p.id,previousProjectileId:p.previousProjectileId,frameIndex,time:f.time,spinClock:f.spinClock};
      const set=angles.get(p.id)??new Set();set.add(Math.round(spin(f.spinClock)*1000));angles.set(p.id,set);
      if(p.visual==='talon_w_out')lastOut.set(p.id,v);
      else if(!firstReturn.has(p.id))firstReturn.set(p.id,v);
    }
    for(const p of src)if(p.visual==='talon_w_return'&&src.some(q=>q.id===p.previousProjectileId))duplicate++;
    missing+=Math.max(0,src.length-matched.size);
  }
  assert.ok(outboundFrames>4&&returnFrames>4,'missing either complete motion');
  assert.equal(lastOut.size,5);assert.equal(firstReturn.size,5);
  assert.equal(duplicate,0,'same physical W blade double-painted');
  assert.equal(missing,0,'visible W blade missing');
  assert.ok(maxPos<.02&&maxAngle<.01,'rotation shifted blade away from authority center or wrong clock');
  assert.ok([...angles.values()].every(a=>a.size>=4),'blade did not visibly spin');
  let maxHandoffFrameGap=0,maxHandoffPhaseError=0,maxDirectEntry=0,maxHandoffMs=0;
  for(const r of firstReturn.values()){
    const previous=lastOut.get(r.previousProjectileId);assert.ok(previous,'missing displayed predecessor');
    const frameGap=r.frameIndex-previous.frameIndex;
    maxHandoffFrameGap=Math.max(maxHandoffFrameGap,frameGap);
    maxHandoffPhaseError=Math.max(maxHandoffPhaseError,deltaAngle(r.angle-previous.angle,spin(r.spinClock)-spin(previous.spinClock)));
    maxHandoffMs=Math.max(maxHandoffMs,r.time-previous.time);
    const end=outEnds.get(r.previousProjectileId);
    maxDirectEntry=Math.max(maxDirectEntry,Math.hypot(r.x-end.x,r.y-(end.y-(end.visualHeight??40))));
    assert.equal(frameGap,1,'immediate return skipped an actual display frame or double painted');
  }
  assert.ok(maxHandoffPhaseError<.01,'spin jumped at return');
  assert.ok(maxDirectEntry<45,'return appeared far from exact endpoint');
  return{draws,maxPos,maxAngle,duplicate,missing,outboundFrames,returnFrames,heldKnives:0,returnedKnives:5,
    returnHandoffIds:paired.size,maxAuthorityDelayTicks,maxAuthorityReturnOrigin,maxHandoffFrameGap,maxHandoffPhaseError,maxHandoffMs,maxDirectEntry,
    minDistinctAngles:Math.min(...[...angles.values()].map(a=>a.size))};
}

function inspect(frames,skill,packets){
  const all=frames.flatMap(f=>f.draws);
  assert.ok(all.length>0,'nothing actually painted');
  assert.ok(all.every(d=>d.native===!fallback),'unexpected rendering path');
  assert.ok(all.every(d=>d.visible&&String(d.texture).includes(fallback?'atlas.png?rev=3':'talon-blades-v2:3')),'not shared circular authored texture');
  let maxPos=0,maxAngle=0,duplicate=0,phaseOverlap=0,parkedFrames=0,outboundFrames=0,returnFrames=0,missing=0;
  const kinds=new Set(),heights=new Set(),parked=new Map(),firstReturn=new Map(),lastOut=new Map(),actual=new Map();
  for(const [frameIndex,f] of frames.entries()){
    const moving=f.moving.filter(p=>p.visual?.startsWith('talon_'+skill.toLowerCase()+'_'));
    const zones=f.parked.filter(z=>z.visual==='talon_'+skill.toLowerCase()+'_blade');
    const ex=[...moving.map(p=>expected(f,p,false)),...zones.map(z=>expected(f,z,true))];
    const drawn=f.draws.filter(p=>p.frame.startsWith(skill.toLowerCase()+'-'));
    if(moving.some(p=>p.visual.endsWith('_out')))outboundFrames++;
    if(moving.some(p=>p.visual.endsWith('_return')))returnFrames++;
    if(zones.length)parkedFrames++;
    for(const p of moving)if(p.visualHeight!==undefined)heights.add(p.visualHeight);
    for(const z of zones){
      heights.add(z.visualHeight);
      const e=expected(f,z,true),old=parked.get(z.id);
      if(old){assert.ok(dist(old,e)<1e-7&&deltaAngle(old.authorityAngle,z.angle)<1e-7,'parked authority position/heading changed');old.lastTime=f.time;old.lastIndex=frameIndex;}
      else parked.set(z.id,{...e,authorityAngle:z.angle,time:f.time,lastTime:f.time,frameIndex,lastIndex:frameIndex});
    }
    for(const p of moving){
      if(p.visual.endsWith('_return')&&!firstReturn.has(p.id))firstReturn.set(p.id,{...expected(f,p,false),time:f.time,frameIndex,parkedBladeId:p.parkedBladeId});
      if(p.visual.endsWith('_out'))lastOut.set(p.id,{...expected(f,p,false),time:f.time,frameIndex});
    }
    const matched=new Set();
    for(const d of drawn){
      kinds.add(d.frame);
      const candidates=ex.filter(e=>e.frame===d.frame&&(!d.native||e.id===d.id)&&!matched.has(e.id));
      const e=candidates.sort((a,b)=>dist(a,d)-dist(b,d)||deltaAngle(a.angle,d.angle)-deltaAngle(b.angle,d.angle))[0];
      assert.ok(e,'unexpected rendered blade '+d.frame);
      maxPos=Math.max(maxPos,dist(e,d));maxAngle=Math.max(maxAngle,deltaAngle(e.angle,d.angle));
      assert.equal(d.size,e.size);
      if(matched.has(e.id))duplicate++;
      matched.add(e.id);
      const sample={angle:d.angle,clock:f.spinClock,frameIndex};
      const track=actual.get(e.id)??{first:sample,last:sample,angles:new Set()};
      track.last=sample;track.angles.add(Math.round(spin(f.spinClock)*1000));actual.set(e.id,track);
    }
    // Out/park handoff should not paint the same endpoint twice. Simultaneous
    // radial departure at caster is valid and is not a parked-phase overlap.
    for(const a of ex.filter(e=>e.id.startsWith('z:'))){
      if(ex.some(b=>b.id.startsWith('p:')&&b.frame===a.frame&&dist(a,b)<.5&&deltaAngle(a.angle,b.angle)<.01))phaseOverlap++;
      if(moving.some(p=>p.visual.endsWith('_return')&&('z:'+p.parkedBladeId===a.id||
        p.launch&&Math.hypot(p.launch.x-a.x,p.launch.y-(p.visualHeight??40)-a.y)<.5)))phaseOverlap++;
    }
    // All test blades lie in the visible camera; this checks actual draw count,
    // independently of internal pool "shown" bookkeeping.
    missing+=Math.max(0,ex.length-matched.size);
  }
  assert.ok(outboundFrames>4&&parkedFrames>2&&returnFrames>4,'missing outbound/parked/return time sequence');
  assert.deepEqual([...heights],[40],'blade visual plane changed');
  assert.equal(duplicate,0,'duplicate draw of one physical knife');
  assert.equal(phaseOverlap,0,'moving and parked knife double drawn');
  assert.equal(missing,0,'visible blade absent from actual paint');
  assert.ok(maxPos<.02&&maxAngle<.01,'texture position/shared spin differs from delayed visible source');
  assert.ok(kinds.has(skill.toLowerCase()+'-out')&&kinds.has(skill.toLowerCase()+'-return'),'return highlight absent');
  // Compare each return onset to a parked endpoint, without treating the
  // legitimate moving-target homing direction as a straight outbound ray.
  let maxReturnEntry=0,maxParkEntry=0,maxParkGap=0,maxReturnGap=0,maxParkFrameGap=0,maxReturnFrameGap=0,maxParkPhaseError=0,maxReturnPhaseError=0;
  const phaseError=(a,b)=>deltaAngle(b.angle-a.angle,spin(b.clock)-spin(a.clock));
  const authorityEnds=packets.flatMap(s=>s.projectileEnds??[]).filter(p=>p.visual==='talon_'+skill.toLowerCase()+'_out')
    .map(p=>({x:p.x,y:p.y-(p.visualHeight??40),angle:Math.atan2(p.vy,p.vx)}));
  assert.ok(authorityEnds.length>=parked.size,'missing authority endpoints');
  for(const p of firstReturn.values())if(parked.size){
    const z=parked.get(p.parkedBladeId)??[...parked.values()].sort((a,b)=>dist(a,p)-dist(b,p))[0];
    maxReturnEntry=Math.max(maxReturnEntry,dist(z,p));maxReturnGap=Math.max(maxReturnGap,p.time-z.lastTime);maxReturnFrameGap=Math.max(maxReturnFrameGap,p.frameIndex-z.lastIndex);
    maxReturnPhaseError=Math.max(maxReturnPhaseError,phaseError(actual.get(z.id).last,actual.get(p.id).first));
  }
  for(const z of parked.values()){
    maxParkEntry=Math.max(maxParkEntry,Math.min(...authorityEnds.map(p=>dist(p,z))));
    const last=[...lastOut.values()].sort((a,b)=>dist(a,z)-dist(b,z))[0];
    assert.ok(last,'parked knife never rendered outbound');
    maxParkGap=Math.max(maxParkGap,z.time-last.time);maxParkFrameGap=Math.max(maxParkFrameGap,z.frameIndex-last.frameIndex);
    maxParkPhaseError=Math.max(maxParkPhaseError,phaseError(actual.get(last.id).last,actual.get(z.id).first));
  }
  assert.ok(maxParkEntry<.02,'authority outbound end and parked center do not match');
  // One display frame can advance <=20 world for R return at 60Hz. A slower
  // runner may have a slightly wider measured interval, never a teleport.
  assert.ok(maxReturnEntry<45,'return appeared far from held blade');
    const maxRenderedFrameInterval=frames.reduce((n,f,i)=>i?Math.max(n,f.time-frames[i-1].time):n,0);
  // Chrome screenshot capture may suspend RAF entirely. Judge continuity by
  // actual adjacent render samples; report wall timing independently.
  assert.ok(maxParkFrameGap<=1&&maxReturnFrameGap<=1,'visible phase handoff left an actually rendered blank frame');
  assert.ok(maxParkPhaseError<.01&&maxReturnPhaseError<.01,'R spin jumped at phase handoff');
  const minParkedDistinctAngles=Math.min(...[...actual.entries()].filter(([id])=>id.startsWith('z:')).map(([,t])=>t.angles.size));
  assert.ok(minParkedDistinctAngles>=3,'parked R blades stopped rotating');
  return {draws:all.length,maxPos,maxAngle,duplicate,phaseOverlap,missing,outboundFrames,parkedFrames,returnFrames,
    heldKnives:parked.size,returnedKnives:firstReturn.size,maxReturnEntry,maxParkEntry,maxParkGap,maxReturnGap,maxParkFrameGap,maxReturnFrameGap,maxRenderedFrameInterval,maxParkPhaseError,maxReturnPhaseError,minParkedDistinctAngles};
}
try{
 for(const c of cases){
  const tag=c.skill+'-'+c.dir,dirPath=output+'/'+tag;await mkdir(dirPath,{recursive:true});
  const page=await browser.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:mode==='webgl'?2:1});
  let snapshot,disconnects=0;const packets=[],casts=[],errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{ws.on('close',()=>disconnects++);ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){snapshot=m;packets.push(m);}}catch{}});ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast')casts.push(m);}catch{}});});
  await page.addInitScript(()=>{window.__talonBladeQA={frames:[],current:null,camera:null};});
  const me=()=>snapshot?.players.find(p=>p.championId==='talon'&&!p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<500;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(tag+' '+label);};
  const screen=async(x,y)=>{
    const cam=await page.evaluate(()=>window.__talonBladeQA.camera);
    return{x:(x-cam.originX)*cam.zoom,y:(y-cam.originY)*cam.zoom};
  };
  let capture;
  try{
    await page.goto(base+'/?artLab=talon&renderer='+mode+(fallback?'&bladeFallback=1':''));
    await until(()=>me()?.level===18&&snapshot?.training?.dummies===3,'ready');
    await until(()=>page.evaluate(()=>!!window.__talonBladeQA.camera),'camera trace');
    const backend=await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown');
    assert.equal(backend,mode);
    await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();
    await until(()=>snapshot.training.dummies===0,'clear');
    const dx=Math.cos(c.angle),dy=Math.sin(c.angle);
    if(c.skill==='R'){
      const p=me(),pt=await screen(p.x+dx*105,p.y+dy*105);await page.mouse.click(pt.x,pt.y,{button:'right'});
      await until(()=>me()?.anim==='walk','face movement');await page.waitForTimeout(120);await page.keyboard.press('s');
      await until(()=>me()?.anim==='idle','idle');assert.ok(deltaAngle(me().facing,c.angle)<.15,'wrong radial facing');
    }
    const p=me(),target={x:p.x+dx*190,y:p.y+dy*190};
    await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();
    const place=await screen(target.x,target.y);await page.mouse.click(place.x,place.y);await page.locator('#dev-toggle').click();
    await until(()=>snapshot.training.dummies===1,'dummy');const dummy=snapshot.players.find(p=>p.trainingDummy);
    await page.evaluate(()=>{window.__talonBladeQA.frames.length=0;window.__talonBladeQA.current=null;});
    capture=await recordScreencast(page,process.env.QA_RECORD==='1');
    const pt=await screen(dummy.x,dummy.y-40);
    await page.mouse.move(pt.x,pt.y);await page.keyboard.press(c.skill.toLowerCase());
    await until(()=>packets.some(s=>s.projectiles.some(p=>p.visual==='talon_'+c.skill.toLowerCase()+'_out')),'outbound');
    await page.screenshot({path:dirPath+'/out.png'});
    if(c.skill==='R'){
      await until(()=>packets.some(s=>s.zones.some(z=>z.visual==='talon_r_blade')),'parked');
      await page.waitForTimeout(110);await page.screenshot({path:dirPath+'/parked.png'});
      await until(()=>me().skills.R.activeTimer<2.08,'R recast allowed');
      await page.keyboard.press('r');
    }
    await until(()=>packets.some(s=>s.projectiles.some(p=>p.visual==='talon_'+c.skill.toLowerCase()+'_return')),'return');
    await page.screenshot({path:dirPath+'/return.png'});
    await until(()=>!snapshot.projectiles.some(p=>p.visual?.startsWith('talon_'+c.skill.toLowerCase()+'_'))&&!snapshot.zones.some(z=>z.visual==='talon_'+c.skill.toLowerCase()+'_blade'),'return completed');
    await page.waitForTimeout(280);
    const v=await capture.stop(dirPath+'/frames');capture=undefined;
    const frames=await page.evaluate(()=>window.__talonBladeQA.frames);
    const result=c.skill==='W'?inspectImmediateW(frames,packets):inspect(frames,c.skill,packets);
    assert.equal(disconnects,0);assert.equal(errors.length,0,errors.join(';'));
    assert.ok(snapshot.players.find(p=>p.id===dummy.id).hp<dummy.hp,'actual enemy not hit');
    const expectedCount=c.skill==='W'?5:12;
    const castPackets=casts.filter(m=>m.skill===c.skill).length;
    const returnIds=new Set(packets.flatMap(s=>[...s.projectiles,...(s.projectileEnds??[])])
      .filter(p=>p.visual==='talon_'+c.skill.toLowerCase()+'_return').map(p=>p.parkedBladeId).filter(Boolean));
    if(c.skill==='R'&&process.env.QA_PARKED_ID==='1')assert.equal(returnIds.size,expectedCount,'public parked handoff id per returned blade');
    const outboundKnifeCount=new Set(packets.flatMap(s=>[...s.projectiles,...(s.projectileEnds??[])])
      .filter(p=>p.visual==='talon_'+c.skill.toLowerCase()+'_out').map(p=>p.id)).size;
    assert.equal(castPackets,c.skill==='W'?1:2,'one packet per keyboard action');
    assert.equal(outboundKnifeCount,expectedCount,'unique authority outbound blade count');
    assert.equal(result.heldKnives,c.skill==='W'?0:expectedCount,'park count');
    assert.equal(result.returnedKnives,expectedCount,'return count');
    const report={...c,mode,fallback,backend,...result,castPackets,outboundKnifeCount,returnHandoffIds:c.skill==='W'?result.returnHandoffIds:returnIds.size,damage:dummy.hp-snapshot.players.find(p=>p.id===dummy.id).hp,
      frames:v?.frames,pass:true,casts};
    await writeFile(dirPath+'/evidence.json',JSON.stringify({report,frames,packets},null,2));
    reports.push(report);console.log('PASS',JSON.stringify(report));
  }catch(e){
    const report={...c,mode,fallback,pass:false,error:String(e),errors,casts};
    reports.push(report);console.error('FAIL',JSON.stringify(report));
    await page.screenshot({path:dirPath+'/failed.png'}).catch(()=>{});
    const frames=await page.evaluate(()=>window.__talonBladeQA.frames).catch(()=>[]);await writeFile(dirPath+'/failure.json',JSON.stringify({report,frames,packets},null,2));
    await capture?.stop(dirPath+'/failed-frames').catch(()=>{});
  }finally{await page.close();await writeFile(output+'/report.json',JSON.stringify(reports,null,2));}
 }
}finally{await browser.close();}
assert.ok(reports.length&&reports.every(r=>r.pass),'Talon blade QA has failures');
