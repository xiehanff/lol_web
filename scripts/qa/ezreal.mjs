import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {decodeObservedFrame} from './snapshotWire.mjs';
import {recordScreencast} from './record-screencast.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5298';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.QA_OUTPUT??'logs/hero-acceptance/ezreal/browser';
const modes=process.env.QA_RENDERER?[process.env.QA_RENDERER]:['webgl','canvas'];
const extra=process.env.QA_EXTRA==='1', angles=extra?[44,46].map(d=>d*Math.PI/180):Array.from({length:8},(_,i)=>i*Math.PI/4);
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
await mkdir(out,{recursive:true});const reports=[];
try{
 for(const mode of modes){
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:mode==='webgl'?2:1});
  let latest,disconnects=0;const frames=[],casts=[],events=[],errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('close',()=>disconnects++);
   ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast')casts.push(m);}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;frames.push(m);}for(const e of m.effects??[])events.push(e);}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId==='ezreal'&&!p.trainingDummy);
  const dummy=()=>latest?.players.find(p=>p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<400;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(mode+': '+label);};
  const screen=async(x,y)=>{const v=await page.evaluate(()=>window.__pixelView);return{x:(x-v.originX)*v.zoom,y:(y-v.originY)*v.zoom};};
  const key=async(k,x,y)=>{const pt=await screen(x,y);await page.mouse.move(pt.x,pt.y);await page.keyboard.press(k);};
  const toggle=()=>page.locator('#dev-toggle').click();
  const clear=async()=>{await page.keyboard.press('s');await toggle();await page.locator('#dev-clear').click();await toggle();await until(()=>latest?.training?.dummies===0,'clear');};
  const place=async(x,y)=>{await toggle();await page.locator('#dev-place').click();const pt=await screen(x,y);await page.mouse.click(pt.x,pt.y);await toggle();await until(()=>dummy(),'dummy');};
  const save=async(name,result,start,recording)=>{
   const base=out+'/'+mode+'-'+name;
   const trace=await page.evaluate(()=>window.__aimTrace);
   const native=await page.evaluate(()=>window.__pixelTrace);
   const capture=recording&&await recording.stop(base+'-frames');
   await page.screenshot({path:base+'.png'});
   const row={mode,name,...result,frames:capture?.frames,nativeFrames:native.length};
   await writeFile(base+'.json',JSON.stringify({row,trace,native,events,casts,snapshots:frames.slice(start),errors}));
   reports.push(row);console.log(JSON.stringify(row));
  };
  try{
   await page.addInitScript(()=>{window.__pixelTrace=[];window.__aimTrace=[];});
   await page.goto(root+'/?artLab=ezreal&renderer='+mode);
   await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
   await until(()=>page.evaluate(()=>!!window.__pixelView),'camera');
   assert.equal(await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':'canvas'),mode);
   for(const [i,angle] of angles.entries()){
    await clear();
    const p=me(),dx=Math.cos(angle),dy=Math.sin(angle);
    await place(p.x+dx*215,p.y+dy*215);const t=dummy(),hp=t.hp,start=frames.length,startTick=latest.tick;
    await page.evaluate(()=>{window.__aimTrace.length=window.__pixelTrace.length=0;});
    const record=await recordScreencast(page,i%2===0);
    await key('w',t.x,t.y-40);
    await until(()=>dummy()?.heroMarks?.includes('ezreal'),'W mark '+i);
    await key('q',t.x,t.y-40);
    await until(()=>dummy()?.hp<hp&&!dummy()?.heroMarks?.includes('ezreal'),'WQ detonation '+i);
    const traces=await page.evaluate(()=>window.__aimTrace);
    const line=traces.flatMap(f=>f.projectiles).filter(pr=>pr.launch?.tick>=startTick-1&&(pr.visual==='ezreal_q'||pr.visual==='ezreal_w'));
    assert.ok(line.length>2,'missing actual projectile frames');
    assert.ok(await page.evaluate(()=>window.__pixelTrace.some(f=>f.frame?.startsWith('air_bullet/'))),'Q missing native 8way flight image');
    for(const pr of line)assert.ok(Math.abs((pr.world.x-p.x)*dy-(pr.world.y+40-p.y)*dx)<18,'projectile axis mismatch');
    await save('wq-'+i,{angle,hit:true,stacks:me().skills.passiveStacks,damage:hp-dummy().hp},start,record);
   }
   for(const [i,angle] of angles.entries()){
    await clear();const p=me(),dx=Math.cos(angle),dy=Math.sin(angle);
    await place(p.x+dx*245,p.y+dy*245);const t=dummy(),hp=t.hp,start=frames.length,startTick=latest.tick;
    await page.evaluate(()=>{window.__aimTrace.length=window.__pixelTrace.length=0;});
    const record=await recordScreencast(page,i%2===0);
    await key('r',t.x,t.y-40);
    await until(()=>dummy()?.hp<hp,'R hit '+i);
    const pts=(await page.evaluate(()=>window.__aimTrace)).flatMap(f=>f.projectiles).filter(pr=>pr.visual==='ezreal_r'&&pr.launch?.tick>=startTick-1);
    assert.ok(pts.length>=2,'R missing rendered trajectory');
    for(const pr of pts)assert.ok(Math.abs((pr.world.x-p.x)*dy-(pr.world.y+40-p.y)*dx)<18,'R axis mismatch');
    await save('r-'+i,{angle,hit:true,damage:hp-dummy().hp},start,record);
   }
   for(const [i,a] of (extra?[45,135,225,315].map(d=>d*Math.PI/180):[0,Math.PI/2,Math.PI,Math.PI*1.5]).entries()){
    await clear();const p=me(),dx=Math.cos(a),dy=Math.sin(a);
    // Keep repeated blinks close to center and target within 320.
    await place(p.x+dx*180,p.y+dy*180);const t=dummy(),hp=t.hp,start=frames.length,startTick=latest.tick;
    const record=await recordScreencast(page,true);
    await key('e',p.x+dx*80,p.y+dy*80);
    await until(()=>Math.hypot(me().x-p.x,me().y-p.y)>40,'E blink');
    await until(()=>dummy()?.hp<hp,'E bolt hit');
    await save('e-'+i,{angle:a,hit:true,distance:Math.hypot(me().x-p.x,me().y-p.y)},start,record);
   }
   await clear();const p=me();await place(p.x+170,p.y);const t=dummy(),hp=t.hp,start=frames.length,startTick=latest.tick;
   await key('w',t.x,t.y-40);await until(()=>dummy()?.heroMarks?.includes('ezreal'),'AA mark');
   const pt=await screen(t.x,t.y-25);
   await page.mouse.click(pt.x,pt.y,{button:'right'});
   await until(()=>dummy()?.hp<hp&&!dummy()?.heroMarks?.includes('ezreal'),'AA detonate');
   await save('aa',{hit:true,damage:hp-dummy().hp},start);
   assert.equal(disconnects,0);assert.equal(errors.length,0,errors.join('; '));
  }catch(e){
   await page.screenshot({path:out+'/'+mode+'-failed.png'});
   await writeFile(out+'/'+mode+'-failed.json',JSON.stringify({error:String(e),frames:frames.slice(-180),casts,errors}));
   throw e;
  }finally{await page.close();await writeFile(out+'/report.json',JSON.stringify(reports,null,2));}
 }
}finally{await browser.close();}
