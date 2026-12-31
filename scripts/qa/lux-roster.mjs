import {decodeObservedFrame} from './snapshotWire.mjs';
// Actual training client, real keyboard/mouse and authoritative room snapshot.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const mode=process.env.QA_RENDERER??'webgl',root=process.env.QA_URL??'http://127.0.0.1:5306',out=process.env.QA_OUTPUT??'/tmp/lux-roster';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const rows=[];await mkdir(out,{recursive:true});
try{
for(const [dir,dx,dy] of [['right',1,0],['down',0,1],['up',0,-1],['left',-1,0]]){
 const page=await browser.newPage({viewport:{width:1440,height:1060},deviceScaleFactor:mode==='webgl'?2:1});
 await page.addInitScript(()=>{window.__battleFrames=[];window.__heroPaint=[];window.__beamPaint=[];window.__beamAim=[];window.__pixelTrace=[];window.__rockWake=[];});
 let latest;const casts=[],errors=[],shots=[],effects=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('websocket',ws=>{ws.on('framereceived',f=>{try{let m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;shots.push(...m.projectiles);if(shots.length>3000)shots.splice(0,1000);}if(m.effects)effects.push(...m.effects);}catch{}});
  ws.on('framesent',f=>{try{let m=JSON.parse(f.payload);if(m.type==='cast'||m.type==='attack')casts.push(m);}catch{}})});
 const me=()=>latest?.players.find(p=>p.championId==='lux'&&!p.trainingDummy);
 const until=async(fn,label)=>{for(let i=0;i<450;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(dir+': '+label)};
 const snap=async name=>page.screenshot({path:out+'/'+dir+'-'+name+'.png'});
 try{
  await page.goto(root+'/?artLab=lux&renderer='+mode);
  await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');
  assert.equal(await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown'),mode);
  await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear');
  const point=async(x,y)=>{const v=await page.evaluate(()=>window.__battleFrames.at(-1));return {x:(x-v.originX)*v.zoom,y:(y-v.originY)*v.zoom}};
  const origin={x:me().x,y:me().y},move=await point(origin.x+dx*250,origin.y+dy*250);
  await page.evaluate(()=>window.__heroPaint.length=0);
  await page.mouse.click(move.x,move.y,{button:'right'});
  await until(()=>me()?.anim==='walk','walk');
  await page.waitForTimeout(600);await snap('walk');await page.keyboard.press('s');await until(()=>me()?.anim==='idle','idle');await snap('idle');
  const frames=await page.evaluate(()=>window.__heroPaint);
  assert.equal(new Set(frames.filter(p=>p.direction===dir&&p.pose.startsWith('walk')).map(p=>p.pose)).size,4,'did not paint four gait frames');
  const back=await point(origin.x,origin.y);await page.mouse.click(back.x,back.y,{button:'right'});await until(()=>Math.hypot(me().x-origin.x,me().y-origin.y)<12,'return');await page.keyboard.press('s');await until(()=>me()?.anim==='idle','return idle');
  const place=await point(me().x+dx*225,me().y+dy*225);await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();await page.mouse.click(place.x,place.y);await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===1,'dummy');
  const dummy=latest.players.find(p=>p.trainingDummy),target=()=>latest.players.find(p=>p.id===dummy.id);
  const aim=()=>point(target().x,target().y-40);
  const lineAxes={};
  const checkLine=async (skill,visual)=>{
    const cast=casts.findLast(m=>m.type==='cast'&&m.skill===skill);
    const packet=shots.findLast(p=>p.visual===visual&&p.launch);
    const actual=await page.evaluate(v=>window.__battleFrames.flatMap(f=>f.projectiles.filter(p=>p.visual===v)),visual);
    assert.ok(cast&&packet&&actual.length>0,'missing actual projected ray '+skill);
    const base={x:packet.launch.x,y:packet.launch.y-40},tip={x:cast.targetX,y:cast.targetY-40};
    const dx=tip.x-base.x,dy=tip.y-base.y,den=Math.hypot(dx,dy);
    const max=Math.max(...actual.map(p=>Math.abs((p.x-base.x)*dy-(p.y-base.y)*dx)/den));
    assert.ok(max<.02,'visible flight leaves body-to-pointer axis '+skill+': '+max);
    lineAxes[skill]={maxVisibleError:max,frames:actual.length};
  };
  // Q root and actual passive mark.
  let at=await aim(),hp=target().hp,before=shots.length;
  await page.mouse.move(at.x,at.y);await page.keyboard.press('q');
  await until(()=>shots.slice(before).some(p=>p.visual==='lux_q'),'Q flight');await snap('q-flight');
  await until(()=>target().hp<hp&&me().skills.passiveActive,'Q damage & P mark');await snap('p-mark');await checkLine('Q','lux_q');
  await page.keyboard.press('s');await page.waitForTimeout(220);
  // One attack detonates the mark; genuine AA projectile.
  at=await aim();hp=target().hp;before=shots.length;const marked=effects.length;
  await page.mouse.click(at.x,at.y,{button:'right'});
  await until(()=>shots.slice(before).some(p=>p.visual==='lux_aa'||p.kind==='hero_aa'),'AA flight');await snap('aa');
  await until(()=>target().hp<hp&&!me().skills.passiveActive,'AA consumes P');
  await until(()=>effects.some(e=>e.visual==='lux_p'&&e.color==='#fff4c4'),'passive impact event');await snap('p-consumed');
  await page.keyboard.press('s');await until(()=>me()?.anim==='idle','AA idle');await page.waitForTimeout(300);
  // W outgoing/return and self shield both passes.
  before=shots.length;const shieldBefore=me().shield;
  at=await aim();await page.mouse.move(at.x,at.y);await page.keyboard.press('w');
  await until(()=>shots.slice(before).some(p=>p.visual==='lux_w')&&me().shield>shieldBefore,'W outbound+self shield');await snap('w-out');await checkLine('W','lux_w');
  const outgoing=me().shield;
  await until(()=>shots.slice(before).some(p=>p.visual==='lux_w_return'),'W return');await snap('w-return');
  await until(()=>me().shield>outgoing,'W return second shield');await page.waitForTimeout(250);
  // E actual flight and recast detonation.
  hp=target().hp;const ground=await point(target().x,target().y);before=shots.length;
  await page.mouse.move(ground.x,ground.y);await page.keyboard.press('e');await until(()=>shots.slice(before).some(p=>p.visual==='lux_e_flight'),'E flight');await snap('e-flight');
  await until(()=>latest.zones.some(z=>z.visual==='lux_e'),'E ground zone');await snap('e-zone');await page.keyboard.press('e');await until(()=>target().hp<hp,'E explosion damage');await snap('e-impact');
  await page.keyboard.press('s');await page.waitForTimeout(300);
  // R declaration from center on true mouse body cursor.
  hp=target().hp;at=await aim();await page.evaluate(()=>window.__beamPaint.length=0);
  await page.mouse.move(at.x,at.y);await page.keyboard.press('r');await until(()=>page.evaluate(()=>window.__beamPaint.some(p=>p.event.telegraph)),'R warning');await snap('r-charge');
  await until(()=>page.evaluate(()=>window.__beamPaint.some(p=>!p.event.telegraph)),'R beam');await snap('r-release');await until(()=>target().hp<hp,'R hit');
  const beam=await page.evaluate(()=>window.__beamPaint.find(p=>!p.event.telegraph)?.event);
  const report={dir,mode,walk:true,aa:true,p:true,q:true,wBothPasses:true,e:true,r:true,beam,lineAxes,errors};
  assert.equal(errors.length,0);rows.push(report);console.log(report);await writeFile(out+'/'+dir+'.json',JSON.stringify(report,null,2));
 }catch(e){await writeFile(out+'/'+dir+'-failure.json',JSON.stringify({error:String(e),casts,shots:shots.slice(-80),effects:effects.slice(-30),latest},null,2));throw e}finally{await page.close()}
}
}finally{await browser.close();await writeFile(out+'/summary.json',JSON.stringify(rows,null,2))}
