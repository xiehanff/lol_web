import {decodeObservedFrame} from './snapshotWire.mjs';
// Real browser acceptance. Requires frozen read-only render/camera traces.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {recordScreencast} from './record-screencast.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5331',mode=process.env.QA_RENDERER??'webgl',out=process.env.QA_OUTPUT??'logs/yi-meditation/'+mode;
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const records=[];await mkdir(out,{recursive:true});
try{
for(const [dir,angle] of [['right',0],['down',Math.PI/2],['left',Math.PI],['up',-Math.PI/2]]){
 if(process.env.QA_DIR&&process.env.QA_DIR!==dir)continue;
 const folder=out+'/'+dir;await mkdir(folder,{recursive:true});
 const pg=await b.newPage({viewport:{width:1440,height:1060},deviceScaleFactor:mode==='webgl'?2:1});
 let latest,closed=0;const events=[],errors=[];
 pg.on('pageerror',e=>errors.push(String(e)));pg.on('websocket',ws=>{
  ws.on('close',()=>closed++);
  ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m;if(m.effects)events.push(...m.effects);}catch{}});
 });
 await pg.addInitScript(()=>{window.__yiCamera={};window.__yiPaint=[];window.__yiShell=[];window.__yiGlow=[];});
 const me=()=>latest?.players.find(p=>p.championId==='masteryi'&&!p.trainingDummy),dummy=()=>latest?.players.find(p=>p.trainingDummy);
 const until=async(fn,label)=>{for(let i=0;i<350;i++){if(await fn())return;await pg.waitForTimeout(20);}throw Error(mode+'/'+dir+'/'+label);};
 const dx=Math.cos(angle),dy=Math.sin(angle),screen=async(x,y)=>{const f=await pg.evaluate(()=>window.__yiCamera);return{x:(x-f.originX)*f.zoom,y:(y-f.originY)*f.zoom};};
 const capture=label=>pg.screenshot({path:folder+'/'+label+'.png'});
 const clearPaint=()=>pg.evaluate(()=>{window.__yiPaint.length=window.__yiShell.length=window.__yiGlow.length=0;});
 const trace=()=>pg.evaluate(()=>({paint:[...window.__yiPaint],shell:[...window.__yiShell],glow:[...window.__yiGlow]}));
 async function clearDummies(){await pg.locator('#dev-toggle').click();await pg.locator('#dev-clear').click();await pg.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear');}
 async function walk(prefix,activeR){
  await clearPaint();const p=me(),spot=await screen(p.x+dx*230,p.y+dy*230);
  await pg.mouse.click(spot.x,spot.y,{button:'right'});await until(()=>me()?.anim==='walk','walk');
  // Capture all real sprite columns, not theoretical animation index.
  await until(async()=>new Set((await trace()).paint.filter(f=>f.direction===dir&&f.anim==='walk'&&f.activeR===activeR).map(f=>f.col)).size===4,'4 distinct painted gait frames');
  for(let i=0;i<4;i++){await pg.waitForTimeout(90);await capture(prefix+'-'+i);}
  await pg.keyboard.press('s');await until(()=>me()?.anim==='idle','stop');
  const frames=(await trace()).paint.filter(f=>f.direction===dir&&f.anim==='walk'&&f.activeR===activeR);
  return [...new Set(frames.map(f=>f.col))];
 }
 async function place(){
  const p=me(),pt=await screen(p.x+dx*65,p.y+dy*65);
  await pg.locator('#dev-toggle').click();await pg.locator('#dev-place').click();await pg.mouse.click(pt.x,pt.y);await pg.locator('#dev-toggle').click();await until(()=>!!dummy(),'dummy');
 }
 async function attack(){
  const t=dummy(),hp=t.hp,spot=await screen(t.x,t.y-40);
  await pg.mouse.click(spot.x,spot.y,{button:'right'});
  await until(()=>dummy()?.hp<hp,'real AA hit');await capture('attack');
  await pg.waitForTimeout(500);await pg.keyboard.press('s');
 }
 try{
  await pg.goto(url+'/?artLab=masteryi&renderer='+mode);
  await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');
  await until(()=>pg.evaluate(()=>!!window.__yiCamera),'camera');
  assert.equal(await pg.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':'canvas'),mode);
  await clearDummies();await pg.waitForTimeout(450);
  const video=await recordScreencast(pg,true);
  const normal=await walk('normal',false);assert.deepEqual([...normal].sort((a,b)=>a-b),[4,5,6,7]);
  await capture('normal-idle');
  await place();await clearPaint();await attack();const aa=await trace();assert.ok(aa.paint.some(x=>x.pose==='attack'));
  await clearDummies();
  // E uses the actual source-aligned blade glow, no replacement body.
  await pg.keyboard.press('e');await until(()=>me()?.skills.E.active,'E active');
  await until(()=>pg.evaluate(()=>window.__yiGlow.length>0),'actual E glow draw');await capture('e');
  // R uses its own low ready, four stride cells and combat poses.
  await pg.keyboard.press('r');await until(()=>me()?.skills.R.active,'R active');
  const sprint=await walk('sprint',true);assert.deepEqual([...sprint].sort((a,b)=>a-b),[16,17,18,19]);
  await capture('r-idle');
  await place();await clearPaint();await attack();let raa=await trace();assert.ok(raa.paint.some(x=>x.pose==='yiRAttack'&&x.activeR),'R AA actual pose');
  await clearDummies();
  // Start W while R active: W takes visual priority, shield and breathing lift.
  if(!me()?.skills.R.active){await pg.keyboard.press('r');await until(()=>me()?.skills.R.active,'R restart');}
  await clearPaint();await pg.keyboard.press('w');await until(()=>me()?.skills.W.active,'W active');
  await until(()=>pg.evaluate(()=>window.__yiShell.length>5),'actual front and rear shell draw');
  await pg.waitForTimeout(350);await capture('w-r-mid');
  await pg.waitForTimeout(700);const w=await trace();
  const meditation=w.paint.filter(f=>f.activeW);
  assert.ok(meditation.length>5&&meditation.every(f=>f.pose==='castW'&&f.col===9&&f.lift>=12&&f.lift<=16));
  assert.ok(meditation.some(f=>f.activeR));assert.ok(new Set(w.shell.map(x=>x.layer)).size===2);
  assert.ok(Math.max(...meditation.map(x=>x.lift))-Math.min(...meditation.map(x=>x.lift))>.2,'breathing not observed');
  await until(()=>!me()?.skills.W.active,'W duration ends');
  await pg.waitForTimeout(150);const finished=await trace();assert.ok(finished.paint.slice(-4).every(x=>!x.activeW&&x.lift===0&&x.pose!=='castW'));
  await capture('w-ended');
  // Manual cancel by recast, then by movement. No stale shell follows.
  await clearPaint();await pg.keyboard.press('w');await until(()=>me()?.skills.W.active,'W again');await pg.waitForTimeout(150);
  await pg.keyboard.press('w');await until(()=>!me()?.skills.W.active,'W recast cancels');await pg.waitForTimeout(180);
  const afterCancel=await trace();const count=afterCancel.shell.length;await pg.waitForTimeout(140);assert.equal((await trace()).shell.length,count);await capture('w-recast-cancel');
  await clearPaint();await pg.keyboard.press('w');await until(()=>me()?.skills.W.active,'W third');
  const p=me(),spot=await screen(p.x-dx*110,p.y-dy*110);await pg.mouse.click(spot.x,spot.y,{button:'right'});await until(()=>!me()?.skills.W.active,'movement cancels W');await pg.waitForTimeout(150);
  assert.ok((await trace()).paint.at(-1).lift===0);await capture('w-move-cancel');
  await pg.keyboard.press('s');
  const record=await video.stop(folder+'/composited');
  assert.equal(errors.length,0);assert.equal(closed,0);
  const result={mode,dir,normal,sprint,aa:true,rAA:true,eGlow:true,wWithR:true,wTimedEnd:true,wRecastCancel:true,wMoveCancel:true,wDirection:meditation.at(-1).direction,wLift:[Math.min(...meditation.map(x=>x.lift)),Math.max(...meditation.map(x=>x.lift))],shellFrames:w.shell.length,frames:record.frames,errors,closed};
  records.push(result);await writeFile(folder+'/timeline.json',JSON.stringify({result,aa,raa,w,finished,events},null,2));console.log(JSON.stringify(result));
 }catch(e){await capture('failure').catch(()=>{});throw e;}finally{await pg.close();}
}
}finally{await b.close();await writeFile(out+'/report.json',JSON.stringify(records,null,2))}
