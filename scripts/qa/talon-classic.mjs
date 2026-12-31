// Real classic Talon acceptance. Freeze candidate without .git and install
// install-talon-trace.mjs before running. Use only local Art Lab and actual input.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {recordScreencast} from './record-screencast.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5303';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const output=process.env.QA_OUTPUT??'logs/hero-acceptance/talon-classic';
const config=JSON.parse(await readFile(process.env.QA_CONFIG??new URL('../../server/src/config/talon.json',import.meta.url),'utf8')),skills=config.skills;
const P=skills.P.params,Q=skills.Q.params,W=skills.W.params,E=skills.E.params,R=skills.R.params;
assert.deepEqual([W.bladeCount,W.coneHalfAngleDeg,W.range,W.speed,W.returnSpeed,W.returnDelay??0],[5,32,300,720,980,0]);
assert.deepEqual([R.bladeCount,R.range,R.speed,R.returnSpeed,R.recastDelay,R.duration],[12,320,950,1150,.4,2.5]);
assert.equal(E.backGap,20);assert.ok(Q.recoverySeconds>0);
const modes=process.env.QA_RENDERER?[process.env.QA_RENDERER]:['webgl','canvas'];
const directions=Array.from({length:8},(_,i)=>({name:['right','down-right','down','down-left','left','up-left','up','up-right'][i],angle:i*Math.PI/4}));
const diff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const at=(p,a,r)=>({x:p.x+Math.cos(a)*r,y:p.y+Math.sin(a)*r});
const near=(actual,expected,tol,message)=>assert.ok(Math.abs(actual-expected)<=tol,`${message}: ${actual}, expected ${expected} ± ${tol}`);
const damage=(p,raw,skill=true)=>raw*(skill?1+p.stats.skillAmpPct:1);
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
await mkdir(output,{recursive:true});
const report=[];
class Session{
 constructor(page,mode){this.page=page;this.mode=mode;this.latest=null;this.packets=[];this.events=new Map();this.sent=[];this.errors=[];this.closed=0;}
 get me(){return this.latest?.players.find(p=>p.championId==='talon'&&!p.trainingDummy);}
 get tick(){return this.latest?.tick??0;}
 get dummies(){return this.latest?.players.filter(p=>p.trainingDummy)??[];}
 dummy(id){return this.dummies.find(p=>p.id===id);}
 async until(pred,label,limit=5000){const end=Date.now()+limit;while(Date.now()<end){if(await pred())return;await this.page.waitForTimeout(20);}throw Error(label+' @tick '+this.tick);}
 async prepare(){
  await this.page.addInitScript(()=>{
   window.__talonQA={camera:null,poses:[],projectiles:[],statuses:[],keys:[]};window.__pixelTrace=[];
   for(const type of ['keydown','keyup'])window.addEventListener(type,e=>window.__talonQA.keys.push({type,key:e.key,code:e.code,repeat:e.repeat,stamp:e.timeStamp,trusted:e.isTrusted}),true);
  });
  this.page.on('pageerror',e=>this.errors.push(String(e)));
  this.page.on('websocket',ws=>{
   ws.on('close',()=>this.closed++);
   ws.on('framesent',f=>{try{this.sent.push(JSON.parse(f.payload));}catch{}});
   ws.on('framereceived',f=>{try{
    const m=JSON.parse(f.payload);if(m.type==='snapshot'){this.latest=m;this.packets.push(m);}
    for(const e of m.effects??[])this.events.set(e.id,{...e,tick:m.tick??this.tick});
   }catch{}});
  });
  await this.page.goto(url+'/?artLab=talon&renderer='+this.mode);
  await this.until(()=>this.me?.level===18&&this.latest.training?.dummies===3,'real Art Lab room ready',15000);
  assert.equal(await this.page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown'),this.mode);
  await this.until(()=>this.page.evaluate(()=>!!window.__talonQA.camera),'installed actual camera trace');
  await this.clear();await this.stop();
 }
 async point(p,height=0){
  const c=await this.page.evaluate(()=>window.__talonQA.camera);assert.ok(c,'no actual camera trace');
  const rect=await this.page.locator('#game-canvas').boundingBox();
  return {x:rect.x+(p.x-c.originX)*c.zoom,y:rect.y+(p.y-height-c.originY)*c.zoom};
 }
 async cast(skill,p,height=0){
  const start=this.sent.length;
  if(p){const q=await this.point(p,height);await this.page.mouse.move(q.x,q.y);}
  await this.page.keyboard.press(skill.toLowerCase());
  await this.until(()=>this.sent.slice(start).some(m=>m.type==='cast'&&m.skill===skill),'actual cast '+skill);
  return this.sent.slice(start).find(m=>m.type==='cast'&&m.skill===skill);
 }
 async order(p,height=0){
  const q=await this.point(p,height),start=this.sent.length;
  await this.page.mouse.click(q.x,q.y,{button:'right'});
  await this.until(()=>this.sent.slice(start).some(m=>['attack','move'].includes(m.type)),'actual mouse order');
  return this.sent.slice(start).find(m=>['attack','move'].includes(m.type));
 }
 async stop(){await this.page.keyboard.press('s');}
 async clear(){
  await this.stop();await this.page.locator('#dev-toggle').click();await this.page.locator('#dev-clear').click();await this.page.locator('#dev-toggle').click();
  await this.until(()=>this.latest.training.dummies===0,'clear dummies');
 }
 async place(p){
  const previous=new Set(this.dummies.map(d=>d.id)),start=this.sent.length;
  await this.page.locator('#dev-toggle').click();await this.page.locator('#dev-place').click();
  const q=await this.point(p);await this.page.mouse.click(q.x,q.y);await this.page.locator('#dev-toggle').click();
  await this.until(()=>this.dummies.some(d=>!previous.has(d.id)),'place dummy through UI');
  assert.ok(this.sent.slice(start).some(m=>m.type==='dev_dummy'),'no real placement command');
  const d=this.dummies.find(d=>!previous.has(d.id));assert.ok(distance(p,d)<4,'dummy UI pointer misaligned');
  return d;
 }
 mark(){return {packets:this.packets.length,events:new Set(this.events.keys()),sent:this.sent.length,tick:this.tick};}
 snapshots(mark){return this.packets.slice(mark.packets);}
 damageAfter(mark,target){
  return [...this.events.values()].filter(e=>!mark.events.has(e.id)&&e.kind==='dmg'&&e.dmgType==='physical'&&Math.abs(e.x-target.x)<18&&Math.abs(e.y-target.y+28)<12);
 }
 bloodAfter(mark,target){
  return [...this.events.values()].filter(e=>!mark.events.has(e.id)&&e.visual==='talon_blood'&&Math.abs(e.x-target.x)<25&&Math.abs(e.y-target.y)<70);
 }
 assertBlood(mark,target,hits,exact=true){
  const blood=this.bloodAfter(mark,target),unused=new Set(blood.map(e=>e.id));
  for(const hit of hits){const event=blood.find(e=>unused.has(e.id)&&e.tick===hit.tick);assert.ok(event,'successful health hit has no blood event at tick '+hit.tick);unused.delete(event.id);}
  if(exact)assert.equal(unused.size,0,'duplicate blood event or event without the corresponding hit');
  return blood.map(e=>({id:e.id,tick:e.tick,x:e.x,y:e.y,radius:e.radius}));
 }
 ackTick(mark,command){const snap=this.snapshots(mark).find(f=>(f.inputAck??0)>=command.seq);assert.ok(snap,'command was not acknowledged by authority');return snap.tick;}
 activeShots(){return this.latest.projectiles.filter(p=>p.ownerId===this.me.id&&p.visual?.startsWith('talon_'));}
 async trace(){return await this.page.evaluate(()=>({...window.__talonQA,pixels:window.__pixelTrace??[]}));}
 async capture(label,fn,failFast=true){
  const path=output+'/'+this.mode+'-'+label;await mkdir(path,{recursive:true});
  const mark=this.mark(),traceStart=await this.trace(),poseStart=traceStart.poses.length,shotStart=traceStart.projectiles.length,statusStart=traceStart.statuses.length,keyStart=traceStart.keys.length,pixelStart=traceStart.pixels.length;
  const capture=await recordScreencast(this.page,true);
  let result,error;
  try{result=await fn(mark,path);await this.page.screenshot({path:path+'/end.png'});}
  catch(e){error=String(e);await this.page.screenshot({path:path+'/failed.png'}).catch(()=>{});}
  const frames=await capture.stop(path+'/frames'),trace=await this.trace();
  const casts=this.sent.slice(mark.sent).filter(m=>m.type==='cast'),keys=trace.keys.slice(keyStart);
  const counts=Object.fromEntries(['Q','W','E','R'].map(skill=>[skill,{keydown:keys.filter(k=>k.type==='keydown'&&k.trusted&&!k.repeat&&k.code==='Key'+skill).length,outbound:casts.filter(m=>m.skill===skill).length}]));
  const row={mode:this.mode,scenario:label,status:error?'failed':'passed',error,result,frames:frames.frames,overflow:frames.overflow,errors:[...this.errors],closed:this.closed,counts};
  if(!error&&Object.values(counts).some(c=>c.outbound!==c.keydown)){row.status='failed';row.error='Trusted key input and outgoing casts not 1:1';}
  if(!error&&(frames.frames<3||frames.overflow||row.errors.length||row.closed)){row.status='failed';row.error='No complete composited frames, page error or disconnect';}
  report.push(row);
  await writeFile(path+'/trace.json',JSON.stringify({row,packets:this.snapshots(mark),sent:this.sent.slice(mark.sent),events:[...this.events.values()].filter(e=>!mark.events.has(e.id)),poses:trace.poses.slice(poseStart),projectiles:trace.projectiles.slice(shotStart),statuses:trace.statuses.slice(statusStart),keys:trace.keys.slice(keyStart),pixels:trace.pixels.slice(pixelStart)},null,2));
  console.log(JSON.stringify(row));
  if(row.status==='failed'&&failFast)throw Error(label+': '+row.error);return row;
 }
}
function uniqueShots(rows,visual){
 const shots=new Map();
 // A wall-clipped blade can start and finish within one authority tick.
 // Count real terminal timeline records as well, never fabricate them.
 for(const s of rows)for(const p of [...s.projectiles,...(s.projectileEnds??[])].filter(p=>p.visual===visual))if(!shots.has(p.id))shots.set(p.id,{...p,firstTick:s.tick});
 return [...shots.values()];
}
function checkFlight(shots,count,speed,range,start,heading,half){
 assert.equal(shots.length,count,'exact unique authority blades');
 for(const p of shots){
  near(Math.hypot(p.vx,p.vy),speed,1,'authority blade speed');
  if(start){assert.ok(p.launch,'missing launch origin');assert.ok(distance(p.launch,start)<1,'launch not at caster center');near(p.launch.distance,range,1,'authority range');}
 }
 if(heading!==undefined){
  const angles=shots.map(p=>diff(Math.atan2(p.vy,p.vx),heading)).sort((a,b)=>a-b);
  for(let i=0;i<count;i++)near(angles[i],-half+2*half*i/(count-1),.025,'blade fan angle');
 }
}
// With no stop phase, every returning W knife must launch at the exact
// outgoing terminal event -- no inferred endpoint from a rendered sprite.
function checkImmediateReturn(rows,outVisual='talon_w_out',backVisual='talon_w_return',count=5){
 const endings=new Map(),backs=uniqueShots(rows,backVisual);
 for(const f of rows)for(const pr of f.projectileEnds??[])if(pr.visual===outVisual)endings.set(pr.id,pr);
 assert.equal(endings.size,count,'authority terminal event missing');assert.equal(backs.length,count,'return count');
 const remaining=new Set(backs.map(p=>p.id)),matches=[];
 for(const end of endings.values()){
  const next=backs.find(p=>remaining.has(p.id)&&p.previousProjectileId===end.id);
  assert.ok(next?.launch,'return must reference outgoing terminal ID');assert.ok(distance(next.launch,end)<.1,'return launch point differs from terminal point');remaining.delete(next.id);
  assert.equal(next.launch.tick,end.endedAtTick,'zero-tick W hold required');
  matches.push({out:end.id,back:next.id,endTick:end.endedAtTick,returnTick:next.launch.tick,error:distance(next.launch,end)});
 }
 assert.ok(rows.every(f=>!f.zones.some(z=>z.visual==='talon_w_blade')),'obsolete W parked zone');
 return matches;
}
function assertReady(s,mark,caster,impact){
 const ready=[...s.events.values()].filter(e=>!mark.events.has(e.id)&&e.visual==='talon_q_ready');
 assert.equal(ready.length,1,'one Q ready cue');assert.equal(ready[0].kind,'hero_area');
 assert.ok(distance(ready[0],caster)<2,'Q ready must appear at caster');
 assert.ok(ready[0].id<impact.id&&ready[0].tick<=impact.tick,'Q ready must precede actual impact');
 assert.equal(s.bloodAfter(mark,caster).length,0,'Q ready falsely emitted blood at self');
 return ready[0];
}
async function requireReadyPaint(s,mark,ready){
 const trace=await s.trace(),method=s.mode==='webgl'?'renderWebGL':'renderCanvas',poses=trace.poses.filter(p=>p.tick>=mark.tick);
 assert.ok(trace.pixels.some(p=>p.cue?.effect==='light_hit'&&p.method===method&&p.frame.startsWith('light_hit/')&&Number(p.frame.split('/').at(-1))<=1&&
  Math.hypot(p.x-ready.x,p.y-(ready.y-40))<1&&poses.some(pose=>Math.abs(pose.time-p.at)<45&&pose.tick>=ready.tick&&pose.tick<=ready.tick+5)),
 'actual native Q ready flash absent at caster');
}
async function requireBloodPaint(s,mark,blood){
 const trace=await s.trace(),method=s.mode==='webgl'?'renderWebGL':'renderCanvas',
  poses=trace.poses.filter(p=>p.tick>=mark.tick),painted=trace.pixels.filter(p=>p.cue?.effect==='blood_burst'&&p.method===method&&p.frame.startsWith('blood_burst/')&&Number(p.frame.split('/').at(-1))<=1);
 for(const e of blood){
  // Match fresh actual native render to the event's projected position/tick.
  const paint=painted.some(p=>Math.hypot(p.x-e.x,p.y-(e.y-38))<1&&poses.some(pose=>Math.abs(pose.time-p.at)<45&&pose.tick>=e.tick&&pose.tick<=e.tick+5));
  assert.ok(paint,'actual native blood burst absent at target tick '+e.tick);
 }
 return blood.length;
}
async function requireNoFreshBlood(s,mark){
 const trace=await s.trace(),poses=trace.poses.filter(p=>p.tick>=mark.tick);
 assert.ok(!trace.pixels.some(p=>p.cue?.effect==='blood_burst'&&Number(p.frame.split('/').at(-1))<=1&&
  poses.some(q=>Math.abs(q.time-p.at)<35&&q.tick>=mark.tick+2)),'miss or targetless cast painted new blood');
}
// Verify the new visual-only 17-unit empowered Q lunge from actual atlas
// paint coordinates, not from a parallel implementation of the renderer.
async function requireQLunge(s,mark,direction){
 const tr=await s.trace(),poses=tr.poses.filter(p=>p.tick>=mark.tick&&p.pose==='castQ'&&p.source?.column===8&&p.direction===direction);
 assert.ok(poses.length>0,'actual empowered Q pose missing');
 const shifts=poses.map(p=>(p.spriteX+p.spriteW/2-p.x)*(direction==='left'?-1:1));
 assert.ok(shifts.some(x=>x>16&&x<18),'actual forward Q lunge not painted at 17 world units: '+shifts.join(','));
 return {frames:poses.length,peak:Math.max(...shifts)};
}
async function requirePaint(s,mark,visual,count){
 const trace=await s.trace(),method=s.mode==='webgl'?'renderWebGL':'renderCanvas',
  painted=trace.projectiles.filter(p=>p.tick>=mark.tick&&p.visual===visual&&p.method===method),
  ids=new Set(painted.map(p=>p.id)),expected=visual.replace('talon_','').replace('_blade','_out').replace('_','-');
 assert.equal(ids.size,count,'actual native blade paint count '+visual);
 assert.ok(painted.every(p=>p.frame===expected&&Number.isFinite(p.rotation)&&p.width>0&&p.height>0),'wrong actual native blade frame '+visual);
 return ids.size;
}
async function walk(s){
 for(const {name,angle} of directions.filter((_,i)=>i%2===0)){
  const p=s.me,target=at(p,angle,230);
  await s.capture('walk-'+name,async(mark)=>{
   await s.order(target);await s.until(()=>s.me.anim==='walk','walk begins');
   await s.page.waitForTimeout(1150);await s.stop();await s.until(()=>s.me.anim==='idle','walking ends');
   await s.page.waitForTimeout(200);
   const tr=await s.trace(),poses=tr.poses.filter(x=>x.tick>=mark.tick&&x.direction===name),walking=poses.filter(x=>x.anim==='walk'&&x.pose.startsWith('walk'));
   assert.ok(distance(p,s.me)>80);near(diff(s.me.facing,angle),0,.15,'walk facing');
   assert.ok(new Set(walking.map(x=>x.pose)).size>=4,'all four painted walking poses required');assert.ok(poses.some(x=>['idle','breathe'].includes(x.pose)&&x.source?.column===0),'painted directional idle missing');
   assert.ok(walking.every(x=>x.source),'missing real atlas source');return {walkFrames:walking.length,columns:[...new Set(walking.map(x=>x.source.column))]};
  });
 }
}
async function combat(s){
 const target=await s.place(at(s.me,0,78));let baselineTicks;
 await s.capture('p-aa',async(mark,path)=>{
  const caster=s.me;assert.equal((await s.order(target,32)).targetId,target.id);
  await s.until(()=>s.damageAfter(mark,target).length>=2,'two baseline AA',4000);
  await s.stop();
  const baseline=s.damageAfter(mark,target).slice(0,2);
  assert.ok(baseline.every(e=>!e.critical));baseline.forEach(e=>near(Number(e.text),caster.stats.ad,2,'baseline normal AA'));
  baselineTicks=baseline[1].tick-baseline[0].tick;assert.ok(baselineTicks>14);
  // W slow must increase the next AA by the passive percentage (not any W damage).
  const slowMark=s.mark();await s.cast('W',at(s.me,0,180),40);
  await s.until(()=>s.dummy(target.id)?.ccType==='slow','actual W slow');await s.stop();
  const pMark=s.mark();await s.order(s.dummy(target.id),30);
  await s.until(()=>s.damageAfter(pMark,target).some(e=>Math.abs(Number(e.text)-caster.stats.ad*(1+P.bonusAttackPct))<=2),'passive damage');
  const boosted=s.damageAfter(pMark,target).find(e=>Math.abs(Number(e.text)-caster.stats.ad*(1+P.bonusAttackPct))<=2);
  assert.ok(!boosted.critical);await s.stop();await s.page.screenshot({path:path+'/slow-passive.png'});
  const tr=await s.trace();assert.ok(tr.poses.some(p=>p.tick>=mark.tick&&p.source?.column===2),'actual AA attack pose missing');return {baselineTicks,baseline:baseline.map(e=>e.text),passive:boosted.text,slowDamage:s.damageAfter(slowMark,target).map(e=>e.text)};
 });
 // Clear W and CC before the Q reset comparison so P cannot explain damage.
 await s.until(()=>!s.activeShots().length&&!s.dummy(target.id)?.ccType,'W and slow expired',4000);
 await s.capture('q-reset-bleed',async(mark)=>{
  const caster=s.me,aaMark=s.mark();await s.order(s.dummy(target.id),30);
  await s.until(()=>s.damageAfter(aaMark,target).length>0,'normal AA before reset');
  const before=s.damageAfter(aaMark,target)[0],qMark=s.mark(),qCommand=await s.cast('Q');
  await s.until(()=>s.me.skills.Q.active||s.damageAfter(qMark,target).length>=2,'Q armed or consumed');
  await s.until(()=>s.damageAfter(qMark,target).length>=2,'Q reset AA and bonus');
  const empowered=s.damageAfter(qMark,target).slice(0,2);await s.stop();
  const ack=s.ackTick(qMark,qCommand),windupTicks=empowered[0].tick-ack;
  assert.ok(windupTicks>=0&&windupTicks<=1,'Q did not hit in the current authority input tick: '+windupTicks);
  assert.ok(empowered[0].tick-before.tick<=6&&empowered[0].tick-before.tick<baselineTicks-4,'Q does not reset ordinary AA cooldown');
  assert.equal(s.sent.slice(mark.sent).filter(m=>m.type==='attack').length,1,'Q should reset without another mouse attack order');
  near(Number(empowered[0].text),Q.damage[4]+caster.stats.bonusAd*Q.bonusAdRatio,2,'Q independent damage');
  near(Number(empowered[1].text),caster.stats.ad,2,'reset AA after recovery');assert.ok(empowered[1].tick-empowered[0].tick>=Math.ceil(Q.recoverySeconds*30)&&empowered[1].tick-empowered[0].tick<=9);
  const qEvents=[...s.events.values()].filter(e=>!qMark.events.has(e.id)&&e.visual==='talon_q');assert.equal(qEvents.length,1);assert.equal(qEvents[0].tick,empowered[0].tick,'Q visual not on Q hit');const ready=assertReady(s,qMark,caster,qEvents[0]);
  await s.until(()=>s.damageAfter(qMark,target).length>=5,'three hero-only bleed ticks',4200);
  const bleed=s.damageAfter(qMark,target).slice(2);assert.equal(bleed.length,3,'one bleed every interval');
  for(let i=0;i<3;i++){near(Number(bleed[i].text),damage(caster,(Q.bleedDamage[4]+caster.stats.bonusAd*Q.bleedBonusAdRatio)/3),2,'bleed tick damage');if(i)near(bleed[i].tick-bleed[i-1].tick,30,2,'bleed cadence');}
  const blood=s.assertBlood(qMark,target,[empowered[0],...bleed]);near(blood[0].radius,target.radius,.01,'full Q impact blood radius');for(const e of blood.slice(1))near(e.radius,target.radius*.55,.01,'weak bleed blood radius');
  await s.page.waitForTimeout(150);await requireReadyPaint(s,qMark,ready);await requireBloodPaint(s,qMark,blood);
  assert.equal(!!s.me.skills.Q.active,false,'Q consumed once');const lunge=await requireQLunge(s,qMark,'right');
  return {baselineTicks,resetTicks:empowered[0].tick-before.tick,windupTicks,ack,readyTick:ready.tick,lunge,empowered:empowered.map(e=>e.text),bleed:bleed.map(e=>e.text),blood};
 });
 await s.clear();const lateTarget=await s.place(at(s.me,0,78));
 await s.capture('q-late-windup',async(mark)=>{
  const caster=s.me,aa=config.basicAttack;
  const first=await s.order(lateTarget,30);assert.equal(first.targetId,lateTarget.id);
  const windup=Math.min(aa.windupMax,aa.windupFactor/caster.stats.as),timerThreshold=aa.animationSeconds-Math.max(0,windup-2/30);
  await s.until(()=>s.me.anim==='attack'&&s.me.attackPhase==='windup'&&s.me.animTimer<=timerThreshold+.002&&s.damageAfter(mark,lateTarget).length===0,'last two ticks of ordinary AA windup');
  const pressedTick=s.tick,pressedTimer=s.me.animTimer,qMark=s.mark(),q=await s.cast('Q');
  await s.until(()=>s.damageAfter(mark,lateTarget).length>=3,'ordinary AA plus empowered next AA and bonus');
  const hits=s.damageAfter(mark,lateTarget).slice(0,3);await s.stop();
  const ack=s.ackTick(qMark,q),qImpact=[...s.events.values()].filter(e=>!mark.events.has(e.id)&&e.visual==='talon_q');
  assert.ok(ack<=hits[0].tick,'test Q arrived after old attack had landed; late-windup not exercised');assert.equal(qImpact.length,1,'missing unique late Q impact');const ready=assertReady(s,qMark,caster,qImpact[0]);assert.ok(ready.id<hits[0].id,'ready cue occurred after original AA; late buffering not exercised');
  assert.ok(hits[0].tick>=ack&&hits[0].tick-pressedTick<=3,'original AA delayed or lost');
  near(Number(hits[0].text),caster.stats.ad,2,'original normal AA preserved');
  near(Number(hits[1].text),Q.damage[4]+caster.stats.bonusAd*Q.bonusAdRatio,2,'independent Q hit');
  near(Number(hits[2].text),caster.stats.ad,2,'reset AA after recovery');
  assert.ok(hits[2].tick-hits[1].tick>=Math.ceil(Q.recoverySeconds*30)&&hits[2].tick-hits[1].tick<=9,'Q recovery and normal attack windup both retained');
  assert.equal(hits[1].tick,hits[0].tick,'buffered ordinary attack then Q on contact');
  assert.equal(qImpact.length,1);assert.equal(qImpact[0].tick,hits[1].tick,'Q impact attached to wrong AA');
  assert.equal(s.sent.slice(mark.sent).filter(m=>m.type==='attack').length,1,'late Q required an extra click');
  const blood=s.assertBlood(mark,lateTarget,[hits[1]]);
  await s.until(()=>!s.me.skills.Q.active,'Q consumed');await s.page.waitForTimeout(150);await requireReadyPaint(s,qMark,ready);await requireBloodPaint(s,mark,blood);const lunge=await requireQLunge(s,qMark,'right');return {pressedTick,pressedTimer,ack,readyTick:ready.tick,lunge,oldHitTick:hits[0].tick,empoweredHitTick:hits[2].tick,delta:hits[2].tick-hits[0].tick,damage:hits.map(h=>h.text),blood};
 });
 await s.clear();const rearTarget=await s.place(at(s.me,0,78));
 await s.capture('e-rear-reset',async(mark,path)=>{
  const start=s.me;await s.order(rearTarget,30);
  await s.until(()=>s.damageAfter(mark,rearTarget).length===1,'AA before E');
  const first=s.damageAfter(mark,rearTarget)[0],eMark=s.mark(),command=await s.cast('E',rearTarget,30);
  assert.equal(command.targetId,rearTarget.id);
  await s.until(()=>s.dummy(rearTarget.id)?.ccType==='silence','E silence');
  const landed=s.me,cc=s.dummy(rearTarget.id);
  near(distance(landed,rearTarget),landed.radius+rearTarget.radius+20,2,'E landing clearance');
  assert.ok(landed.x>rearTarget.x,'E blink did not land behind enemy');near(cc.ccRemaining,1,.2,'E silence duration');
  await s.page.screenshot({path:path+'/silence.png'});
  await s.until(()=>s.damageAfter(eMark,rearTarget).length===1,'E reset AA');
  const hit=s.damageAfter(eMark,rearTarget)[0];assert.ok(hit.tick-first.tick<30/Math.max(.1,start.stats.as)-3,'E AA cooldown was not reset');
  near(Number(hit.text),start.stats.ad*(1+P.bonusAttackPct)*(1+E.damageAmpPct[4]),3,'E amplified controlled AA');
  await s.stop();const tr=await s.trace();assert.ok(tr.statuses.some(p=>p.id===rearTarget.id&&p.tick>=mark.tick&&p.statuses.some(st=>st.kind==='silence')),'actual nameplate silence not painted');assert.ok(tr.poses.some(p=>p.tick>=mark.tick&&p.pose==='castE'&&p.source?.column===10),'actual E pose missing');return {start:{x:start.x,y:start.y},landing:{x:landed.x,y:landed.y},target:rearTarget.id,gap:distance(landed,rearTarget),silence:cc.ccRemaining,resetTicks:hit.tick-first.tick,hit:hit.text};
 });
 await s.clear();const comboTarget=await s.place(at(s.me,0,170));
 await s.capture('e-q-chain',async(mark)=>{
  const caster=s.me,eCommand=await s.cast('E',comboTarget,30);assert.equal(eCommand.targetId,comboTarget.id);
  await s.until(()=>s.dummy(comboTarget.id)?.ccType==='silence','E arrived and silenced target');
  await s.until(()=>s.damageAfter(mark,comboTarget).length===1,'E automatic basic attack landed');
  const landed=s.me,first=s.damageAfter(mark,comboTarget)[0],qMark=s.mark(),q=await s.cast('Q');
  await s.until(()=>s.damageAfter(qMark,comboTarget).length>=2,'Q chains immediately after E AA');
  const hits=s.damageAfter(qMark,comboTarget).slice(0,2);await s.stop();
  const delta=hits[0].tick-first.tick,ack=s.ackTick(qMark,q);
  assert.ok(delta<=6&&hits[0].tick-ack<=3,'Q following E is not responsive');
  near(Number(hits[1].text),caster.stats.ad*(1+P.bonusAttackPct)*(1+E.damageAmpPct[4]),3,'E-Q preserved silence amplification on AA');
  near(Number(hits[0].text),(Q.damage[4]+caster.stats.bonusAd*Q.bonusAdRatio)*(1+E.damageAmpPct[4]),3,'E-Q independent hit amp');
  const impact=[...s.events.values()].find(e=>!qMark.events.has(e.id)&&e.visual==='talon_q');assert.ok(impact);assert.equal(impact.tick,hits[0].tick);
  const ready=assertReady(s,qMark,landed,impact),blood=s.assertBlood(qMark,comboTarget,[hits[0]]);
  assert.equal(s.sent.slice(mark.sent).filter(m=>m.type==='attack').length,0,'E-Q must retain automatic attack target without extra click');
  await s.page.waitForTimeout(150);await requireReadyPaint(s,qMark,ready);await requireBloodPaint(s,qMark,blood);const lunge=await requireQLunge(s,qMark,'left');
  return {first:first.text,resetTicks:delta,windupTicks:hits[0].tick-ack,damage:hits.map(h=>h.text),readyTick:ready.tick,blood,lunge};
 });
}
async function rake(s){
 for(const {name,angle} of directions){
  if(process.env.QA_DIRECTION&&process.env.QA_DIRECTION!==name)continue;
  await s.clear();const caster=s.me;
  const targets=[await s.place(at(caster,angle,155)),await s.place(at(caster,angle,235))];
  await s.capture('w-'+name,async(mark,path)=>{
   const cmd=await s.cast('W',at(caster,angle,190),40);await s.stop();
   near(diff(Math.atan2(cmd.targetY-caster.y,cmd.targetX-caster.x),angle),0,.025,'actual cursor center aim');
   await s.until(()=>targets.every(t=>s.damageAfter(mark,t).length>=1),'W outgoing damage on two targets');await s.page.screenshot({path:path+'/out.png'});
   await s.until(()=>targets.every(t=>s.damageAfter(mark,t).length>=2),'W returns independently');await s.stop();
   await s.until(()=>!s.activeShots().length&&!s.latest.zones.some(z=>z.visual==='talon_w_blade'),'all W blades cleared');
   const rows=s.snapshots(mark),out=uniqueShots(rows,'talon_w_out'),back=uniqueShots(rows,'talon_w_return');
   checkFlight(out,5,720,300,caster,angle,32*Math.PI/180);checkFlight(back,5,980);
   const joins=checkImmediateReturn(rows);
   const blood=[];for(const t of targets){
    const hits=s.damageAfter(mark,t);assert.equal(hits.length,2,'W may damage each enemy only once per phase');
    near(Number(hits[0].text),damage(caster,W.outDamage[4]+caster.stats.bonusAd*W.outBonusAdRatio),2,'W1 damage');
    near(Number(hits[1].text),damage(caster,W.returnDamage[4]+caster.stats.bonusAd*W.returnBonusAdRatio),2,'W2 damage');
    assert.ok(rows.some(f=>f.players.find(p=>p.id===t.id)?.ccType==='slow'),'actual target was not slowed');blood.push(...s.assertBlood(mark,t,hits));
   }
   await s.page.waitForTimeout(130);await requireBloodPaint(s,mark,blood);const tr=await s.trace();assert.ok(tr.poses.some(p=>p.tick>=mark.tick&&p.pose==='castW'&&p.source?.column===9),'actual W pose missing');return {out:await requirePaint(s,mark,'talon_w_out',5),back:await requirePaint(s,mark,'talon_w_return',5),joins,blood,damage:targets.map(t=>s.damageAfter(mark,t).map(e=>e.text))};
  },false);
  await s.stop();await s.until(()=>!s.activeShots().length&&!s.latest.zones.some(z=>z.visual==='talon_w_blade'),'cleanup before next W',5000);
 }
 // Aim opposite lone enemy, verify misses don't apply damage/CC.
 await s.clear();const caster=s.me,t=await s.place(at(caster,Math.PI,180));
 await s.capture('w-miss',async(mark)=>{
  await s.cast('W',at(caster,0,180),40);await s.stop();
  await s.until(()=>uniqueShots(s.snapshots(mark),'talon_w_return').length===5&&!s.activeShots().length,'miss complete');
  assert.equal(s.dummy(t.id).hp,t.hp);assert.equal(s.damageAfter(mark,t).length,0);assert.equal(s.bloodAfter(mark,t).length,0);assert.ok(![...s.events.values()].some(e=>!mark.events.has(e.id)&&e.visual==='talon_blood'),'blood during a pure W miss');assert.ok(!s.dummy(t.id).ccType);await requireNoFreshBlood(s,mark);checkImmediateReturn(s.snapshots(mark));
  return {out:await requirePaint(s,mark,'talon_w_out',5),return:await requirePaint(s,mark,'talon_w_return',5)};
 });
}
async function shadow(s){
 const expected=()=>s.me.stats.ms*1.4;
 for(const [index,{name,angle}] of directions.entries()){
  if(process.env.QA_DIRECTION&&process.env.QA_DIRECTION!==name)continue;
  await s.clear();await s.until(()=>!s.me.skills.Q.active,'old Q expires',6000);const caster=s.me,t=await s.place(at(caster,angle,78));
  await s.capture('r-'+name,async(mark,path)=>{
   const fast=expected();await s.cast('R',at(caster,angle,150));await s.stop();
   await s.until(()=>s.me.invisible&&s.me.skills.R.active,'R active and invisible');near(s.me.stats.ms,fast,2,'R 40% haste');
   await s.page.screenshot({path:path+'/invisible.png'});
   await s.until(()=>s.damageAfter(mark,t).length>=1,'R outgoing target damage');
   const activeStart=s.snapshots(mark).find(f=>f.players.find(p=>p.id===caster.id)?.invisible).tick;
   if(index===0){await s.cast('R',s.me);assert.ok(s.me.invisible,'R recalled before 0.4s');await s.until(()=>s.me.skills.R.cd<=0&&s.me.skills.R.activeTimer<=2.05,'R second phase unlock');await s.cast('R',s.me);await s.stop();}
   else if(index===1){await s.until(()=>s.me.skills.R.cd<=0&&s.me.skills.R.activeTimer<=2.05,'R unlock before cancellation');await s.cast('Q',s.me);await s.stop();}
   else if(index===2){await s.until(()=>s.me.skills.R.cd<=0&&s.me.skills.R.activeTimer<=2.05,'R unlock before AA');await s.order(s.dummy(t.id),30);}
   else if(index===3){await s.until(()=>!s.me.invisible,'automatic return after timeout',3000);}
   else{await s.until(()=>s.me.skills.R.cd<=0&&s.me.skills.R.activeTimer<=2.05,'R recast unlocked');await s.cast('R',s.me);await s.stop();}
   await s.until(()=>!s.me.invisible&&!s.me.skills.R.active,'R invisibility canceled');near(s.me.stats.ms,caster.stats.ms,2,'R haste cleared');
   if(index===2)await s.stop();
   await s.until(()=>uniqueShots(s.snapshots(mark),'talon_r_return').length===12&&!s.activeShots().length,'R all 12 returned');
   const rows=s.snapshots(mark),out=uniqueShots(rows,'talon_r_out'),back=uniqueShots(rows,'talon_r_return');
   checkFlight(out,12,950,320,caster);checkFlight(back,12,1150);
   const a=out.map(p=>Math.atan2(p.vy,p.vx)).sort((a,b)=>a-b);
   for(let i=0;i<12;i++)near((a[(i+1)%12]-a[i]+2*Math.PI)%(2*Math.PI),2*Math.PI/12,.015,'radial blade spacing');
   const returned=rows.find(f=>!f.players.find(p=>p.id===caster.id)?.invisible&&f.tick>activeStart);
   if(index===3)near(returned.tick-activeStart,75,3,'2.5s timeout');
   else assert.ok(returned.tick-activeStart>=11&&returned.tick-activeStart<75,'manual/cancel return timing');
   const hit=damage(caster,R.damage[2]+caster.stats.bonusAd*R.bonusAdRatio),hits=s.damageAfter(mark,t).filter(e=>Math.abs(Number(e.text)-hit)<=2);
   assert.equal(hits.length,2,'independent R outward and returning damage; no multiblade stacking');const blood=s.assertBlood(mark,t,hits);await s.page.waitForTimeout(130);await requireBloodPaint(s,mark,blood);
   const tr=await s.trace();assert.ok(tr.poses.some(p=>p.tick>=mark.tick&&p.alpha<.6&&p.source),'actual composited invisible hero pose absent');assert.ok(tr.poses.some(p=>p.tick>=mark.tick&&p.pose==='castR'&&p.source?.column===11),'actual R pose missing');
   return {out:await requirePaint(s,mark,'talon_r_out',12),back:await requirePaint(s,mark,'talon_r_return',12),parked:await requirePaint(s,mark,'talon_r_blade',12),invisibleTicks:returned.tick-activeStart,damage:hits.map(e=>e.text),blood,recall:index===1?'Q cancel':index===2?'AA cancel':index===3?'timeout':'manual'};
  },false);
  await s.stop();await s.until(()=>!s.me.skills.R.active&&!s.activeShots().length,'cleanup before next R',6000);
 }
 await s.clear();await s.until(()=>!s.me.skills.Q.active,'prior Q expires',6000);
 await s.capture('r-move',async(mark)=>{
  const base=s.me;await s.cast('R',base);await s.until(()=>s.me.invisible,'R move activated');
  await s.order(at(base,0,185));await s.until(()=>s.me.anim==='walk','R permits movement');
  const t0=s.tick,p0=s.me;await s.until(()=>s.tick>=t0+12,'12 movement ticks');
  const p1=s.me;assert.ok(p1.invisible&&p1.anim==='walk','moving cancels stealth unexpectedly');
  assert.ok(distance(p0,p1)>base.stats.ms*(s.tick-t0)/30*1.18,'actual movement does not reflect active haste');
  await s.stop();await s.until(()=>s.me.skills.R.activeTimer<=2.05&&s.me.skills.R.cd<=0,'R return unlocked');
  await s.cast('R',s.me);await s.stop();await s.until(()=>!s.me.invisible&&!s.activeShots().length&&uniqueShots(s.snapshots(mark),'talon_r_return').length===12,'moving R returns all knives');
  assert.ok(![...s.events.values()].some(e=>!mark.events.has(e.id)&&e.visual==='talon_blood'),'R move without targets produced blood');await requireNoFreshBlood(s,mark);return {walkDistance:distance(p0,p1),baseSpeed:base.stats.ms,boostedSpeed:p1.stats.ms,out:await requirePaint(s,mark,'talon_r_out',12),back:await requirePaint(s,mark,'talon_r_return',12)};
 });
}
async function wall(s){
 // Approach the bridge's upper bound through real movement; E must land in
 // its legal rear semicircle or reject, never through the wall.
 const start=s.me;await s.order({x:start.x,y:340});await s.until(()=>Math.abs(s.me.y-340)<10,'approach top lane',4000);await s.stop();await s.page.waitForTimeout(250);await s.order({x:s.me.x,y:230});await s.until(()=>Math.abs(s.me.y-230)<10,'arrive near top wall',3000);await s.stop();
 const target=await s.place({x:s.me.x+80,y:211});
 await s.capture('e-wall',async(mark)=>{
  const before=s.me,cmd=await s.cast('E',target,30);assert.equal(cmd.targetId,target.id);
  await s.page.waitForTimeout(350);await s.stop();
  const effect=[...s.events.values()].find(e=>!mark.events.has(e.id)&&e.visual==='talon_e');
  const landing=s.me;assert.ok(landing.y>=180+landing.radius-.2,'E entered upper wall');
  if(effect){const gap=distance({x:effect.x2,y:effect.y2},target);near(gap,before.radius+target.radius+20,2,'wall-safe gap');assert.ok(effect.y2>=180+before.radius-.2,'illegal E effect landing');}
  else assert.ok(distance(before,landing)<3,'rejected E moved hero');
  return {landing:{x:landing.x,y:landing.y},accepted:!!effect,target:{x:target.x,y:target.y}};
 });
}
async function supplement(s){
 const base=s.me,targets=[await s.place(at(base,0,155)),await s.place(at(base,Math.PI,155))],outside=await s.place(at(base,0,420));
 await s.capture('r-multiple-miss',async(mark,path)=>{
  await s.cast('R',base);await s.stop();await s.until(()=>s.me.invisible&&targets.every(t=>s.damageAfter(mark,t).length===1),'outgoing ring hits two opposing targets');
  await s.page.screenshot({path:path+'/haste.png'});
  await s.until(()=>s.me.skills.R.cd<=0&&s.me.skills.R.activeTimer<=2.05,'R unlock');await s.cast('R',s.me);await s.stop();
  await s.until(()=>targets.every(t=>s.damageAfter(mark,t).length===2)&&!s.activeShots().length,'independent R returns to both targets');
  assert.equal(s.dummy(outside.id).hp,outside.hp,'out-of-ring target must miss');assert.equal(s.bloodAfter(mark,outside).length,0);const blood=targets.flatMap(t=>s.assertBlood(mark,t,s.damageAfter(mark,t)));await s.page.waitForTimeout(130);await requireBloodPaint(s,mark,blood);
  const tr=await s.trace();assert.ok(tr.statuses.some(p=>p.id===base.id&&p.tick>=mark.tick&&p.statuses.some(st=>st.kind==='haste')),'actual R haste nameplate absent');
  return {damage:targets.map(t=>s.damageAfter(mark,t).map(e=>e.text)),outside:0,out:await requirePaint(s,mark,'talon_r_out',12),back:await requirePaint(s,mark,'talon_r_return',12)};
 });
 await s.clear();await s.order({x:s.me.x,y:340});await s.until(()=>Math.abs(s.me.y-340)<10,'approach north wall',4000);await s.stop();await s.page.waitForTimeout(250);
 await s.order({x:s.me.x,y:220});await s.until(()=>Math.abs(s.me.y-220)<10,'near north wall');await s.stop();
 await s.capture('w-wall',async(mark)=>{
  await s.cast('W',at(s.me,-Math.PI/2,180),40);await s.stop();
  await s.until(()=>uniqueShots(s.snapshots(mark),'talon_w_return').length===5&&!s.activeShots().length,'all wall-clipped W blades return');
  const rows=s.snapshots(mark),joins=checkImmediateReturn(rows),ends=rows.flatMap(f=>(f.projectileEnds??[]).filter(p=>p.visual==='talon_w_out'));
  assert.ok(ends.length>=5&&ends.every(x=>x.y>=180+W.corridorRadius-.2&&x.y<225),'W wall endpoint outside playable area');
  return {joins,out:await requirePaint(s,mark,'talon_w_out',5),back:await requirePaint(s,mark,'talon_w_return',5),minAuthorityY:Math.min(...ends.map(x=>x.y))};
 });
 await s.capture('r-wall',async(mark)=>{
  const caster=s.me;await s.cast('R',caster);await s.stop();
  await s.until(()=>s.latest.zones.filter(z=>z.visual==='talon_r_blade').length===12,'all wall-clipped R blades park');
  const z=s.latest.zones.filter(z=>z.visual==='talon_r_blade');assert.ok(z.every(x=>x.y>=180+R.corridorRadius-.2),'R wall endpoint entered terrain');
  assert.ok(z.some(x=>distance(x,caster)<R.range-30),'R failed to clip on wall');
  await s.until(()=>s.me.skills.R.cd<=0&&s.me.skills.R.activeTimer<=2.05,'R wall recast ready');await s.cast('R',s.me);await s.stop();
  await s.until(()=>uniqueShots(s.snapshots(mark),'talon_r_return').length===12&&!s.activeShots().length,'wall ring returns all blades');
  const rows=s.snapshots(mark),out=uniqueShots(rows,'talon_r_out'),back=uniqueShots(rows,'talon_r_return');assert.equal(out.length,12);assert.equal(back.length,12);
  return {out:await requirePaint(s,mark,'talon_r_out',12),parked:await requirePaint(s,mark,'talon_r_blade',12),back:await requirePaint(s,mark,'talon_r_return',12),subTickOut:out.filter(p=>p.endedAtTick!==undefined).length,subTickReturn:back.filter(p=>p.endedAtTick!==undefined).length,minAuthorityY:Math.min(...z.map(x=>x.y))};
 });
}
const groups={walk,combat,rake,shadow,wall,supplement};
try{
 for(const mode of modes)for(const [name,run] of Object.entries(groups)){
  if(process.env.QA_SCENARIO&&!process.env.QA_SCENARIO.split(',').includes(name))continue;
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1}),s=new Session(page,mode);
  try{await s.prepare();await run(s);}
  catch(e){console.error(mode,name,String(e));report.push({mode,scenario:name,status:'failed',error:String(e),errors:s.errors,closed:s.closed});}
  finally{await page.close();await writeFile(output+'/report.json',JSON.stringify(report,null,2));}
 }
}finally{await browser.close();}
assert.ok(report.length>0&&report.every(r=>r.status==='passed'),'Talon actual acceptance failed or no cases ran');
