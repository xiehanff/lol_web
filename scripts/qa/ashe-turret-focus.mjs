import {decodeObservedFrame} from './snapshotWire.mjs';
// Real training player, tower click, projectile confirmation and Q duration.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5397';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const output=process.env.QA_OUTPUT??'logs/hero-acceptance/ashe-turret';await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});
let snap;const errors=[],sent=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('websocket',ws=>{
  ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')snap=m;}catch{}});
  ws.on('framesent',f=>{try{sent.push(JSON.parse(f.payload));}catch{}});
});
const me=()=>snap?.players.find(p=>p.championId==='ashe'&&!p.trainingDummy);
const until=async(fn,label,ms=16000)=>{const end=Date.now()+ms;while(Date.now()<end){if(fn())return;await page.waitForTimeout(30);}throw Error(label);};
try{
  await page.goto(url+'/?artLab=ashe&renderer=webgl');
  await until(()=>me()?.level===18&&snap.training?.dummies===3,'training initial');
  await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();
  await until(()=>snap.training.dummies===0,'clear dummies');
  const tower=snap.structures.find(s=>s.team==='red'&&s.kind==='turret'&&s.alive&&!s.invulnerable);
  assert.ok(tower);
  // Camera center through real minimap; use the tower ground point (not an
  // artificial attack message) for a real enemy-click target selection.
  const mw=260,mh=Math.floor(260*1160/7200),left=1280-mw-14,top=800-mh-14;
  await page.mouse.click(left+mw*tower.x/7200,top+mh*tower.y/1160);
  await page.waitForTimeout(100);
  const camTargetX=640,camTargetY=400;
  for(const y of [camTargetY,camTargetY-25,camTargetY-48]){
    await page.mouse.click(camTargetX,y,{button:'right'});
    await page.waitForTimeout(100);
    if(sent.some(m=>m.type==='attack'&&m.targetId===tower.id))break;
  }
  assert.ok(sent.some(m=>m.type==='attack'&&m.targetId===tower.id),'tower click did not select tower');
  const hp=tower.hp;const levels=new Set();
  await until(()=>{levels.add(me()?.skills.Q.charges);return (me()?.skills.Q.charges??0)===4;},'real tower hits did not charge Q',20000);
  assert.ok(snap.structures.find(s=>s.id===tower.id).hp<hp);
  await page.screenshot({path:output+'/four-stacks.png'});
  await page.keyboard.press('q');await until(()=>me()?.skills.Q.active,'Q activation');
  const state=me().skills.Q;assert.equal(state.activeDuration,5);assert.ok(state.activeTimer>4.5);assert.equal(state.charges,0);
  await page.screenshot({path:output+'/active-five-seconds.png'});
  assert.deepEqual(errors,[]);
  const report={tower:tower.id,charges:[...levels].filter(n=>n!==undefined),towerDamage:hp-snap.structures.find(s=>s.id===tower.id).hp,duration:state.activeDuration,remaining:state.activeTimer,errors};
  await writeFile(output+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();}
