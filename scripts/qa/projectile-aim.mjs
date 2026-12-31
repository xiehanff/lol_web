import {decodeObservedFrame} from './snapshotWire.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const mode=process.env.QA_RENDERER??'webgl',output=process.env.QA_OUTPUT??'logs/hero-acceptance/projectile-aim';
const root=process.env.QA_URL??'http://127.0.0.1:5287';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/,'private loopback only');
assert.ok(['webgl','canvas'].includes(mode));
const cases=JSON.parse(process.env.QA_CASES??'[["lux","q","lux_q"],["lux","w","lux_w"],["blitzcrank","q","blitz_hook"],["jinx","w","jinx_w"],["jinx","r","jinx_r"],["ashe","r","ashe_r"],["morgana","q","morgana_q"],["braum","q","braum_q"],["leesin","q","leesin_q"],["leona","e","leona_e"],["lucian","w","lucian_w"],["ahri","e","ahri_e"],["ahri","q","ahri_q_out"],["akali","e","akali_e"],["swain","e","swain_e_out"],["veigar","q","veigar_q"],["pantheon","q","pantheon_q_throw"]]');
const distances=JSON.parse(process.env.QA_DISTANCES??'[70,180]'),hitTest=process.env.QA_HIT==='1';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
await mkdir(output,{recursive:true});
const reports=[];
try{
for(const [hero,key,visual] of cases){
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:mode==='webgl'?2:1});
 await page.addInitScript(()=>{window.__aimTrace=[];});
 const errors=[],casts=[];let latest,disconnects=0;
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('websocket',ws=>{
  ws.on('close',()=>disconnects++);
  ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast'||m.type==='cast_release')casts.push(m);}catch{}});
  ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m;}catch{}});
 });
 const me=()=>latest?.players.find(p=>p.championId===hero&&!p.trainingDummy);
 const until=async(fn,label)=>{for(let i=0;i<250;i++){if(await fn())return;await page.waitForTimeout(24);}throw Error(hero+' '+label);};
 await page.goto(root+'/?artLab='+hero+'&renderer='+mode);
 await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');
 assert.equal(await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown'),mode);
 await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();
 await until(()=>latest?.training?.dummies===0,'clear');
 await page.waitForTimeout(600);
 for(const dir of [-1,1])for(const d of distances){
  const trace=await page.evaluate(()=>window.__aimTrace.at(-1)); if(!trace?.me)throw Error('no trace');
  const point={x:trace.me.x,y:trace.me.y+dir*d*(trace.zoom??1.08)};
  const rect=await page.locator('#game-canvas').boundingBox();
  let dummy;
  if(hitTest){
    await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();
    await page.mouse.click(rect.x+point.x,rect.y+point.y+40*trace.zoom);
    await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===1,'dummy');
    dummy=latest.players.find(p=>p.trainingDummy);
  }
  await page.mouse.move(rect.x+point.x,rect.y+point.y);
  await page.waitForTimeout(80);
  const p=me(),before=casts.length,wsBefore=disconnects,startTick=latest.tick;
  await page.evaluate(()=>window.__aimTrace.length=0);
  if(hero==='pantheon'){await page.keyboard.down(key);await page.waitForTimeout(800);await page.keyboard.up(key);}else await page.keyboard.press(key);
  await until(()=>casts.length>before,'cast emitted');
  await until(()=>page.evaluate(({v,t})=>window.__aimTrace.some(f=>f.projectiles.some(p=>p.visual===v&&p.launch?.tick>=t-1)),{v:visual,t:startTick}),'projectile displayed');
  await page.screenshot({path:output+'/'+hero+'-'+key+'-'+dir+'-'+d+'.png'});
  await page.waitForTimeout(900);
  const frames=await page.evaluate(()=>window.__aimTrace);
  const pts=frames.flatMap(f=>f.projectiles.filter(p=>p.visual===visual&&p.launch?.tick>=startTick-1).map(p=>({...p,pointer:f.pointer,me:f.me})));
  const shot=pts[0],id=shot?.id;const path=pts.filter(p=>p.id===id);
  const cast=casts.at(-1),zoom=trace.zoom??1.08;
  const cursor={x:cast.targetX,y:cast.targetY-40};
  const first=path[0]?.world,last=path.at(-1)?.world,dx=last.x-first.x,dy=last.y-first.y,len=Math.hypot(dx,dy);
  const deviation=(q)=>Math.abs((q.x-first.x)*dy-(q.y-first.y)*dx)/len;
  const maxDeviation=Math.max(...path.map(p=>deviation(p.world)));
  // Compare in the committed world plane, not the screen after a camera
  // pan/backflip (Akali E). Convert only the measured error to CSS px.
  let cross=null;
  for(let i=1;i<path.length;i++){
   const a=path[i-1].world,b=path[i].world,y=cursor.y,t=(y-a.y)/(b.y-a.y);
   if(t>=0&&t<=1&&Number.isFinite(t)){cross={x:a.x+(b.x-a.x)*t,y};break;}
  }
  const report={hero,key,visual,mode,dir,d,point,cast,hitTest,hpBefore:dummy?.hp,hpAfter:dummy?latest.players.find(p=>p.id===dummy.id)?.hp:undefined,worldExpected:{x:p.x,y:p.y+dir*d},pointerError:Math.hypot(cast.targetX-p.x,cursor.y-(p.y+dir*d)),cross,maxDeviation,crossError:cross?Math.abs(cross.x-cast.targetX)*zoom:null,frames:path.length,launch:shot?.launch,first:path[0]?.point,last:path.at(-1)?.point,disconnect:disconnects-wsBefore,errors};
  reports.push(report);await writeFile(output+'/'+hero+'-'+key+'-'+dir+'-'+d+'.json',JSON.stringify({report,path},null,2));console.log(JSON.stringify(report));
  assert.equal(report.disconnect,0);assert.equal(errors.length,0);assert.ok(report.pointerError<1,'pointer conversion');
  if(hitTest){assert.ok(report.hpAfter<report.hpBefore,'authority did not hit the aimed body');assert.ok(deviation(cursor)<.01,'visual ray misses aimed body');}
  else {
    // At close range, coarse display timestamps may first sample beyond the cursor.
    // In that case verify the actual rendered line extension and physical launch,
    // not an invented interpolation frame.
    assert.ok(deviation(cursor)<.01,'actual rendered axis misses committed aim');
    if(report.crossError!==null)assert.ok(report.crossError<=2,'actual sampled crossing missed pointer');
    assert.ok(Math.hypot(shot.launch.x-p.x,shot.launch.y-p.y)<1,'physical origin not caster center');
  }
  assert.ok(maxDeviation<.01&&path.length>=3,'non-homing projectile bends during full flight');
  if(hitTest){await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear');await page.waitForTimeout(400);}
  await page.waitForTimeout(200);
 }
 await page.close();
}
}finally{await browser.close();await writeFile(output+'/report.json',JSON.stringify(reports,null,2));}
