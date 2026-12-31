import {decodeObservedFrame} from './snapshotWire.mjs';
// Actual training-room casts, not isolated drawing fixtures.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const base=process.env.QA_URL??'http://127.0.0.1:5302',output=process.env.QA_OUTPUT??'logs/braum-ice',mode=process.env.QA_RENDERER??'webgl';
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const dirs=['right','down','left','up'],rows=[];
try{
 for(const dir of dirs){
  if(process.env.QA_DIR&&!process.env.QA_DIR.split(',').includes(dir))continue;
  const angle=dirs.indexOf(dir)*Math.PI/2,dx=Math.cos(angle),dy=Math.sin(angle);
  const page=await browser.newPage({viewport:{width:1440,height:1060},deviceScaleFactor:1});
  let latest;const casts=[],effects=[],errors=[],snapshots=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast')casts.push(m);}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;snapshots.push(m);}if(m.effects)effects.push(...m.effects);}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId==='braum'&&!p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<250;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(dir+': '+label);};
  try{
   await page.addInitScript(()=>{window.__battleFrames=[];window.__heroPaint=[];});
   await page.goto(base+'/?artLab=braum&renderer='+mode);
   await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
   await until(()=>page.evaluate(()=>window.__battleFrames.length>0),'geometry trace ready');
   const backend=await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':'canvas');assert.equal(backend,mode);
   await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();
   await until(()=>latest.training.dummies===0,'clear');
   const p=me(),v=await page.evaluate(()=>window.__battleFrames.at(-1)),screen=(x,y)=>({x:(x-v.originX)*v.zoom,y:(y-v.originY)*v.zoom});
   const target={x:p.x+dx*170,y:p.y+dy*170};
   await page.locator('#dev-place').click();const ground=screen(target.x,target.y);await page.mouse.click(ground.x,ground.y);
   await page.locator('#dev-toggle').click();await until(()=>latest.training.dummies===1,'place');
   const dummy=latest.players.find(p=>p.trainingDummy),pt=screen(dummy.x,dummy.y-35);
   assert.ok(dummy);
   await page.mouse.move(pt.x,pt.y);await page.keyboard.press('q');
   await until(()=>page.evaluate(()=>window.__battleFrames.some(f=>f.projectiles.some(p=>p.visual==='braum_q'))),'Q actual rendered flight');await page.screenshot({path:output+'/'+dir+'-q.png'});
   await until(()=>latest.players.find(p=>p.id===dummy.id)?.hp<dummy.hp,'Q damage');
   const prevHp=latest.players.find(p=>p.id===dummy.id).hp;
   await page.mouse.move(ground.x,ground.y);await page.keyboard.press('r');
   await until(()=>page.evaluate(()=>window.__battleFrames.some(f=>f.projectiles.some(p=>p.visual==='braum_r'))),'R actual rendered flight');await page.screenshot({path:output+'/'+dir+'-r.png'});
   await until(()=>latest.players.find(p=>p.id===dummy.id)?.hp<prevHp,'R damage');
   await page.waitForTimeout(450);await page.screenshot({path:output+'/'+dir+'-r-impact.png'});
   await page.mouse.move(ground.x,ground.y);await page.keyboard.press('e');
   await until(()=>me()?.skills.E.active,'E active');await page.waitForTimeout(200);await page.screenshot({path:output+'/'+dir+'-e.png'});
   const shield=me().skills.E;assert.ok(Number.isFinite(shield.aimAngle));
   await until(()=>!me()?.skills.E.active,'E expired');
   const self=screen(me().x,me().y-28);await page.mouse.move(self.x,self.y);await page.keyboard.press('w');
   await until(()=>me()?.skills.W.active,'W resistance');await page.waitForTimeout(100);await page.screenshot({path:output+'/'+dir+'-w.png'});
   let passiveProc=false;
   if(dir==='right'){
    for(let i=0;i<4;i++){
     const hp=latest.players.find(p=>p.id===dummy.id).hp;
     await page.waitForTimeout(240);
     const f=await page.evaluate(()=>window.__battleFrames.at(-1)),t=latest.players.find(p=>p.id===dummy.id);
     await page.mouse.move((t.x-f.originX)*f.zoom,(t.y-35-f.originY)*f.zoom);await page.keyboard.press('q');
     await until(()=>latest.players.find(p=>p.id===dummy.id)?.hp<hp,'P Q repeat');
    }
    await until(()=>effects.some(v=>v.visual==='braum_p'),'P fourth stack proc');
    passiveProc=true;await page.screenshot({path:output+'/'+dir+'-p.png'});await page.waitForTimeout(320);
   }
   const trace=await page.evaluate(()=>({frames:window.__battleFrames,poses:window.__heroPaint}));
   const shot=trace.frames.find(f=>f.projectiles.some(p=>p.visual==='braum_q'))?.projectiles.find(p=>p.visual==='braum_q');
   const pose=trace.poses.find(p=>p.pose==='castQ'),tips={down:[160,155],right:[271,148],up:[160,37],left:[35,140]};
   assert.ok(shot?.launch&&pose,'actual launch and cast pose');
   const tip=tips[pose.direction];
   const anchorError=Math.hypot(shot.launch.x-(pose.x+(tip[0]/320-.5)*pose.width),shot.launch.y-(shot.visualHeight??40)-(pose.y+(tip[1]/320-.91)*pose.width+4-pose.z));
   assert.ok(anchorError<2,'Q launch must originate from the actual shield');
   const shieldAngleError=Math.abs(Math.atan2(Math.sin(shield.aimAngle-angle),Math.cos(shield.aimAngle-angle)));
   assert.ok(shieldAngleError<.02,'E shield facing must agree with actual aim direction');
   const row={dir,shieldAngle:shield.aimAngle,shieldAngleError,anchorError,castCount:casts.length,qHit:true,rHit:true,wActive:true,passiveProc,errors};
   assert.equal(errors.length,0);assert.ok(casts.length>=4);
   rows.push(row);await writeFile(output+'/'+dir+'.json',JSON.stringify({row,trace,casts,effects}));console.log(row);
  }catch(e){await writeFile(output+'/'+dir+'-failure.json',JSON.stringify({error:String(e),errors,casts,me:me(),projectiles:snapshots.flatMap(s=>s.projectiles).map(p=>p.visual),effects}));await page.screenshot({path:output+'/'+dir+'-failure.png'});throw e;}finally{await page.close();}
 }
}finally{await browser.close();await writeFile(output+'/summary.json',JSON.stringify(rows,null,2));}
