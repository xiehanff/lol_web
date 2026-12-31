import {decodeObservedFrame} from './snapshotWire.mjs';
// Real Talon Q target/auto-attack reset acceptance. Use an isolated Art Lab
// candidate and install install-talon-trace.mjs before running. No live-room mutation.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile,readFile} from 'node:fs/promises';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5302';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const output=process.env.QA_OUTPUT??'logs/hero-acceptance/talon-q-targets';
const config=JSON.parse(await readFile(process.env.QA_CONFIG??new URL('../../server/src/config/talon.json',import.meta.url),'utf8')),skills=config.skills;
assert.ok(skills.Q.params.recoverySeconds>0);
const modes=process.env.QA_RENDERER?[process.env.QA_RENDERER]:['webgl','canvas'];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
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
    const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){this.latest=m;this.packets.push(m);}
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
 ackTick(mark,command){const snap=this.snapshots(mark).find(f=>(f.inputAck??0)>=command.seq);assert.ok(snap,'command was not acknowledged by authority');return snap.tick;}

}
try{
 for(const mode of modes){
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  const s=new Session(page,mode);
  const cases=[];
  try{
    await s.prepare();
    const fresh=async()=>{await s.clear();await s.stop();await page.waitForTimeout(100);};
    const hit=async(d)=>{const hp=s.dummy(d.id).hp;const msg=await s.order(d,40);assert.equal(msg.type,'attack');assert.equal(msg.targetId,d.id);await s.until(()=>s.dummy(d.id).hp<hp,'first AA hits');};
    const qImpact=async(d,mark,label)=>{
      const hp=s.dummy(d.id).hp,cast=await s.cast('Q',s.dummy(d.id),40);
      assert.equal(cast.targetId,d.id,'Q pointer must resolve actual target');
      await s.until(()=>{const a=s.me.talonAttackArt;return a?.qTick>=mark.tick&&a.normalTick>a.qTick&&[...s.events.values()].some(e=>!mark.events.has(e.id)&&e.visual==='talon_q'&&distance(e,d)<4);},'Q and natural AA damage in '+label);
      const impact=[...s.events.values()].find(e=>!mark.events.has(e.id)&&e.visual==='talon_q'&&distance(e,d)<4);
      assert.ok(s.dummy(d.id).hp<hp,'scope real HP decreased');
      const ack=s.ackTick(mark,cast);assert.ok(impact.tick>=ack&&impact.tick-ack<=1,'instant Q damage');
      const art=s.me.talonAttackArt,aa=config.basicAttack;
      assert.equal(art.recoveryUntilTick-art.qTick,Math.ceil(skills.Q.params.recoverySeconds*30-1e-8));
      const windup=Math.ceil(Math.min(aa.windupMax,aa.windupFactor/s.me.stats.as)*30-1e-8);
      assert.ok(art.normalTick-art.recoveryUntilTick>=windup);
      if(art.preQTick>=mark.tick-30)assert.ok(art.normalTick-art.preQTick>=Math.floor(30/s.me.stats.as)-1,'Q cannot accelerate AA');
      const sent=s.sent.slice(mark.sent);assert.equal(sent.filter(m=>m.type==='attack').length,0,'no separate mouse attack');
      assert.ok(!s.errors.length&&!s.closed);
      await page.screenshot({path:output+'/'+mode+'-'+label+'.png'});
      return{mode,scenario:label,target:d.id,cast,ackTick:ack,impactTick:impact.tick,seconds:(impact.tick-ack)/30,healthBefore:hp,healthAfter:s.dummy(d.id).hp,additionalAttacks:0,errors:s.errors,closed:s.closed};
    };
    for(const order of ['move','stop']){
      await fresh();const a=await s.place({x:s.me.x+50,y:s.me.y});await hit(a);
      if(order==='move'){
        const moved=await s.order({x:s.me.x-150,y:s.me.y});assert.equal(moved.type,'move');
      }else await s.stop();
      const mark=s.mark();cases.push(await qImpact(a,mark,'aa-'+order+'-hover-q'));
    }
    await fresh();const b=await s.place({x:s.me.x+50,y:s.me.y});
    assert.ok(s.latest.training.noCooldown,'QA requires training no cooldown');
    const empty=await s.cast('Q',{x:s.me.x-300,y:s.me.y},0);assert.equal(empty.targetId,undefined);
    await s.until(()=>s.me.skills.Q.active,'empty Q armed');
    const refresh=s.mark();cases.push(await qImpact(b,refresh,'already-armed-refresh-hover-q'));
    await fresh();const a=await s.place({x:s.me.x+45,y:s.me.y-40}),next=await s.place({x:s.me.x+53,y:s.me.y+40});
    const ground=await s.point({x:s.me.x+240,y:s.me.y});
    const seq=s.sent.length;await page.keyboard.press('a');await page.mouse.click(ground.x,ground.y);
    await s.until(()=>s.sent.slice(seq).some(m=>m.type==='attack_move'),'actual attack move');
    const mark=s.mark();cases.push(await qImpact(next,mark,'attack-move-hover-q-B'));
    await fresh();const old=await s.place({x:s.me.x+42,y:s.me.y-45}),other=await s.place({x:s.me.x+50,y:s.me.y+50});
    const beforeFirst=s.mark();await hit(old);
    const first=s.damageAfter(beforeFirst,old).at(-1);assert.ok(first,'real A normal AA event');
    const afterOld=s.dummy(old.id).hp;
    const move=await s.order({x:s.me.x-60,y:s.me.y+20});assert.equal(move.type,'move');
    const secondMark=s.mark(),row=await qImpact(other,secondMark,'old-A-move-hover-B-q');
    assert.equal(s.dummy(old.id).hp,afterOld,'must not resume old A');
    const between=(row.impactTick-first.tick)/30;
    assert.ok(between<1/s.me.stats.as,'AA A to actual Q B hit interval must beat natural AA cycle');
    cases.push({...row,firstAttackTarget:old.id,firstAttackTick:first.tick,firstToQHitSeconds:between,oldTargetHPBeforeQ:afterOld,oldTargetHPAfterQ:s.dummy(old.id).hp});
    report.push(...cases);for(const row of cases)console.log(JSON.stringify(row));
  }finally{await page.close();await writeFile(output+'/'+mode+'-snapshots.json',JSON.stringify(s.packets));}
 }
}finally{await browser.close();await writeFile(output+'/report.json',JSON.stringify(report,null,2));}
