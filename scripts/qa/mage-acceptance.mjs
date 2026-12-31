import {decodeObservedFrame} from './snapshotWire.mjs';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5302',out=process.env.QA_OUTPUT??'logs/mage-qa';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const heroes=process.env.QA_HERO?.split(',')??['ahri','annie','swain','syndra','veigar','morgana','lux'];
const dirs=process.env.QA_DIR?.split(',')??['right','down','left','up'];
const angles={right:0,down:Math.PI/2,left:Math.PI,up:-Math.PI/2};
await mkdir(out,{recursive:true});
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const results=[];
try{
for(const hero of heroes)for(const dir of dirs){
 const angle=angles[dir],dx=Math.cos(angle),dy=Math.sin(angle),p=await b.newPage({viewport:{width:1440,height:1060},deviceScaleFactor:1});
 const events=[],casts=[],snapshots=[],errors=[];let latest;const report={hero,dir,skills:{},errors};
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('websocket',ws=>{
 ws.on('framesent',f=>{try{let m=JSON.parse(f.payload);if(m.type==='cast')casts.push(m);}catch{}});
 ws.on('framereceived',f=>{try{let m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;snapshots.push(m);if(snapshots.length>600)snapshots.shift();}if(m.effects)events.push(...m.effects);}catch{}});
 });
 const me=()=>latest?.players.find(q=>q.championId===hero&&!q.trainingDummy),target=()=>latest?.players.find(q=>q.trainingDummy);
 const until=async(fn,label)=>{for(let i=0;i<200;i++){if(await fn())return;await p.waitForTimeout(20);}throw Error(label)};
 const frame=()=>p.evaluate(()=>window.__battleFrames.at(-1));
 const screen=async(x,y)=>{const f=await frame();return {x:(x-f.originX)*f.zoom,y:(y-f.originY)*f.zoom}};
 const cap=name=>p.screenshot({path:out+'/'+hero+'-'+dir+'-'+name+'.png'});
 async function place(dist){
  await p.locator('#dev-toggle').click();await p.locator('#dev-clear').click();await until(()=>latest.training.dummies===0,'clear');
  await p.locator('#dev-place').click();let player=me(),s=await screen(player.x+dx*dist,player.y+dy*dist);await p.mouse.click(s.x,s.y);
  await p.locator('#dev-toggle').click();await until(()=>latest.training.dummies===1,'place');
 }
 async function aim(type){
  const t=target(),player=me();
  const s=await screen(type==='self'?player.x:t.x,type==='self'?player.y-30:type==='ground'?t.y:t.y-35);
  await p.mouse.move(s.x,s.y);
  return s;
 }
 async function cast(key,type='body',wait=420,recast=false){
  const from=events.length,c=casts.length,tick=latest.tick,hp=target()?.hp;
  await aim(type);await p.keyboard.press(key.toLowerCase());await p.waitForTimeout(80);await cap(key+'-first');
  await p.waitForTimeout(wait);await cap(key+'-mid');
  if(recast){await aim(type);await p.keyboard.press(key.toLowerCase());await p.waitForTimeout(280);await cap(key+'-recast');}
  const s=snapshots.filter(q=>q.tick>=tick);
  const proj=[...new Set(s.flatMap(q=>q.projectiles.filter(z=>z.ownerId===me().id).map(z=>z.visual??z.kind)))];
  const acts=[...new Set(s.map(q=>q.players.find(z=>z.id===me().id)?.anim))];
  report.skills[key]={sent:casts.length>c,projectiles:proj,events:events.slice(from).map(z=>z.visual??z.kind),hit:target()?.hp<hp,active:!!me().skills[key]?.active,poses:acts};
 }
 try{
  await p.addInitScript(()=>{window.__battleFrames=[];window.__heroPaint=[];});
  await p.goto(url+'/?artLab='+hero+'&renderer=webgl');
  await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');await until(()=>p.evaluate(()=>window.__battleFrames.length>0),'camera');
  assert.ok(await p.locator('#game-canvas').evaluate(c=>!!(c.getContext('webgl2')||c.getContext('webgl'))));
  // No target in the way while walking. Capture all four gait frames via real render trace.
  await p.locator('#dev-toggle').click();await p.locator('#dev-clear').click();await p.locator('#dev-toggle').click();await until(()=>latest.training.dummies===0,'clear walk');
  await cap('idle');
  const a=me(),move=await screen(a.x+dx*250,a.y+dy*250);await p.mouse.click(move.x,move.y,{button:'right'});
  await until(()=>me()?.anim==='walk','walk');for(let i=0;i<5;i++){await p.waitForTimeout(120);await cap('walk-'+i);}
  await p.keyboard.press('s');await until(()=>me()?.anim==='idle','stop');
  const poses=await p.evaluate(()=>window.__heroPaint); report.walk={dirs:[...new Set(poses.filter(x=>x.anim==='walk').map(x=>x.direction))],frames:[...new Set(poses.filter(x=>x.anim==='walk').map(x=>x.pose))]};
  // AA with stationary target.
  await place(130);const s=await aim('body'),hp=target().hp;await p.mouse.click(s.x,s.y,{button:'right'});
  await until(()=>target()?.hp<hp,'AA hit');await cap('AA-hit');await p.keyboard.press('s');report.aa=true;
  await p.waitForTimeout(300);
  for(const key of ['Q','W','E','R']){
   await place(145);
   let type='body',wait=470,recast=false;
   if(key==='W'){
    if(hero==='ahri')type='self';
    if(['swain','veigar','morgana'].includes(hero)){type='ground';wait=1780;}
    if(hero==='syndra'){await cast('Q','ground',750);type='ground';recast=true;wait=200;}
   }
   if(key==='Q'&&hero==='syndra'){type='ground';wait=850;}
   if(key==='E'){
    if(['annie','morgana'].includes(hero))type='self';
    if(hero==='veigar'){type='ground';wait=1000;}
    if(hero==='lux'){type='ground';wait=800;recast=true;}
    if(hero==='swain'){wait=850;recast=true;}
   }
   if(key==='R'){
    if(hero==='annie')type='ground';
    if(['swain','morgana'].includes(hero)){type='self';wait=1800;if(hero==='swain')recast=true;}
    if(hero==='lux')wait=800;
   }
   await cast(key,type,wait,recast);
   await p.keyboard.press('s');await p.waitForTimeout(350);
  }
  const paint=await p.evaluate(()=>window.__heroPaint);
  report.poseFrames=[...new Set(paint.map(x=>x.pose))];report.pass=errors.length===0&&Object.values(report.skills).every(s=>s.sent);
 }catch(e){report.failure=String(e);report.pass=false;await cap('failed').catch(()=>{});}
 const trace=await p.evaluate(()=>({heroPaint:window.__heroPaint,battleFrames:window.__battleFrames})).catch(()=>null);
 await writeFile(out+'/'+hero+'-'+dir+'.json',JSON.stringify({report,casts,events,trace}));results.push(report);
 console.log(JSON.stringify(report));await writeFile(out+'/summary.json',JSON.stringify(results,null,2));await p.close();
}
}finally{await b.close();}
