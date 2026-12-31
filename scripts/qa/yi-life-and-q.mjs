import {decodeObservedFrame} from './snapshotWire.mjs';
// Real keyboard/mouse → server skills → animated battle snapshots. The private
// fixture calls real applyCC/applyDamage via training restore for lifecycle tests.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5331',mode=process.env.QA_RENDERER??'webgl',out=process.env.QA_OUTPUT??'logs/yi-life/'+mode;
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});await mkdir(out,{recursive:true});
const records=[];
try{
for(const [dir,a] of [['right',0],['down',Math.PI/2],['left',Math.PI],['up',-Math.PI/2]]){
 const pg=await b.newPage({viewport:{width:1440,height:1060},deviceScaleFactor:mode==='webgl'?2:1});let latest,closed=0;const events=[],errors=[];
 pg.on('pageerror',e=>errors.push(String(e)));pg.on('websocket',ws=>{ws.on('close',()=>closed++);ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m;if(m.effects)events.push(...m.effects);}catch{}})});
 await pg.addInitScript(()=>{window.__yiCamera={};window.__yiPaint=[];window.__yiShell=[];window.__yiGlow=[];});
 const me=()=>latest?.players.find(p=>p.championId==='masteryi'&&!p.trainingDummy),dummy=()=>latest?.players.find(p=>p.trainingDummy);
 const until=async(fn,label)=>{for(let i=0;i<350;i++){if(await fn())return;await pg.waitForTimeout(20);}throw Error(mode+'/'+dir+'/'+label);};
 const screen=async(x,y)=>{const f=await pg.evaluate(()=>window.__yiCamera);return{x:(x-f.originX)*f.zoom,y:(y-f.originY)*f.zoom};};
 const cap=name=>pg.screenshot({path:out+'/'+dir+'-'+name+'.png'});
 const clear=()=>pg.evaluate(()=>{window.__yiPaint.length=window.__yiShell.length=window.__yiGlow.length=0;});
 const still=()=>pg.evaluate(()=>window.__yiShell.length);
 async function target(){const t=dummy(),pt=await screen(t.x,t.y-40);await pg.mouse.move(pt.x,pt.y);return pt;}
 try{
 await pg.goto(url+'/?artLab=masteryi&renderer='+mode);await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');await until(()=>pg.evaluate(()=>window.__yiCamera.zoom),'camera');
 assert.equal(await pg.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':'canvas'),mode);
 await pg.locator('#dev-toggle').click();await pg.locator('#dev-clear').click();await until(()=>latest?.training?.dummies===0,'clear');await pg.locator('#dev-place').click();
 const p=me(),spot=await screen(p.x+Math.cos(a)*90,p.y+Math.sin(a)*90);await pg.mouse.click(spot.x,spot.y);await pg.locator('#dev-toggle').click();await until(()=>dummy(),'dummy');
 const pt=await target();await pg.mouse.click(pt.x,pt.y,{button:'right'});
 await until(()=>events.some(e=>e.visual==='masteryi_p'),'actual double strike passive');await cap('p');
 await pg.keyboard.press('s');let start=events.length;await target();await pg.keyboard.press('q');await until(()=>me()?.skills.Q.active,'Q active');await cap('q');await until(()=>!me()?.skills.Q.active&&events.slice(start).some(e=>e.visual==='masteryi_q'),'Q impact');
 await pg.keyboard.press('s');await pg.keyboard.press('r');await until(()=>me()?.skills.R.active,'R active');
 start=events.length;await target();await pg.keyboard.press('q');await until(()=>me()?.skills.Q.active&&me()?.skills.R.active,'R Q active');await cap('r-q');await until(()=>events.slice(start).some(e=>e.visual==='masteryi_q')&&!me()?.skills.Q.active,'R Q impact');
 await pg.keyboard.press('s');await clear();await pg.keyboard.press('w');await until(()=>me()?.skills.W.active,'W active for stun');await until(()=>pg.evaluate(()=>window.__yiShell.length>4),'W drawing');await cap('pre-stun');
 await pg.locator('#dev-toggle').click();await pg.locator('#dev-restore').click(); // isolated fixture applies actual stun
 await until(()=>!me()?.skills.W.active&&me()?.ccType==='stun','server stun cancels W');await pg.locator('#dev-toggle').click();await pg.waitForTimeout(160);await cap('stun');
 const count=await still();await pg.waitForTimeout(120);assert.equal(await still(),count,'stale green shield after stun');
 await until(()=>!me()?.ccType,'stun ends');await clear();await pg.keyboard.press('w');await until(()=>me()?.skills.W.active,'second W');await until(()=>pg.evaluate(()=>window.__yiShell.length>4),'W drawing before death');await cap('pre-death');
 await pg.locator('#dev-toggle').click();await pg.locator('#dev-restore').click(); // isolated fixture applies real lethal damage
 await until(()=>!me()?.alive&&!me()?.skills.W.active,'server death clears W');await pg.waitForTimeout(200);await cap('death');
 const deadCount=await still();await pg.waitForTimeout(120);assert.equal(await still(),deadCount,'stale green shield after death');
 const result={mode,dir,passive:true,q:true,rQ:true,stun:true,death:true,errors,closed};assert.equal(errors.length,0);assert.equal(closed,0);
 records.push(result);console.log(JSON.stringify(result));await writeFile(out+'/'+dir+'.json',JSON.stringify({result,events}));
 }catch(e){await cap('failure').catch(()=>{});throw e;}finally{await pg.close();}
}
}finally{await b.close();await writeFile(out+'/report.json',JSON.stringify(records,null,2))}
