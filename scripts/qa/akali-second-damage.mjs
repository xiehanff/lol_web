import {decodeObservedFrame} from './snapshotWire.mjs';
// Exercise real E→E and R→R from mouse/key inputs in private training.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5321';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const dir=process.env.QA_OUTPUT??'logs/hero-acceptance/akali-second-damage';await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const results=[];
try{
 for(const mode of ['webgl','canvas']){
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  let latest;const events=new Map(),sent=[],errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('framesent',f=>{try{sent.push(JSON.parse(f.payload));}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m;for(const e of m.effects??[])events.set(e.id,e);}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId==='akali'&&!p.trainingDummy);
  const dummy=()=>latest?.players.find(p=>p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<400;i++){if(fn())return;await page.waitForTimeout(20);}throw Error(mode+' '+label);};
  const point=(x,y)=>{const p=me(),z=1.08,w=1440,h=900;const cx=Math.max(0,Math.min(7200-w/z,p.x-w/z/2)),cy=Math.max(-80,Math.min(1160-h/z+130,p.y-h/z/2+65));return{x:(x-cx)*z,y:(y-cy)*z};};
  const key=async(k,x,y)=>{const q=point(x,y);await page.mouse.move(q.x,q.y);await page.keyboard.press(k);};
  const toggle=()=>page.locator('#dev-toggle').click();
  const clear=async()=>{await toggle();await page.locator('#dev-clear').click();await toggle();await until(()=>latest.training.dummies===0,'clear');};
  const place=async()=>{const p=me();await toggle();await page.locator('#dev-place').click();const q=point(p.x+180,p.y);await page.mouse.click(q.x,q.y);await toggle();await until(()=>dummy(),'dummy');};
  const dmgAfter=ids=>[...events.values()].filter(e=>!ids.has(e.id)&&e.kind==='dmg'&&e.dmgType==='magic'&&Math.hypot(e.x-dummy().x,e.y-dummy().y)<70);
  try{
   await page.goto(url+'/?artLab=akali&renderer='+mode);await until(()=>me()?.level===18&&latest.training?.dummies===3,'training');
   await clear();await place();
   const start={...me()},t={...dummy()};
   await key('e',t.x,t.y-28);
   await until(()=>me().skills.E.markedCast?.targetId===t.id&&!me().dashKind,'E1 mark');
   const eBefore=new Set(events.keys()),eHp=dummy().hp;
   await key('e',t.x,t.y-28);
   await until(()=>dmgAfter(eBefore).length>0&&!me().dashKind,'E2 damage');
   const e2=Number(dmgAfter(eBefore)[0].text),eExpected=(309.6+start.stats.bonusAd*.936)*(1+start.stats.skillAmpPct)*100/(100+t.stats.mr);
   assert.ok(Math.abs(e2-eExpected)<=2,'E2 damage '+e2+' expected '+eExpected);
   await page.screenshot({path:dir+'/'+mode+'-e2.png'});
   await page.keyboard.press('s');await clear();await place();
   const rTarget={...dummy()};
   await key('r',rTarget.x,rTarget.y-35);
   await until(()=>me().skills.R.active&&!me().dashKind&&me().skills.R.cd<=0,'R2 unlocked');
   await page.keyboard.press('s');
   const rBefore=new Set(events.keys()),rHp=dummy().hp,full=dummy().maxHp,rMe={...me()};
   await key('r',rMe.x-300,rMe.y-28);
   await until(()=>dmgAfter(rBefore).length>0&&!me().dashKind,'R2 damage');
   const r2=Number(dmgAfter(rBefore)[0].text),rExpected=(262.2+rMe.stats.bonusAd*.69)*(1+rMe.stats.skillAmpPct)*100/(100+rTarget.stats.mr)*(1+1.5*Math.min(1,(1-rHp/full)/.7));
   assert.ok(Math.abs(r2-rExpected)<=3,'R2 damage '+r2+' expected '+rExpected);
   assert.equal(errors.length,0);
   await page.screenshot({path:dir+'/'+mode+'-r2.png'});
   const row={mode,e2,eExpected,r2,rExpected,eHp,rHp,errors};results.push(row);console.log(JSON.stringify(row));
  }finally{await writeFile(dir+'/'+mode+'-events.json',JSON.stringify({events:[...events.values()],sent}));await page.close();}
 }
}finally{await browser.close();await writeFile(dir+'/report.json',JSON.stringify(results,null,2));}
