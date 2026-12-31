import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {decodeObservedFrame} from './snapshotWire.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5299',out=process.env.QA_OUTPUT??'logs/hero-acceptance/janna/team';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const errors=[];
const until=async(fn,label)=>{for(let i=0;i<1000;i++){if(await fn())return;await new Promise(r=>setTimeout(r,30));}throw Error(label);};
async function make(){
 const page=await browser.newPage({viewport:{width:1280,height:800}});let room,latest,id;
 const sent=[],frames=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('websocket',ws=>{
  ws.on('framesent',f=>{try{sent.push(JSON.parse(f.payload));}catch{}});
  ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m?.type==='room_state')room=m.room;else if(m?.type==='snapshot'){latest=m;frames.push(m);}else if(m?.type==='welcome')id=m.playerId;}catch(e){errors.push(String(e));}});
 });
 await page.addInitScript(()=>{window.__pixelTrace=[];});
 await page.goto(url);await page.locator('.status-dot.connected').waitFor();await page.locator('#loading-screen').waitFor({state:'hidden'});
 return {page,sent,frames,get room(){return room;},get latest(){return latest;},get id(){return id;},me:()=>latest?.players.find(p=>p.id===id)};
}
try{
 const host=await make(),ally=await make(),enemy=await make();
 await host.page.locator('[data-action=create]').click();await until(()=>host.room?.id,'room');
 await host.page.locator('[data-action=champion][data-champ=janna]').click();
 await ally.page.locator('[data-action=join]').click();await until(()=>host.room?.members.length===2,'ally');
 await enemy.page.locator('[data-action=join]').click();await until(()=>host.room?.members.length===3,'opponent');
 for(const [c,h,t] of [[host,'janna','blue'],[ally,'vayne','blue'],[enemy,'lux','red']]){
  await c.page.locator('[data-action=champion][data-champ='+h+']').click();
  await c.page.locator('[data-action=team][data-team='+t+']').click();
  await c.page.locator('[data-action=ready]').click();
 }
 await until(()=>host.room?.members.every(p=>p.ready),'all ready');
 await host.page.locator('[data-action=start]').click();
 await until(()=>host.me()&&ally.me()&&enemy.me(),'battle joined');
 await Promise.all([host.page.locator('#loading-screen').waitFor({state:'hidden'}),ally.page.locator('#loading-screen').waitFor({state:'hidden'}),enemy.page.locator('#loading-screen').waitFor({state:'hidden'})]);

 if(!host.me().skills.E.rank)await host.page.locator('[data-lvl=E]').click();
 await until(()=>host.me().skills.E.rank>0,'E learned');
 const target=()=>host.latest.players.find(p=>p.id===ally.id);
 const screen=async(x,y)=>{const p=host.me(),z=1.08;const cx=Math.max(0,Math.min(7200-1280/z,p.x-1280/z/2));const cy=Math.max(-80,Math.min(1160-800/z+130,p.y-800/z/2+65));return{x:(x-cx)*z,y:(y-cy)*z};};
 const initial=target(),p=host.me();assert.ok(Math.hypot(initial.x-p.x,initial.y-p.y)<420,'ally within shield range');
 const pt=await screen(initial.x,initial.y-25);
 await host.page.mouse.move(pt.x,pt.y);await host.page.keyboard.press('e');
 await until(()=>ally.me()?.shield>0&&target()?.shield>0,'E shield observed on both clients');
 const cast=host.sent.filter(m=>m.type==='cast'&&m.skill==='E').at(-1);assert.equal(cast.targetId,ally.id);
 assert.equal(host.me().shield,0);
 await host.page.screenshot({path:out+'/janna-shields-ally.png'});await ally.page.screenshot({path:out+'/ally-shield.png'});
 const q=host.me(),a=target(),dx=a.x-q.x,dy=a.y-q.y,len=Math.hypot(dx,dy);
 const dest=await screen(a.x+dx/Math.max(1,len)*100,a.y+dy/Math.max(1,len)*100);
 await host.page.mouse.click(dest.x,dest.y,{button:'right'});
 await until(()=>host.me()?.statuses?.some(s=>s.kind==='haste')||host.me()?.moveSpeedBonusActive,'Tailwind speed');
 await host.page.keyboard.press('s');
 assert.deepEqual(errors,[]);
 await writeFile(out+'/report.json',JSON.stringify({host:host.id,ally:ally.id,enemy:enemy.id,shield:target().shield,cast,tailwind:true,errors,hostFrames:host.frames.slice(-120),allyFrames:ally.frames.slice(-120)},null,2));
 console.log('P movement and E ally shield observed by two actual browsers');
}catch(e){for(const [i,p] of browser.contexts().flatMap(c=>c.pages()).entries())await p.screenshot({path:out+'/failure-'+i+'.png'}).catch(()=>{});throw e;}finally{await browser.close();}
