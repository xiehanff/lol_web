import {decodeObservedFrame} from './snapshotWire.mjs';
// Real training-room Q→E timing, sphere flight, and authoritative stun.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5294',mode=process.env.QA_RENDERER??'webgl';
const output=process.env.QA_OUTPUT??'logs/syndra-qe/'+mode;
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const cases=[
 {name:'fast-right',angle:0,gap:50,ball:180,target:350,hit:true},
 {name:'fast-down',angle:Math.PI/2,gap:80,ball:170,target:310,hit:true},
 {name:'fast-left',angle:Math.PI,gap:120,ball:180,target:350,hit:true},
 {name:'fast-up',angle:-Math.PI/2,gap:50,ball:170,target:310,hit:true},
 {name:'mature',angle:0,gap:520,ball:180,target:350,hit:true},
 {name:'near-combo',angle:0,gap:50,ball:140,target:200,hit:true,knock:true},
 {name:'lateral-miss',angle:0,gap:50,ball:180,target:350,off:95,hit:false},
 {name:'max-range-qe',angle:0,gap:50,ball:324,target:430,hit:true},
 {name:'out-of-e-range',angle:0,gap:50,ball:360,target:450,hit:false,noShot:true},
 {name:'e-first',angle:0,gap:50,ball:180,target:350,hit:false,noShot:true,reverse:true},
 {name:'direct-e',angle:0,gap:50,target:324,hit:false,noShot:true,direct:true},
];
const selected=process.env.QA_CASE?cases.filter(c=>process.env.QA_CASE.split(',').includes(c.name)):cases;
await mkdir(output,{recursive:true});const results=[];
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
try{
 for(const c of selected){
  const page=await browser.newPage({viewport:{width:1440,height:1050},deviceScaleFactor:mode==='webgl'?2:1});
  let latest;const packets=[],casts=[],errors=[];let disconnected=false;
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('close',()=>disconnected=true);
   ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast')casts.push({...m,at:performance.now()});}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;packets.push(m);}}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId==='syndra'&&!p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<250;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(label);};
  try{
   await page.addInitScript(()=>{window.__pixelTrace=[];});
   await page.goto(root+'/?artLab=syndra&renderer='+mode);
   await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
   await until(()=>page.evaluate(()=>!!window.__pixelView),'camera');
   await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();
   await until(()=>latest.training.dummies===0,'dummies cleared');
   const p=me(),view=await page.evaluate(()=>window.__pixelView),dx=Math.cos(c.angle),dy=Math.sin(c.angle);
   const point=(d,off=0)=>({x:(p.x+dx*d-dy*off-view.originX)*view.zoom,y:(p.y+dy*d+dx*off-view.originY)*view.zoom});
   const target=point(c.target,c.off??0);
   await page.locator('#dev-place').click();await page.mouse.click(target.x,target.y);
   await page.locator('#dev-toggle').click();await until(()=>latest.training.dummies===1,'dummy placed');
   const dummy=latest.players.find(p=>p.trainingDummy);assert.ok(dummy);
   assert.ok(Math.hypot(dummy.x-p.x-dx*c.target+dy*(c.off??0),dummy.y-p.y-dy*c.target-dx*(c.off??0))<5,'actual dummy placement');
   const ball=point(c.ball??160);await page.mouse.move(ball.x,ball.y);
   const start=packets.length,n=casts.length;
   if(c.direct)await page.keyboard.press('e');
   else{
    await page.keyboard.press(c.reverse?'e':'q');await page.waitForTimeout(c.gap);await page.keyboard.press(c.reverse?'q':'e');
   }
   await until(()=>casts.length>=n+(c.direct?1:2),'real cast packets');
   await page.waitForTimeout(750);await page.screenshot({path:output+'/'+c.name+'.png'});await page.waitForTimeout(550);
   const samples=packets.slice(start).map(s=>({tick:s.tick,target:s.players.find(p=>p.id===dummy.id),
    shots:[...s.projectiles,...(s.projectileEnds??[])].filter(p=>p.visual==='syndra_e_sphere'),
    pending:s.zones.filter(z=>z.visual==='syndra_q_warning').length,balls:s.zones.filter(z=>z.visual==='syndra_sphere').length}));
   const shot=samples.some(s=>s.shots.length>0),stun=samples.some(s=>s.target?.ccType==='stun'||s.target?.statuses?.some(t=>t.kind==='stun'));
   const knock=samples.some(s=>s.target?.ccType==='knockback'),observed={name:c.name,mode,shot,stun,knock,expected:c.hit,castGap:casts[n+1]?.at-casts[n]?.at,errors};
   await writeFile(output+'/'+c.name+'.json',JSON.stringify({observed,casts:casts.slice(n),samples}));
   assert.ok(!disconnected&&errors.length===0,'invalid browser run');
   if(c.hit){assert.ok(shot,'no E sphere projectile');assert.ok(stun,'sphere failed to stun actual dummy');}
   else{assert.equal(stun,false,'false positive stun');if(c.noShot)assert.equal(shot,false,'unexpected pushed sphere');}
   if(c.direct||c.knock)assert.ok(knock,'direct E no knockback');
   results.push({...observed,pass:true});console.log('PASS',JSON.stringify(observed));
  }catch(e){const row={name:c.name,mode,pass:false,error:String(e),errors};results.push(row);console.error('FAIL',JSON.stringify(row));}
  finally{await page.close();await writeFile(output+'/report.json',JSON.stringify(results,null,2));}
 }
}finally{await browser.close();}
if(results.some(r=>!r.pass))process.exitCode=1;
