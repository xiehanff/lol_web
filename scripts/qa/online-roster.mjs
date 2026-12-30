// Actual production lobby acceptance in a private loopback environment.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5316';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/,'private loopback only');
const health=await fetch(url+'/health').then(r=>r.json());
assert.equal(health.players,0,'run on an empty isolated service');
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const contexts=[],errors=[];
try{
  const open=async()=>{
    const context=await browser.newContext({viewport:{width:1400,height:900}});contexts.push(context);
    const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
    await page.goto(url);
    await page.locator('.status-badge .connected').waitFor({timeout:15000});
    return page;
  };
  const count=(page,n)=>page.waitForFunction(n=>document.querySelector('.online-roster h2 span')?.textContent===n+' 人',n,{timeout:10000});
  const a=await open();await count(a,1);
  const b=await open();await count(a,2);await count(b,2);
  await b.locator('#lb-username').fill('验收玩家乙');
  await b.locator('[data-action=rename]').click();
  await a.locator('.online-roster li').filter({hasText:'验收玩家乙'}).waitFor();
  await b.locator('[data-action=training]').click();
  await b.locator('[data-action=start]').waitFor();
  await count(a,2);
  const c=await open();await count(a,3);await count(c,3);
  if(process.env.QA_SCREENSHOT)await a.screenshot({path:process.env.QA_SCREENSHOT});
  await contexts[2].close();await count(a,2);
  await b.locator('[data-action=leave]').click();await count(b,2);
  await contexts[1].close();await count(a,1);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS: Chrome lobby 1→2→3→2→1, nickname, training room, return and disconnect');
}finally{await browser.close();}
