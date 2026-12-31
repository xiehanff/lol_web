import {decodeObservedFrame} from './snapshotWire.mjs';
// Run on a separate empty ART_LAB_WEB_PORT / ART_LAB_SERVER_PORT instance.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const url=process.env.QA_URL??'http://127.0.0.1:5301';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/,'private loopback only');
const dir=process.env.QA_OUTPUT??'logs/hero-acceptance/follow-target-switch';await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const report=[];
try{
 for(const mode of ['webgl','canvas']){
   const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
   let latest;const packets=[],sent=[],errors=[],disconnects=[];
   page.on('pageerror',e=>errors.push(String(e)));page.on('websocket',ws=>{
     ws.on('close',()=>disconnects.push(Date.now()));ws.on('framesent',f=>{try{sent.push(JSON.parse(f.payload));}catch{}});
     ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot'){latest=m;packets.push(m)}}catch{}})
   });
   const me=()=>latest?.players.find(p=>p.championId==='vi'&&!p.trainingDummy);
   const dummies=()=>latest?.players.filter(p=>p.trainingDummy)??[];
   const until=async(fn,label)=>{for(let i=0;i<600;i++){if(await fn())return;await page.waitForTimeout(20);}throw Error(mode+': '+label)};
   const point=(x,y)=>{const p=me(),z=1.08,w=1440,h=900;const cx=Math.max(0,Math.min(7200-w/z,p.x-w/z/2));const cy=Math.max(-80,Math.min(1160-h/z+130,p.y-h/z/2+65));return {x:(x-cx)*z,y:(y-cy)*z};};
   try{
    await page.goto(url+'/?artLab=vi&renderer='+mode);
    await until(()=>me()?.level===18&&dummies().length===3,'training ready');
    const backend=await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':c.getContext('2d')?'canvas':'unknown');assert.equal(backend,mode);
    await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();
    await until(()=>dummies().length===0,'clear');await page.waitForTimeout(500);
    const place=async(dx)=>{await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();const p=point(me().x+dx,me().y);await page.mouse.click(p.x,p.y);await page.locator('#dev-toggle').click();};
    await place(70);await until(()=>dummies().length===1,'dummy A');
    await place(265);await until(()=>dummies().length===2,'dummy B');
    const [a,b]=dummies().sort((x,y)=>x.x-y.x);
    const get=id=>latest.players.find(p=>p.id===id);
    await page.screenshot({path:dir+'/'+mode+'-before.png'});
    const click=point(a.x,a.y-40);await page.mouse.click(click.x,click.y,{button:'right'});
    await until(()=>sent.some(m=>m.type==='attack'&&m.targetId===a.id),'real attack A command');
    await until(()=>get(a.id).hp<a.hp,'attack A impact');
    const beforeA=get(a.id).hp,beforeB=get(b.id).hp;
    const ptr=point(b.x,b.y-40);await page.mouse.move(ptr.x,ptr.y);await page.keyboard.press('r');
    await until(()=>sent.some(m=>m.type==='cast'&&m.skill==='R'&&m.targetId===b.id),'real R on B');
    await until(()=>get(b.id).hp<beforeB,'B R impact');
    const impactA=get(a.id).hp,impactB=get(b.id).hp;
    await page.screenshot({path:dir+'/'+mode+'-impact.png'});
    await until(()=>get(b.id).hp<impactB,'B takes follow AA');
    const afterA=get(a.id).hp,afterB=get(b.id).hp;
    assert.ok(impactA<beforeA,'path impact on A');assert.ok(afterA>=impactA,'A must not receive renewed AA');
    assert.ok(afterB<impactB);assert.equal(errors.length,0);assert.equal(disconnects.length,0);
    await page.screenshot({path:dir+'/'+mode+'-follow.png'});
    const line={mode,a:a.id,b:b.id,beforeA,beforeB,impactA,impactB,afterA,afterB,commands:sent.filter(m=>m.type==='attack'||m.type==='cast'),errors,disconnects};
    report.push(line);console.log(JSON.stringify(line));await writeFile(dir+'/'+mode+'-snapshots.json',JSON.stringify(packets));
   }finally{await page.close();}
 }
}finally{await browser.close();await writeFile(dir+'/report.json',JSON.stringify(report,null,2));}
