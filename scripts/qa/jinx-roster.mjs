import {decodeObservedFrame} from './snapshotWire.mjs';
// Real input, real authoritative room, both renderer paths. No direct cast injection.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const mode=process.env.QA_RENDERER??'webgl',root=process.env.QA_URL??'http://127.0.0.1:5306',out=process.env.QA_OUTPUT??'/tmp/jinx-roster';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const rows=[];await mkdir(out,{recursive:true});
try{
for(const [dir,dx,dy] of [['right',1,0],['down',0,1],['up',0,-1],['left',-1,0]]){
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:mode==='webgl'?2:1});
  await page.addInitScript(()=>{window.__aimTrace=[];window.__jinxActors=[];window.__jinxGuides=[]});
  let latest;const casts=[],errors=[],allShots=[],effects=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
    ws.on('framereceived',f=>{try{let m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;allShots.push(...m.projectiles);if(allShots.length>3000)allShots.splice(0,1000);}
      if(m.type==='effect')effects.push(m);}catch{}});
    ws.on('framesent',f=>{try{let m=JSON.parse(f.payload);if(m.type==='cast'||m.type==='attack')casts.push(m);}catch{}})
  });
  const me=()=>latest?.players.find(p=>p.championId==='jinx'&&!p.trainingDummy);
  const until=async(fn,label)=>{for(let i=0;i<300;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(dir+': '+label)};
  const screenshot=async name=>page.screenshot({path:out+'/'+dir+'-'+name+'.png'});
  try{
    await page.goto(root+'/?artLab=jinx&renderer='+mode);
    await until(()=>me()?.level===18&&latest?.training?.dummies===3,'ready');
    assert.equal(await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown'),mode);
    const clear=async()=>{await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===0,'clear')};
    await clear();
    const rect=await page.locator('#game-canvas').boundingBox();
    const pt=async (d,h=0)=>{const f=await page.evaluate(()=>window.__aimTrace.at(-1));return {x:rect.x+f.me.x+dx*d*f.zoom,y:rect.y+f.me.y+dy*d*f.zoom-h*f.zoom}};
    const origin={x:me().x,y:me().y};
    // Natural gait with both weapons; capture actual 4-frame cycle.
    for(const weapon of ['minigun','rocket']){
      if(weapon==='rocket'){await page.keyboard.press('q');await until(()=>me()?.skills.Q.active,'Q rocket toggle')}
      const actorStart=await page.evaluate(()=>window.__jinxActors.length);
      let move=await pt(250);
      await page.mouse.click(move.x,move.y,{button:'right'});
      await until(()=>me()?.anim==='walk','walk '+weapon);
      await page.waitForTimeout(580);
      await screenshot('walk-'+weapon);
      await page.keyboard.press('s');await until(()=>me()?.anim==='idle','idle '+weapon);
      await screenshot('idle-'+weapon);
      const actors=await page.evaluate(i=>window.__jinxActors.slice(i),actorStart);
      const walkFrames=new Set(actors.filter(a=>a.spriteDirection===dir&&a.frame.startsWith('walk')).map(a=>a.frame));
      assert.equal(walkFrames.size,4,weapon+' incomplete real gait');
      // Return to the open central spawn before starting the next direction.
      const f=await page.evaluate(()=>window.__aimTrace.at(-1));
      await page.mouse.click(rect.x+f.me.x+(origin.x-me().x)*f.zoom,rect.y+f.me.y+(origin.y-me().y)*f.zoom,{button:'right'});
      await until(()=>Math.hypot(origin.x-me().x,origin.y-me().y)<12,'return center');
      await page.keyboard.press('s');await until(()=>me()?.anim==='idle','return idle');
    }
    // True minigun / rocket attack (within attack range).
    const place=await pt(225);
    await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();await page.mouse.click(place.x,place.y);
    await page.locator('#dev-toggle').click();await until(()=>latest?.training?.dummies===1,'dummy');
    const dummy=latest.players.find(p=>p.trainingDummy);const target=()=>latest.players.find(p=>p.id===dummy.id);
    const aim=()=>pt(Math.hypot(target().x-me().x,target().y-me().y),40);
    for(const weapon of ['rocket','minigun']){
      if(weapon==='minigun'){await page.keyboard.press('s');await until(()=>me()?.anim==='idle','before minigun');await page.waitForTimeout(250);await page.keyboard.press('q');await until(()=>!me()?.skills.Q.active,'minigun toggle')}
      let at=await aim(),hp=target().hp,shotCount=allShots.length;
      await page.mouse.click(at.x,at.y,{button:'right'});
      await until(()=>allShots.slice(shotCount).some(p=>p.visual=== (weapon==='rocket'?'jinx_rocket_aa':'jinx_aa')||weapon==='minigun'&&p.kind==='hero_aa'),'actual '+weapon+' projectile');
      await screenshot('aa-'+weapon);await until(()=>target().hp<hp,'actual AA damage');
      await page.keyboard.press('s');await until(()=>me()?.anim==='idle','AA stop');await page.waitForTimeout(250);
    }
    // W and R: committed cursor into target body.
    for(const key of ['w','r']){
      let at=await aim(),hp=target().hp,shotCount=allShots.length;
      await page.mouse.move(at.x,at.y);await page.keyboard.press(key);
      if(key==='w'){await until(()=>me()?.skills.W.active,'windup');await screenshot('w-windup')}
      await until(()=>allShots.slice(shotCount).some(p=>p.visual==='jinx_'+key),'actual '+key+' projectile');await screenshot(key+'-flight');
      await until(()=>target().hp<hp,key+' damage');await page.keyboard.press('s');await page.waitForTimeout(350);
    }
    const at=await pt(Math.hypot(target().x-me().x,target().y-me().y)),hp=target().hp;
    await page.mouse.move(at.x,at.y);await page.keyboard.press('e');
    await until(()=>latest.zones?.some(z=>z.visual==='jinx_e_trap'),'E trap');await screenshot('e-arm');
    await until(()=>target().hp<hp,'E arm + trigger damage');await screenshot('e-trigger');
    assert.equal(errors.length,0);
    const report={dir,renderer:mode,aa:true,q:true,w:true,e:true,r:true,walkModes:2,casts:casts.length,errors};
    rows.push(report);await writeFile(out+'/'+dir+'.json',JSON.stringify(report,null,2));console.log(report);
  }catch(e){await writeFile(out+'/'+dir+'-failure.json',JSON.stringify({error:String(e),casts,shots:allShots.slice(-50),me:me(),latest},null,2));throw e}finally{await page.close()}
}
}finally{await browser.close();await writeFile(out+'/summary.json',JSON.stringify(rows,null,2))}
