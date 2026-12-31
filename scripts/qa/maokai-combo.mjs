import {decodeObservedFrame} from './snapshotWire.mjs';
// Real training inputs; verify independent sapling damage and W→Q displacement.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5321';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const dir=process.env.QA_OUTPUT??'logs/hero-acceptance/maokai-combo';await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const report=[];
try{
 for(const mode of ['webgl','canvas']){
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  let latest;const packets=[],effects=new Map(),sent=[],errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('framesent',f=>{try{sent.push(JSON.parse(f.payload))}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;packets.push(m)}for(const e of m.effects??[])effects.set(e.id,e);}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId==='maokai'&&!p.trainingDummy);
  const dummy=()=>latest?.players.find(p=>p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<400;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(mode+': '+label);};
  const point=async(x,y)=>{const p=me(),z=1.08,w=1440,h=900;const cx=Math.max(0,Math.min(7200-w/z,p.x-w/z/2)),cy=Math.max(-80,Math.min(1160-h/z+130,p.y-h/z/2+65));return{x:(x-cx)*z,y:(y-cy)*z};};
  const tap=async(key,x,y)=>{const q=await point(x,y);await page.mouse.move(q.x,q.y);await page.keyboard.press(key);};
  const toggle=()=>page.locator('#dev-toggle').click();
  const traps=()=>latest.zones.filter(z=>z.visual.startsWith('maokai_e_'));
  const place=async(x,y)=>{await toggle();await page.locator('#dev-place').click();const q=await point(x,y);await page.mouse.click(q.x,q.y);await toggle();await until(()=>dummy(),'dummy placed');};
  try{
   await page.goto(url+'/?artLab=maokai&renderer='+mode);
   await until(()=>me()?.level===18&&latest.training?.dummies===3,'training ready');
   await page.waitForTimeout(300);
   const actual=await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown');assert.equal(actual,mode);
   await toggle();await page.locator('#dev-clear').click();await toggle();await until(()=>latest.training.dummies===0,'clear');
   const p=me(),x=p.x+220,y=p.y;
   for(let i=0;i<3;i++){await tap('e',x,y);await page.waitForTimeout(380);}
   await until(()=>traps().length===3,'three independent traps');
   await page.waitForTimeout(700);
   const trap=traps()[0],ids=traps().map(z=>z.id);assert.equal(new Set(ids).size,3);
   await page.screenshot({path:dir+'/'+mode+'-three-saplings.png'});
   const prior=new Set(effects.keys());
   await place(trap.x,trap.y);
   await until(()=>traps().length===0,'all exploded');
   await until(()=>[...effects.values()].filter(e=>!prior.has(e.id)&&e.visual==='maokai_e'&&e.kind==='hero_area').length===3,'three explosions');
   const fresh=[...effects.values()].filter(e=>!prior.has(e.id));
   const hits=fresh.filter(e=>e.kind==='dmg'&&Math.hypot(e.x-dummy().x,e.y-dummy().y)<70);
   assert.equal(hits.length,3,'three distinct damage events');assert.ok(hits.every(h=>Number(h.text)>0));
   await page.screenshot({path:dir+'/'+mode+'-sapling-damage.png'});
   const target={...dummy()},start={...me()};
   await tap('w',target.x,target.y-38);
   await until(()=>sent.some(m=>m.type==='cast'&&m.skill==='W'&&m.targetId===target.id),'W target');
   await until(()=>!me().dashKind&&me().x>target.x+me().radius+target.radius+20-4&&dummy().ccType==='root','W arrived behind');
   const landed={...me()};
   console.log(mode, 'saplings',hits.map(h=>h.text),'W',start.x,target.x,landed.x);
   await tap('q',start.x,start.y);
   await until(()=>sent.some(m=>m.type==='cast'&&m.skill==='Q'),'Q command');
   await until(()=>dummy().x<target.x-25,'Q knocked target toward start');
   const knocked={...dummy()};
   assert.equal(errors.length,0);
   const row={mode,trapIds:ids,damage:hits.map(h=>h.text),target:target.x,start:start.x,landed:landed.x,knocked:knocked.x,errors};
   report.push(row);console.log(JSON.stringify(row));
   await page.screenshot({path:dir+'/'+mode+'-w-q.png'});
   await writeFile(dir+'/'+mode+'-packets.json',JSON.stringify(packets));
  }finally{await writeFile(dir+'/'+mode+'-packets.json',JSON.stringify(packets));await page.close();}
 }
}finally{await browser.close();await writeFile(dir+'/report.json',JSON.stringify(report,null,2));}
