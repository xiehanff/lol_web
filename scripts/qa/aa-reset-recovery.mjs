import {decodeObservedFrame} from './snapshotWire.mjs';
// Real Talon Q target/auto-attack reset acceptance. Use an isolated Art Lab
// candidate and install install-talon-trace.mjs before running. No live-room mutation.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile,readFile} from 'node:fs/promises';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5302';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const output=process.env.QA_OUTPUT??'logs/hero-acceptance/instant-aa-reset';
const modes=process.env.QA_RENDERER?[process.env.QA_RENDERER]:['webgl','canvas'];
const cases=[['vi','E'],['malphite','W'],['blitzcrank','E'],['garen','Q'],['leona','Q'],['xinzhao','Q']];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
await mkdir(output,{recursive:true});
const report=[];
class Session{
 constructor(page,mode,hero){this.hero=hero;this.page=page;this.mode=mode;this.latest=null;this.packets=[];this.events=new Map();this.sent=[];this.errors=[];this.closed=0;}
 get me(){return this.latest?.players.find(p=>p.championId===this.hero&&!p.trainingDummy);}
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
  await this.page.goto(url+'/?artLab='+this.hero+'&renderer='+this.mode);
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
  return [...this.events.values()].filter(e=>!mark.events.has(e.id)&&e.kind==='dmg'&&Math.abs(e.x-target.x)<18&&Math.abs(e.y-target.y+28)<12);
 }
 ackTick(mark,command){const snap=this.snapshots(mark).find(f=>(f.inputAck??0)>=command.seq);assert.ok(snap,'command was not acknowledged by authority');return snap.tick;}

}
try{
  for(const mode of modes)for(const [hero,skill] of cases){
    const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
    const s=new Session(page,mode,hero);
    try{
      await s.prepare();const a=await s.place({x:s.me.x+50,y:s.me.y});
      const mark=s.mark(),msg=await s.order(a,40);assert.equal(msg.type,'attack');
      await s.until(()=>s.damageAfter(mark,a).length>0,'ordinary first hit');
      const first=s.damageAfter(mark,a)[0],qMark=s.mark(),cast=await s.cast(skill,a,40);
      await s.until(()=>s.damageAfter(qMark,a).length>0,'actual reset damage');
      const hit=s.damageAfter(qMark,a)[0],ack=s.ackTick(qMark,cast);
      const stats=JSON.parse(await readFile(new URL('../../server/src/config/'+hero+'.json',import.meta.url),'utf8')).basicAttack;
      const windup=Math.ceil(Math.min(stats.windupMax,stats.windupFactor/s.me.stats.as)*30-1e-8);
      assert.ok(hit.tick-ack>=windup-1&&hit.tick-ack<=windup+2,'reset must retain normal AA windup, not old cooldown');
      assert.ok(s.snapshots(qMark).some(f=>f.players.some(p=>p.id===s.me.id&&p.attackPhase==='windup')),'actual windup absent');
      assert.ok(s.sent.slice(qMark.sent).filter(m=>m.type==='attack').length===0,'reset AA should resume automatically');
      assert.ok(!s.errors.length&&!s.closed);
      const result={hero,skill,mode,firstTick:first.tick,resetTick:hit.tick,ack,resetMs:(hit.tick-ack)*1000/30,actualDamage:hit.text,errors:s.errors};
      report.push(result);console.log(JSON.stringify(result));
      await page.screenshot({path:output+'/'+mode+'-'+hero+'.png'});
    }finally{await page.close();}
  }
}finally{await browser.close();await writeFile(output+'/report.json',JSON.stringify(report,null,2));}
