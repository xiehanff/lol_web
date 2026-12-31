// Real local Art Lab and PRD lobby; fake peer only for incompatible handshakes.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const {WebSocketServer}=createRequire(new URL('../../server/package.json',import.meta.url))('ws');
const art=process.env.QA_ART_URL??'http://127.0.0.1:5441',prd=process.env.QA_URL??'http://127.0.0.1:5443';
assert.match(art,/^http:\/\/127\.0\.0\.1:\d+$/);assert.match(prd,/^http:\/\/127\.0\.0\.1:\d+$/);
const out=process.env.QA_OUTPUT??'logs/protocol-entrypoints';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const errors=[],wss=new WebSocketServer({host:'127.0.0.1',port:0});
await new Promise(r=>wss.once('listening',r));
const watch=page=>page.on('pageerror',e=>errors.push(String(e)));
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  watch(page);await page.goto(art+'/art-lab.html');
  await page.waitForFunction(()=>document.querySelectorAll('#roster [data-hero]').length===26,{},{timeout:35000});
  assert.match(await page.locator('#connection').innerText(),/已连接/);
  await page.locator('[data-hero=lux]').click();await page.locator('#facing').selectOption('up');await page.locator('#step').click();
  assert.match(await page.locator('#hero-name').innerText(),/光辉/);
  await page.screenshot({path:out+'/art-roster.png'});
  await page.locator('#battle-mode').click();
  await page.frameLocator('#battle-frame iframe').locator('#game-canvas').waitFor({timeout:35000});
  await page.waitForFunction(()=>document.querySelector('#battle-status')?.textContent?.includes('已就绪'),{},{timeout:35000});
  await page.screenshot({path:out+'/art-battle.png'});
  await page.locator('#pose-mode').click();assert.equal(await page.locator('#battle-frame iframe').count(),0);
  await page.close();console.log('ART LAB: 26 heroes, pose controls and real private training');
  for(const mode of ['old-welcome','server-error','close-only']){
    let attempts=0;
    const handler=ws=>{attempts++;ws.on('message',raw=>{
      if(JSON.parse(raw).type!=='hello')return;
      if(mode==='old-welcome')ws.send(JSON.stringify({type:'lobby_welcome'}));
      if(mode==='server-error'){ws.send(JSON.stringify({type:'lobby_error',code:'protocol_mismatch',message:'游戏已更新，请重新加载网页'}));ws.close(1013,'');}
      if(mode==='close-only')ws.close(1013,'snapshot protocol mismatch');
    });};
    wss.on('connection',handler);
    const p=await browser.newPage();watch(p);
    await p.goto(prd);await p.locator('.status-dot.connected').waitFor();
    await p.locator('#lb-url').fill('ws://127.0.0.1:'+wss.address().port);await p.locator('[data-action=reconnect]').click();
    await p.locator('.room-error').filter({hasText:/刷新|重新加载/}).waitFor({timeout:8000});
    await p.waitForTimeout(2200);
    assert.equal(attempts,1,mode+' retried unexpectedly');
    assert.equal(await p.locator('.status-dot.disconnected').count(),1);
    assert.equal(await p.locator('.reconnect-notice').count(),0,'must not promise an automatic reconnect after protocol rejection');
    await p.screenshot({path:out+'/reject-'+mode+'.png'});
    await p.locator('#lb-url').fill(prd.replace('http','ws')+'/ws');await p.locator('[data-action=reconnect]').click();
    await p.locator('.status-dot.connected').waitFor();
    await p.close();wss.off('connection',handler);
    console.log('PROTOCOL: '+mode+' displays error, no retry, manual reconnect works');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();for(const c of wss.clients)c.terminate();await new Promise(r=>wss.close(r));}
