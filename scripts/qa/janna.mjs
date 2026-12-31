import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {decodeObservedFrame} from './snapshotWire.mjs';
import {recordScreencast} from './record-screencast.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5297';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.QA_OUTPUT??'logs/hero-acceptance/janna/browser';
const modes=process.env.QA_RENDERER?[process.env.QA_RENDERER]:['webgl','canvas'];
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
await mkdir(out,{recursive:true});
const results=[];
try{
 for(const mode of modes){
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:mode==='webgl'?2:1});
  let latest;const samples=[],casts=[],errors=[],events=[];let disconnects=0;
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('close',()=>disconnects++);
   ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast')casts.push(m);}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;samples.push(m);}for(const e of m.effects??[])events.push(e);}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId==='janna'&&!p.trainingDummy);
  const dummy=()=>latest?.players.find(p=>p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<400;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(mode+': '+label);};
  const screen=async(x,y)=>{const v=await page.evaluate(()=>window.__pixelView);return{x:(x-v.originX)*v.zoom,y:(y-v.originY)*v.zoom};};
  const key=async(k,x,y)=>{const pt=await screen(x,y);await page.mouse.move(pt.x,pt.y);await page.keyboard.press(k);};
  const toggle=()=>page.locator('#dev-toggle').click();
  const clear=async()=>{await toggle();await page.locator('#dev-clear').click();await toggle();await until(()=>latest?.training?.dummies===0,'clear');};
  const place=async(x,y)=>{await toggle();await page.locator('#dev-place').click();const pt=await screen(x,y);await page.mouse.click(pt.x,pt.y);await toggle();await until(()=>dummy(),'dummy');};
  const shot=()=>latest?.projectiles.find(p=>p.visual==='janna_q');
  const cc=(p,kind)=>p?.ccType===kind||p?.statuses?.some(s=>s.kind===kind);
  const save=async(name,row,start)=>{await page.screenshot({path:out+'/'+mode+'-'+name+'.png'});results.push({mode,name,...row});await writeFile(out+'/'+mode+'-'+name+'.json',JSON.stringify({row,samples:samples.slice(start),casts,errors}));console.log(mode,name,JSON.stringify(row));};
  try{
   await page.addInitScript(()=>{window.__pixelTrace=[];});
   await page.goto(root+'/?artLab=janna&renderer='+mode);
   await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
   await until(()=>page.evaluate(()=>!!window.__pixelView),'camera');
   await clear();
   for(let i=0;i<8;i++){
    const p=me(),a=i*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a),d=235;
    await place(p.x+dx*d,p.y+dy*d);const t=dummy(),start=samples.length;
    const recording=await recordScreencast(page,i===0||i===2);
    await key('q',t.x,t.y);await until(()=>me()?.skills.Q.active,'Q charge');
    await page.waitForTimeout(150);if(i===0)await page.screenshot({path:out+'/'+mode+'-q-charge.png'});await key('q',t.x,t.y);
    await until(()=>!!shot(),'Q tornado');
    await page.screenshot({path:out+'/'+mode+'-q-'+i+'-flight.png'});
    await until(()=>samples.slice(start).some(s=>cc(s.players.find(p=>p.id===t.id),'knockup')),'Q knockup '+i);
    const direct=casts.filter(c=>c.skill==='Q').slice(-2);
    assert.equal(direct[0].castPhase,'janna_q_charge');assert.equal(direct[1].castPhase,'janna_q_release');
    const shots=samples.slice(start).flatMap(s=>[...s.projectiles,...(s.projectileEnds??[])]).filter(pr=>pr.visual==='janna_q');
    const deviation=Math.max(...shots.map(pr=>Math.abs((pr.x-p.x)*dy-(pr.y-p.y)*dx)));
    assert.ok(deviation<15,'tornado left fixed axis '+deviation);
    await save('q-'+i,{hit:true,deviation,frames:(await recording.stop(out+'/'+mode+'-q-'+i+'-frames'))?.frames},start);
    await page.keyboard.press('s');await clear();await page.waitForTimeout(150);
   }
   // Full charge release, a selected target beyond the minimum range.
   let p=me();await place(p.x+480,p.y);let start=samples.length,t=dummy();
   await key('q',t.x,t.y);await until(()=>me()?.skills.Q.active,'full charge');
   await until(()=>!!shot(),'auto tornado');await until(()=>samples.slice(start).some(s=>cc(s.players.find(p=>p.id===t.id),'knockup')),'long Q hit');
   await save('q-full',{hit:true},start);await page.keyboard.press('s');await clear();
   p=me();await place(p.x+230,p.y);t=dummy();start=samples.length;
   await key('q',t.x,t.y);await until(()=>me()?.skills.Q.active,'moving Q charge');
   const before=me(),charge=latest.zones.find(z=>z.visual==='janna_q_charge');
   const move=await screen(before.x-100,before.y);await page.mouse.click(move.x,move.y,{button:'right'});
   await until(()=>me().x<before.x-25,'movement while charging');
   await key('q',me().x-100,me().y);await until(()=>!!shot(),'moving Q release');
   const movingShot=shot();assert.ok(Math.abs(movingShot.launch.x-charge.x)<2);assert.ok(movingShot.vx>0);
   await until(()=>samples.slice(start).some(s=>cc(s.players.find(p=>p.id===t.id),'knockup')),'moving Q hit');
   await save('q-moving',{hit:true,origin:charge.x,releaseX:me().x},start);await page.keyboard.press('s');await clear();
   p=me();await place(p.x+160,p.y);t=dummy();start=samples.length;
   await key('w',t.x,t.y-28);await until(()=>dummy()?.statuses?.some(s=>s.kind==='slow'),'W slow');
   await save('w',{hit:true},start);
   await page.keyboard.press('s');start=samples.length;
   await key('e',p.x-100,p.y-90);await until(()=>me()?.shield>0||me()?.statuses?.some(s=>s.kind==='shield'),'E self shield');
   await save('e',{hp:me().hp},start);
   start=samples.length;await key('r',p.x,p.y);
   await until(()=>me()?.skills.R.active,'R channel');await until(()=>cc(dummy(),'knockback'),'R knockback');
   await page.waitForTimeout(350);await save('r',{active:true},start);
   await page.keyboard.press('s');await until(()=>!me()?.skills.R.active,'R cancelled');
   await page.waitForTimeout(350);assert.ok(!latest.zones.some(z=>z.visual==='janna_r'));
   await clear();p=me();await place(p.x+145,p.y);t=dummy();start=samples.length;
   const pt=await screen(t.x,t.y-26),hp=t.hp;await page.mouse.click(pt.x,pt.y,{button:'right'});
   await until(()=>dummy()?.hp<hp,'normal AA');
   assert.ok(samples.slice(start).some(s=>s.projectiles.some(p=>p.visual==='janna_aa')),'AA missile');
   await save('aa',{hit:true,damage:hp-dummy().hp},start);await page.keyboard.press('s');
   assert.equal(disconnects,0);assert.equal(errors.length,0,errors.join('; '));
  }catch(e){
   await page.screenshot({path:out+'/'+mode+'-failed.png'});
   await writeFile(out+'/'+mode+'-failed.json',JSON.stringify({error:String(e),samples:samples.slice(-240),casts,errors}));throw e;
  }finally{
   await writeFile(out+'/'+mode+'-report.json',JSON.stringify({results:results.filter(r=>r.mode===mode),errors,disconnects},null,2));
   await page.close();
  }
 }
}finally{await browser.close();}
