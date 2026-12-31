// Real two-browser test against a private PRD endpoint; disturb only a local
// asset request, never an active public room. Run against a fresh test server.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {SnapshotStream} from '../../shared/network/snapshotStream.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5445',out=process.env.QA_OUTPUT??'logs/loading-barrier';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const health=()=>fetch(url+'/health').then(r=>r.json());assert.equal((await health()).players,0);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const errors=[],consoleErrors=[];
const make=async()=>{
  const page=await browser.newPage({viewport:{width:1440,height:900}}),requests=[],sent=[];
  let room,latest,joined=0;
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='warning'&&/missing|unavailable|失败/i.test(m.text()))consoleErrors.push(m.text());});
  page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/art/'))requests.push(new URL(r.url()).pathname);});
  page.on('websocket',ws=>{
    const stream=new SnapshotStream();
    ws.on('framesent',f=>{try{sent.push(JSON.parse(f.payload));}catch{}});
    ws.on('framereceived',f=>{const msg=stream.receive(JSON.parse(f.payload));if(msg?.type==='room_state')room=msg.room;if(msg?.type==='snapshot')latest=msg;if(msg?.type==='joined')joined++;});
  });
  return {page,requests,sent,get room(){return room;},get latest(){return latest;},get joined(){return joined;}};
};
const until=async(check,label,ms=35000)=>{
  const end=Date.now()+ms;while(Date.now()<end){if(check())return;await new Promise(r=>setTimeout(r,50));}throw Error('Timeout: '+label);
};
const start=async client=>{
  const time=Date.now();await client.page.goto(url);
  await client.page.locator('.status-dot.connected').waitFor({timeout:35000});
  await client.page.locator('#loading-screen').waitFor({state:'hidden',timeout:35000});
  assert.deepEqual([...new Set(client.requests)],['/art/lobby-roster.webp'],'home must not fetch battle assets');
  return Date.now()-time;
};
try{
  const host=await make(),guest=await make();
  const homeTimes=await Promise.all([start(host),start(guest)]);
  let failed=false,delayCount=0;
  await guest.page.route('**/art/world-units-v2/minions.webp*',async route=>{
    if(++delayCount===1)await new Promise(r=>setTimeout(r,12000));await route.continue();
  });
  await guest.page.route('**/art/world-units-v2/structures.webp*',async route=>{
    if(!failed){failed=true;await route.abort('failed');}else await route.continue();
  });
  await host.page.locator('[data-action=create]').click();
  await until(()=>host.room?.id,'host room');
  await guest.page.locator('[data-action=join]').click();
  await until(()=>host.room?.members.length===2,'two participants');
  await host.page.locator('[data-champ=lux]').click();
  await until(()=>host.room.members.some(m=>m.championId==='lux'),'hero selection');
  await host.page.locator('[data-action=ready]').click();await guest.page.locator('[data-action=ready]').click();
  await until(()=>host.room.members.every(m=>m.ready),'immediate ready');
  assert.deepEqual([...new Set(host.requests)],['/art/lobby-roster.webp']);
  assert.deepEqual([...new Set(guest.requests)],['/art/lobby-roster.webp']);
  const began=Date.now();await host.page.locator('[data-action=start]').click();
  await until(()=>host.room?.status==='loading'&&guest.room?.status==='loading','both loading');
  await guest.page.locator('#loading-retry').waitFor({state:'visible',timeout:45000});
  await until(()=>host.room?.members.filter(m=>m.loaded).length===1,'one player has loaded');
  assert.equal(host.joined,0);assert.equal(guest.joined,0);assert.equal((await health()).network.length,0,'simulation must not exist before all loaded');
  await host.page.screenshot({path:out+'/waiting-for-player.png'});
  await guest.page.screenshot({path:out+'/retry-world.png'});
  const newcomer=await make();await start(newcomer);
  const forbidden=newcomer.page.locator('[data-action=join]');
  assert.equal(await forbidden.isDisabled(),true,'newcomer must not join loading room');
  await guest.page.locator('#loading-retry').click();
  await until(()=>host.joined===1&&guest.joined===1,'synchronized joined');
  await Promise.all([host.page.locator('#loading-screen').waitFor({state:'hidden'}),guest.page.locator('#loading-screen').waitFor({state:'hidden'})]);
  assert.equal(await forbidden.isDisabled(),true,'newcomer must not join playing room');
  for(const c of [host,guest]){
    const heroes=[...new Set(c.requests.filter(p=>/\/art\/[^/]+-v2\/(atlas\.png|detail\.webp)$/.test(p)&&!p.includes('/world-units-v2/')).map(p=>p.split('/')[2]))].sort();
    assert.deepEqual(heroes,['lux-v2','vayne-v2'],'only actual roster hero art may download');
    for(const file of ['minions.webp','structures.webp','inhibitors-super.webp'])assert.ok(c.requests.includes('/art/world-units-v2/'+file));
    assert.equal(c.sent.filter(m=>m.type==='room_loaded').length,1);
  }
  await until(()=>host.latest?.minions.length&&guest.latest?.minions.length,'minions spawned',20000);
  await guest.page.screenshot({path:out+'/recovered-world.png'});
  await host.page.screenshot({path:out+'/host-battle.png'});
  assert.equal(guest.latest.structures.length>0,true);
  assert.deepEqual(errors,[]);assert.deepEqual(consoleErrors,[]);
  const report={homeMs:homeTimes,loadingMs:Date.now()-began,delayCount,failedOnce:failed,
    hostAssets:[...new Set(host.requests)],guestAssets:[...new Set(guest.requests)],minions:guest.latest.minions.length,structures:guest.latest.structures.length,
    errors,consoleErrors,joined:[host.joined,guest.joined]};
  await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();}
