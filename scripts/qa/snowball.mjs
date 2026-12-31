import {decodeObservedFrame} from './snapshotWire.mjs';
// Real private-training Snowball body/ground picking and fixed-ray collision regression.
// Run against an independently launched pnpm art:lab, not the production game.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {recordScreencast} from './record-screencast.mjs';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const mode=process.env.QA_RENDERER??'webgl',base=process.env.QA_PHASE??'after';
assert.ok(['webgl','canvas'].includes(mode));
const url=process.env.QA_URL??'http://127.0.0.1:5288';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/,'private loopback only');
const output=(process.env.QA_OUTPUT??'logs/hero-acceptance/snowball')+'/'+base+'-'+mode+'/';
const width=1440,height=900,zoom=1.08;
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:mode==='webgl'?2:1});
let latest;const packets=[],casts=[],errors=[],disconnects=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('websocket',ws=>{ws.on('close',()=>disconnects.push(Date.now()));
ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast_summoner')casts.push(m);}catch{}});
ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;packets.push(m);if(packets.length>1500)packets.shift();}}catch{}})});
const me=()=>latest?.players.find(p=>p.championId==='garen'&&!p.trainingDummy),dummy=()=>latest?.players.find(p=>p.trainingDummy);
const until=async(pred,label)=>{for(let i=0;i<600;i++){if(pred())return;await page.waitForTimeout(20);}throw Error(label);};
// The isolated training character stands still at the initial camera lock.
// Do not infer hits from this transform; inspect sent cast and authority result.
const screen=(x,y)=>{
 const p=me(),cx=Math.max(0,Math.min(7200-width/zoom,p.x-width/zoom/2));
 const cy=Math.max(-80,Math.min(1160-height/zoom+130,p.y-height/zoom/2+65));
 return {x:(x-cx)*zoom,y:(y-cy)*zoom};
};
const clear=async()=>{await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear dummies');};
const place=async(x,y,count=1)=>{await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();const pt=await screen(x,y);await page.mouse.click(pt.x,pt.y);await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===count,'place dummy');};
const results=[];
try{
 await page.goto(url+'/?artLab=garen&renderer='+mode);
 await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');
 const backend=await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown');assert.equal(backend,mode);
 await clear();await page.waitForTimeout(500);
 const cases=[
 {name:'right-feet',dx:300,dy:0,aim:0,dummy:true,correct:true,expect:true},
 {name:'right-torso',dx:300,dy:0,aim:-56,dummy:true,expect:true},
 {name:'near-torso',dx:85,dy:0,aim:-56,dummy:true,expect:true},
 {name:'left-torso',dx:-200,dy:0,aim:-56,dummy:true,expect:true},
 {name:'up-torso',dx:0,dy:-140,aim:-56,dummy:true,expect:true},
 {name:'down-torso',dx:0,dy:140,aim:-56,dummy:true,expect:true},
 {name:'downright-torso',dx:180,dy:130,aim:-56,dummy:true,expect:true},
 {name:'hover-boundary-inside',dx:250,dy:0,aim:-56,xOffset:19,dummy:true,expect:true},
 {name:'hover-boundary-outside',dx:250,dy:0,aim:-56,xOffset:70,dummy:true,expect:true},
 {name:'off-body-miss',dx:250,dy:0,aim:-100,dummy:true,expect:false},
 {name:'blocked-front',dx:250,dy:0,aim:20,dummy:true,correct:true,blocker:true,expect:false},
 ...[[180,0],[-180,0],[0,-140],[0,140],[140,110],[-140,-110],[75,0]].flatMap(([dx,dy],i)=>[5,20].map(aim=>({
  name:'lower-'+i+'-'+aim,dx,dy,aim,dummy:true,correct:true,expect:true
 }))),
 ...[70,230].flatMap(distance=>Array.from({length:8},(_,i)=>({
  name:'empty-'+distance+'-'+i,dx:Math.cos(i*Math.PI/4)*distance,dy:Math.sin(i*Math.PI/4)*distance,aim:-40,dummy:false,expect:false
 })))
 ];
 for(const c of cases){
  if(process.env.QA_CASE&&!process.env.QA_CASE.split(',').includes(c.name))continue;
  await until(()=>!me()?.summonerSpells?.F.markedCast,'mark gone');
  const p=me();
  if(c.dummy)await place(p.x+c.dx,p.y+c.dy);
  const d=c.dummy?dummy():undefined,target=d??{x:p.x+c.dx,y:p.y+c.dy};
  if(c.blocker)await place(p.x+110,p.y,2);
  const blocker=c.blocker?latest.players.find(p=>p.trainingDummy&&p.id!==d.id):undefined;
  const pointer={x:target.x+(c.xOffset??0),y:target.y+c.aim};
  const expectedPoint={x:pointer.x,y:pointer.y+40};
  const pt=screen(pointer.x,pointer.y),start=latest.tick,before=d?.hp,castStart=casts.length;
  const capture=await recordScreencast(page,process.env.QA_RECORD==='1');
  await page.keyboard.press('Shift+f');
  await page.mouse.move(pt.x,pt.y);await page.waitForTimeout(50);await page.screenshot({path:output+c.name+'-aim.png'});
  await page.keyboard.press('f');
  await until(()=>casts.length>castStart,'snowball sent');
  const playerId=p.id,cast=casts[castStart];
  const shots=()=>packets.filter(s=>s.tick>=start).flatMap(s=>[...s.projectiles,...(s.projectileEnds??[])]).filter(p=>p.ownerId===playerId&&p.visual==='summoner_snowball');
  await until(()=>shots().length>0,'snowball in flight');
  await page.screenshot({path:output+c.name+'-flight.png'});
  await until(()=>shots().some(p=>p.endedAtTick!==undefined),'snowball terminal');
  await page.waitForTimeout(120);
  const targetAfter=d?latest.players.find(p=>p.id===d.id):undefined;
  const markId=me().summonerSpells.F.markedCast?.targetId;
  const hit=!!d&&targetAfter.hp<before,marked=!!d&&markId===d.id;
  const blockerHit=!!blocker&&latest.players.find(p=>p.id===blocker.id).hp<blocker.hp;
  const trace=shots(),video=await capture.stop(output+c.name+'-frames');
  const angle=Math.atan2(cast.targetY-p.y,cast.targetX-p.x),dx=Math.cos(angle),dy=Math.sin(angle);
  const deviation=Math.max(...trace.map(s=>Math.abs((s.x-p.x)*dy-(s.y-p.y)*dx)));
  // The sent fixed ray must remain physically inside the existing collision
  // circle; direct lower-body hover may minimally correct a prospective miss.
  const along=d?(d.x-p.x)*dx+(d.y-p.y)*dy:0,cross=d?Math.abs((d.x-p.x)*dy-(d.y-p.y)*dx):Infinity;
  const hitRadius=d?d.radius+(p.summonerSpells.F.geometry?.corridorRadius??15):0;
  const geometryHit=!!d&&along>0&&cross<=hitRadius;
  const expectedHit=c.expect??geometryHit;
  const report={...c,me:{x:p.x,y:p.y},dummy:d?{x:d.x,y:d.y,id:d.id,radius:d.radius}:null,mouse:pt,cast,expectedPoint,
   pointerError:Math.hypot(cast.targetX-expectedPoint.x,cast.targetY-expectedPoint.y),hit,marked,markId,blocker: blocker?.id,blockerHit,expectedHit,geometryHit,hitRadius,cross,deviation,
   frames:video?.frames,delta:d?before-targetAfter.hp:0,errors:[...errors],disconnected:disconnects.length};
  results.push(report);console.log(JSON.stringify(report));
  await writeFile(output+c.name+'.json',JSON.stringify({report,trace},null,2));
  if(c.dummy)await clear();
  assert.equal(me()?.id,playerId,'QA room or character changed');
  if(base==='after'){
   assert.equal(hit,expectedHit,c.name);assert.equal(marked,expectedHit,c.name+' mark');
   if(blocker){assert.ok(blockerHit,'first blocker must take damage');assert.equal(markId,blocker.id,'must mark first collision, not hovered target');}
   assert.ok(!cast.targetId,'first-stage must remain non-targeted');
   if(!c.correct)assert.ok(report.pointerError<2,'free/valid body projection disagrees with intended screen point');
   else {
    assert.ok(geometryHit,'corrected ray must use the existing hit circle');
    const rawAngle=Math.atan2(expectedPoint.y-p.y,expectedPoint.x-p.x);
    const rawCross=Math.abs((d.x-p.x)*Math.sin(rawAngle)-(d.y-p.y)*Math.cos(rawAngle));
    const rawAlong=(d.x-p.x)*Math.cos(rawAngle)+(d.y-p.y)*Math.sin(rawAngle);
    if(rawCross<=hitRadius-1&&rawAlong>0)assert.ok(report.pointerError<2,'already valid ray changed');
    else if(report.pointerError>=2)assert.ok(cross>=Math.max(0,hitRadius-4),'correction snapped too far toward target center');
   }
   assert.ok(deviation<.01,'authority shot bent or shifted from center');
   assert.ok(trace.every(s=>s.visualHeight===40),'body visual plane changed during flight');
  }
 }
 assert.equal(errors.length,0,errors.join(';'));assert.equal(disconnects.length,0,'disconnect');
}finally{await browser.close();await writeFile(output+'report.json',JSON.stringify(results,null,2));}
