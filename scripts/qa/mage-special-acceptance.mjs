import {decodeObservedFrame} from './snapshotWire.mjs';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const cases=[['annie','down'],['swain','up'],['syndra','down'],['syndra','up'],['veigar','right'],['veigar','up'],['morgana','right'],['lux','right']];
const url=process.env.QA_URL??'http://127.0.0.1:5302',out=process.env.QA_OUTPUT??'logs/mage-special';assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);await mkdir(out,{recursive:true});const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});const rows=[];
try{for(const [hero,dir] of cases){
 const angle={right:0,down:Math.PI/2,up:-Math.PI/2}[dir],dx=Math.cos(angle),dy=Math.sin(angle);
 const page=await b.newPage({viewport:{width:1440,height:1060}});let latest;const errors=[],events=[];
 page.on('pageerror',e=>errors.push(String(e)));page.on('websocket',ws=>ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m;if(m.effects)events.push(...m.effects);}catch{}}));
 const me=()=>latest?.players.find(p=>p.championId===hero&&!p.trainingDummy),d=()=>latest?.players.find(p=>p.trainingDummy);
 const until=async(fn,name)=>{for(let i=0;i<220;i++){if(await fn())return;await page.waitForTimeout(25);}throw Error(name)};
 const world=async(x,y)=>{const f=await page.evaluate(()=>window.__battleFrames.at(-1));return {x:(x-f.originX)*f.zoom,y:(y-f.originY)*f.zoom}};
 async function press(k,x,y){let s=await world(x,y);await page.mouse.move(s.x,s.y);await page.keyboard.press(k);}
 const r={hero,dir,errors};
 try{
 await page.addInitScript(()=>{window.__battleFrames=[];window.__heroPaint=[];});await page.goto(url+'/?artLab='+hero+'&renderer=webgl');
 await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');await until(()=>page.evaluate(()=>window.__battleFrames.length>0),'camera');
 await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await until(()=>latest.training.dummies===0,'clear');
 await page.locator('#dev-place').click();const p=me(),s=await world(p.x+dx*165,p.y+dy*165);await page.mouse.click(s.x,s.y);await page.locator('#dev-toggle').click();await until(()=>!!d(),'dummy');
 const t=d(),pre=me().skills.passiveStacks??0,hp=t.hp;
 if(hero==='annie'){
  assert.equal(pre,me().skills.passiveMaxStacks);await press('q',t.x,t.y-30);await until(()=>d()?.ccType==='stun','P empowered Q stun');r.passiveAfter=me().skills.passiveStacks;assert.equal(r.passiveAfter,0);
  await page.waitForTimeout(500);await press('e',me().x,me().y-25);await until(()=>me().shield>0,'E shield');
 }else if(hero==='swain'){
  await press('w',t.x,t.y);await until(()=>d().hp<hp&&events.some(e=>e.visual==='swain_p'),'W up damage and soul collect');r.passiveAfter=me().skills.passiveStacks;
 }else if(hero==='syndra'){
  await press('q',t.x,t.y);await until(()=>latest.zones.some(z=>z.visual==='syndra_sphere'),'Q sphere');const afterQ=d().hp;
  await press('w',t.x,t.y);await page.waitForTimeout(250);await press('w',t.x,t.y);await until(()=>d().hp<afterQ&&events.some(e=>e.visual==='syndra_w'),'vertical W sphere lands and damages');
  r.passiveAfter=me().skills.passiveStacks;assert.ok(r.passiveAfter>pre);
 }else if(hero==='veigar'){
  await press('e',t.x-dx*118,t.y-dy*118);await until(()=>d().ccType==='stun'&&latest.zones.some(z=>z.visual==='veigar_e_cage'),'rim stun');
  r.passiveAfter=me().skills.passiveStacks;assert.ok(r.passiveAfter>pre);
 }else if(hero==='morgana'){
  await press('e',me().x,me().y-25);await until(()=>me().magicShield>0,'magic shield actual');
  r.magicShield=me().magicShield;
  await press('r',me().x,me().y-25);await until(()=>me().skills.R.active,'R active');await until(()=>d().ccType==='stun','R linked stun');r.passiveEvents=events.filter(e=>e.visual==='morgana_p').length;
 }else if(hero==='lux'){
  await press('w',t.x,t.y-35);await until(()=>me().shield>0,'W self shield');r.shield=me().shield;await page.waitForTimeout(1150);
  await press('q',t.x,t.y-35);await until(()=>d().hp<hp,'Q hit');r.passiveEvents=events.filter(e=>e.visual==='lux_p').length;
 }
 await page.screenshot({path:out+'/'+hero+'-'+dir+'.png'});r.pass=errors.length===0;
 }catch(e){r.pass=false;r.failure=String(e);await page.screenshot({path:out+'/'+hero+'-'+dir+'-failed.png'}).catch(()=>{});}
 rows.push(r);console.log(JSON.stringify(r));await writeFile(out+'/summary.json',JSON.stringify(rows,null,2));await page.close();
}}finally{await b.close();}
