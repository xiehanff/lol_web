import {decodeObservedFrame} from './snapshotWire.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5391',out=process.env.QA_OUTPUT??'/tmp/fullscreen-qa';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const rows=[];
const isFull=()=>document.fullscreenElement===document.documentElement;
const canvasMatchesViewport=()=>{const c=document.querySelector('#game-canvas');return c.width===innerWidth&&c.height===innerHeight;};
try{
 for(const renderer of ['webgl','canvas']){
  const page=await browser.newPage({viewport:{width:1280,height:800},screen:{width:1600,height:1000},deviceScaleFactor:1});
  const errors=[];let latest,connections=0;
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   connections++;
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m;}catch{}});
  });
  try{
   await page.goto(root+'/?renderer='+renderer);
   await page.locator('[data-action=training]').waitFor();
   await page.waitForFunction(()=>!document.querySelector('[data-action=training]')?.disabled);
   const lobby=page.locator('.lobby-header-tools [data-fullscreen-toggle]');
   const battle=page.locator('.top-right-tools [data-fullscreen-toggle]');
   const enter=async button=>{
    await button.click();
    await page.waitForFunction(isFull);
    await button.getByText('退出全屏',{exact:true}).waitFor();
    await page.waitForFunction(canvasMatchesViewport);
   };
   const exit=async button=>{
    if(button)await button.click();else await page.evaluate(()=>document.exitFullscreen());
    await page.waitForFunction(()=>!document.fullscreenElement);
    await page.waitForFunction(canvasMatchesViewport);
   };
   await page.screenshot({path:out+'/'+renderer+'-lobby.png'});
   assert.equal(await page.evaluate(isFull),false);
   // Fullscreen must survive entering the real training room.
   await page.locator('[data-action=training]').click();
   await page.locator('[data-action=start]').click();
   await battle.waitFor();
   await battle.getByText('退出全屏',{exact:true}).waitFor();
   await page.waitForFunction(isFull);
   const ready=async()=>{for(let i=0;i<200;i++){if(latest?.players.some(p=>!p.trainingDummy))return;await page.waitForTimeout(50);}throw Error('No training snapshot');};
   await ready();
   const player=latest.players.find(p=>!p.trainingDummy),tick=latest.tick;
   const socketCount=connections;
   // Exercise a real viewport change while fullscreen (headless Chrome
   // otherwise keeps the emulated viewport fixed).
   await page.setViewportSize({width:1600,height:1000});
   await page.waitForFunction(canvasMatchesViewport);
   await page.screenshot({path:out+'/'+renderer+'-battle.png'});
   await page.mouse.click(350,460,{button:'right'});
   let moved=false;
   for(let i=0;i<100;i++){
    const current=latest?.players.find(p=>p.id===player.id);
    if(current&&Math.hypot(current.x-player.x,current.y-player.y)>10){moved=true;break;}
    await page.waitForTimeout(25);
   }
   assert.ok(moved,'fullscreen battle movement did not reach server');
   await exit(battle);
   await battle.getByText('全屏游玩',{exact:true}).waitFor();
   await enter(battle);
   // External exit (browser Escape also triggers this fullscreenchange).
   await exit();
   await battle.getByText('全屏游玩',{exact:true}).waitFor();
   await enter(battle);
   // Modal HUD remains operable in fullscreen.
   await page.locator('#btn-leave-room').click();
   const dialog=page.locator('dialog.leave-room-dialog');
   await dialog.waitFor();
   await dialog.locator('[value=cancel]').click();
   await dialog.waitFor({state:'detached'});
   await page.waitForTimeout(500);
   assert.equal(connections,socketCount,'fullscreen reconnected');
   assert.equal(latest.players.find(p=>!p.trainingDummy).id,player.id);
   assert.ok(latest.tick>tick,'battle stopped');
   await page.locator('#btn-leave-room').click();
   await dialog.locator('[value=confirm]').click();
   await lobby.getByText('退出全屏',{exact:true}).waitFor();
   await exit(lobby);
   await lobby.getByText('全屏游玩',{exact:true}).waitFor();
   // A rejection must be visible and the user must be able to retry.
   await page.evaluate(()=>{window.originalFullscreen=document.documentElement.requestFullscreen;document.documentElement.requestFullscreen=()=>Promise.reject(new DOMException('Denied','NotAllowedError'));});
   await lobby.click();
   await page.locator('.fullscreen-notice').waitFor();
   assert.equal(await page.evaluate(isFull),false);
   await page.evaluate(()=>{document.documentElement.requestFullscreen=window.originalFullscreen;});
   await enter(lobby);
   await exit(lobby);
   await page.locator('.fullscreen-notice').waitFor({state:'hidden'});
   assert.deepEqual(errors,[]);
   rows.push({renderer,connections,initialTick:tick,playerId:player.id,passed:true,moved,screenshots:2});
   console.log(JSON.stringify(rows.at(-1)));
  }finally{await page.close();}
 }
 // In a disabled context the control is hidden, not a broken action.
 const page=await browser.newPage();
 await page.addInitScript(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false}));
 await page.goto(root);
 await page.locator('[data-action=training]').waitFor();
 assert.equal(await page.locator('.lobby-header-tools [data-fullscreen-toggle]').isVisible(),false);
 await page.close();
 rows.push({unsupportedHidden:true});
}finally{await browser.close();await writeFile(out+'/report.json',JSON.stringify(rows,null,2));}
