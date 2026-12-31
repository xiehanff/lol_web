import {decodeObservedFrame} from './snapshotWire.mjs';
// Real gameplay: tap and fully charged spear, normal and demon Death's Hand.
// Read-only actual Canvas paint trace + rendered sprite columns on frozen QA.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {recordScreencast} from './record-screencast.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5290',mode=process.env.QA_RENDERER??'webgl',output=process.env.QA_OUTPUT??'logs/q-muzzle/'+mode;
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const reports=[];await mkdir(output,{recursive:true});
// Independent measurements from the actual detail-atlas cells (320 or 384 px).
// Do not import the production anchor helper into the acceptance script.
const tips={
 pantheon:{size:156,col:12,grid:384,down:[191,294],right:[341,248],up:[226,94],left:[42,243]},
 swain:{size:115,col:8,down:[237,198],right:[251,186],up:[247,172],left:[55,160]},
 swainR:{size:138,col:20,down:[219,151],right:[294,124],up:[251,120],left:[31,120]}
};
const dirs=[['right',0],['down',Math.PI/2],['left',Math.PI],['up',-Math.PI/2]];
const reference=(profile,dir)=>{const [x,y]=profile[dir],grid=profile.grid??320;return{x:(x/grid-.5)*profile.size,y:(y/grid-.91)*profile.size+4};};
try{
 for(const variant of ['pantheonTap','pantheonThrow','swain','swainR']){
  if(process.env.QA_VARIANTS&&!process.env.QA_VARIANTS.split(',').includes(variant))continue;
  if(process.env.QA_VARIANT&&process.env.QA_VARIANT!==variant)continue;
  const hero=variant.startsWith('pantheon')?'pantheon':'swain',isThrow=variant==='pantheonThrow',isDemon=variant==='swainR';
  const targetVisual=isThrow?'pantheon_q_throw':hero==='pantheon'?'pantheon_q':isDemon?'swain_r_q':'swain_q',profile=tips[hero==='pantheon'?'pantheon':variant];
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:mode==='webgl'?2:1});
  await page.addInitScript(()=>{window.__instantTrace=[];window.__poseTrace=[];window.__aimTrace=[];window.__nativeQTrace=[];});
  let latest,closed=0;const errors=[],casts=[],packets=[],events=[];
  page.on('pageerror',e=>errors.push(String(e)));page.on('websocket',ws=>{
   ws.on('close',()=>closed++);
   ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast'||m.type==='cast_release')casts.push(m);}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;packets.push(m);}if(m.type==='snapshot'||m.type==='battle_effects')events.push(...(m.effects??[]));}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId===hero&&!p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<400;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(variant+' '+label);};
  await page.goto(root+'/?artLab='+hero+'&renderer='+mode);
  await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');
  assert.equal(await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':'canvas'),mode);
  await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear');
  await page.waitForTimeout(600);
  if(isDemon){await page.keyboard.press('r');await until(()=>me()?.skills.R.active,'R ready');await page.waitForTimeout(200);}
  for(const [dir,angle] of dirs){
   if(process.env.QA_DIR&&process.env.QA_DIR!==dir)continue;
   const p=me(),t=await page.evaluate(()=>window.__aimTrace.at(-1)),distance=isThrow?(dir==='up'||dir==='down'?180:350):125;
   // Both spear and Death's Hand now aim from the projected body center;
   // no cursor-distance-dependent turn from the art tip.
   const pt={x:t.me.x+Math.cos(angle)*distance*t.zoom,y:t.me.y+(Math.sin(angle)*distance-40)*t.zoom};
   const rect=await page.locator('#game-canvas').boundingBox();await page.mouse.move(rect.x+pt.x,rect.y+pt.y);
   const begin=latest.tick,castStart=casts.length,evStart=events.length;
   await page.evaluate(()=>{window.__instantTrace.length=0;window.__poseTrace.length=0;window.__aimTrace.length=0;window.__nativeQTrace.length=0;});
   const cap=await recordScreencast(page,true);
   if(isThrow){await page.keyboard.down('q');await until(()=>me()?.skills.Q.chargeRatio>=.999,'full charge');assert.equal(me().skills.Q.geometry.range,504);await page.keyboard.up('q');}
   else await page.keyboard.press('q');
   await until(()=>casts.length>castStart,'emitted cast');
   const cast=casts.at(-1);assert.ok(Math.hypot(cast.targetX-p.x-Math.cos(angle)*distance,cast.targetY-p.y-Math.sin(angle)*distance)<2,'actual pointer missed intended ground aim (HUD or camera interception)');
   if(isThrow)await until(()=>page.evaluate(v=>window.__aimTrace.some(f=>f.projectiles.some(p=>p.visual===v)),targetVisual),'projectile paint');
   else await until(()=>page.evaluate(v=>window.__instantTrace.some(f=>f.event.visual===v),targetVisual),'instant paint');
   await page.screenshot({path:output+'/'+variant+'-'+dir+'.png'});await page.waitForTimeout(isThrow?900:360);
   const trace=await page.evaluate(()=>({paint:window.__instantTrace,poses:window.__poseTrace,projectiles:window.__aimTrace,native:window.__nativeQTrace}));
   const expected=reference(profile,dir);let maxError=0,endError=0,frames=0,bolts=0,palmOffset=0,maxPaintDeviation=0,centerAngleError=0,fanAngleError=0,paintedRays=0;
   if(isThrow){
    const paths=trace.projectiles.flatMap(f=>f.projectiles.filter(p=>p.visual===targetVisual));
    assert.ok(paths.length>=3);
    const first=paths[0],launch=first.launch;assert.ok(launch);
    maxError=Math.hypot(launch.x-p.x,launch.y-p.y);
    for(const f of paths){const sp=Math.hypot(f.velocity.x,f.velocity.y);endError=Math.max(endError,Math.abs((f.world.x-launch.x)*f.velocity.y-(f.world.y-launch.y+40)*f.velocity.x)/sp);}
    const speed=Math.hypot(first.velocity.x,first.velocity.y),end={x:launch.x+first.velocity.x/speed*launch.distance,y:launch.y+first.velocity.y/speed*launch.distance};
    assert.ok(Math.abs(Math.hypot(end.x-p.x,end.y-p.y)-504)<1,'authority max range');
    frames=paths.length;bolts=1;
   }else{
    const paint=trace.paint.filter(f=>f.event.visual===targetVisual);assert.ok(paint.length>=3);
    const rays=events.slice(evStart).filter(e=>e.visual===targetVisual);bolts=rays.length;assert.equal(bolts,hero==='swain'?5:1);
    const heading=Math.atan2(cast.targetY-p.y,cast.targetX-p.x);
    const offsets=rays.map(e=>Math.atan2(Math.sin(Math.atan2(e.y2-e.y,e.x2-e.x)-heading),Math.cos(Math.atan2(e.y2-e.y,e.x2-e.x)-heading))).sort((a,b)=>a-b);
    centerAngleError=Math.abs(offsets[Math.floor(offsets.length/2)]);
    const half=hero==='swain'?26*Math.PI/180:0;
    fanAngleError=Math.max(...offsets.map((a,i)=>Math.abs(a-(offsets.length===1?0:-half+2*half*i/(offsets.length-1)))));
    paintedRays=new Set(paint.map(f=>[f.event.x2,f.event.y2].join(','))).size;
    assert.equal(paintedRays,bolts,'every authority ray must actually be painted');
    assert.ok(centerAngleError<.02&&fanAngleError<.02,'authority ray fan does not center on actual pointer');
    for(const f of paint){
     const e=f.event,dx=e.x2-e.x,dy=e.y2-e.y,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
     const origin={x:e.x,y:e.y-40};
     const lead=Math.max(0,Math.min(len-1,expected.x*ux+(expected.y+40)*uy));
     const desired={x:origin.x+ux*lead,y:origin.y+uy*lead};
     let start,end;
     if(hero==='pantheon'){
       const rect=f.operations.find(o=>o.kind==='fillRect');start=rect?.start;end=rect?.end;
     }else{
       // The lightning arc has four complete strokes. Check each of them,
       // not the first short zigzag or decorative fork afterward.
       const paths=[];let path=[];
       for(const op of f.operations){
         if(op.kind==='beginPath')path=[];
         else if(op.kind==='moveTo'||op.kind==='lineTo')path.push(op);
         else if(op.kind==='stroke'&&path.length>=10)paths.push(path);
       }
       assert.equal(paths.length,4,'all four main lightning strokes must be actually painted');
       start=paths[0][0]?.point;end=paths[0].at(-1)?.point;
       for(const path of paths){
         maxError=Math.max(maxError,Math.hypot(path[0].point.x-desired.x,path[0].point.y-desired.y));
         endError=Math.max(endError,Math.hypot(path.at(-1).point.x-e.x2,path.at(-1).point.y-(e.y2-40)));
         for(const op of path){if(op.point)maxPaintDeviation=Math.max(maxPaintDeviation,Math.abs((op.point.x-origin.x)*uy-(op.point.y-origin.y)*ux));}
       }
     }
     assert.ok(start&&end,'actual paint path absent');
     maxError=Math.max(maxError,Math.hypot(start.x-desired.x,start.y-desired.y));
     endError=Math.max(endError,Math.hypot(end.x-e.x2,end.y-(e.y2-40)));
     // Record the art palm's perpendicular offset to the *central* aimed ray
     // separately. It is neither an authority launch point nor an endpoint.
     const a=e.angle??Math.atan2(dy,dx);
     palmOffset=Math.max(palmOffset,Math.abs(expected.x*Math.sin(a)-(expected.y+40)*Math.cos(a)));
     frames++;
    }
   }
   let nativeError=0,nativeCount=0;
   if(variant==='pantheonTap'){
    for(const row of trace.native){const e=row.event,a={x:e.x,y:e.y-40},dx=e.x2-e.x,dy=e.y2-e.y;
      nativeError=Math.max(nativeError,Math.abs((row.emission.x-a.x)*dy-(row.emission.y-a.y)*dx)/Math.hypot(dx,dy));nativeCount++;}
    assert.ok(nativeCount>=5&&nativeError<=1,'native particles originate on a different line');
   }
   const poses=trace.poses.filter(x=>x.col===profile.col&&x.direction===dir);
   const result={mode,variant,dir,bolts,paintFrames:frames,matchingPoseFrames:poses.length,maxStartError:maxError,maxEndError:endError,palmOffset,maxPaintDeviation,centerAngleError,fanAngleError,paintedRays,nativeError,nativeCount,errors:[...errors],closed};
   const video=await cap.stop(output+'/'+variant+'-'+dir+'-frames');result.capture=video.frames;
   await writeFile(output+'/'+variant+'-'+dir+'.json',JSON.stringify({result,trace,events:events.slice(evStart),casts:casts.slice(castStart)},null,2));reports.push(result);console.log(JSON.stringify(result));
   assert.ok(poses.length>0,'actual Q sprite pose not used');assert.ok(maxError<=1&&endError<=1,'actual paint does not match center-ray lead or authority endpoint');
   if(hero==='swain')assert.ok(maxPaintDeviation<=9,'lightning main stroke strays from the center ray');assert.equal(errors.length,0);assert.equal(closed,0);
   await page.waitForTimeout(200);
  }
  await page.close();
 }
}finally{await browser.close();await writeFile(output+'/report.json',JSON.stringify(reports,null,2));}
