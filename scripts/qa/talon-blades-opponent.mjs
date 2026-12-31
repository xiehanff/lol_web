import {decodeObservedFrame} from './snapshotWire.mjs';
// Real opposing browsers in a loopback DEV-authorized ordinary room. Never
// starts a server or uses training dummies/changes authority state directly.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {recordScreencast} from './record-screencast.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const base=process.env.QA_URL??'http://127.0.0.1:5351';
const wsPort=Number(process.env.QA_BACKEND_PORT??5352);
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(wsPort!==3001,'private DEV backend required');
const output=process.env.QA_OUTPUT??'logs/hero-acceptance/talon-blades/real-opponent';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const opponentMode=process.env.QA_RENDERER??'webgl',W=1600,H=1000,Z=1.08;
const until=async(fn,label,timeout=15000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,35));}throw Error(label);};
async function client(name,mode){
  const page=await browser.newPage({viewport:{width:W,height:H},deviceScaleFactor:1});
  let latest,playerId,lobby,map;
  const packets=[],sent=[],errors=[],disconnects=[];
  await page.addInitScript(port=>{
    // The normal DEV lobby initially defaults to :3001. Redirect only that
    // localhost connection to our explicitly authorized QA backend.
    const WebSocketReal=window.WebSocket;
    window.WebSocket=class extends WebSocketReal{
      constructor(url,protocols){
        const s=String(url),r=s.replace(/^ws:\/\/127\.0\.0\.1:3001(?=\/|$)/,`ws://127.0.0.1:${port}`);
        super(r,protocols);
      }
    };
    window.__talonBladeQA={frames:[],current:null,camera:null};
  },wsPort);
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
    if(new URL(ws.url()).port===new URL(base).port)return; // Vite HMR, not battle
    if(new URL(ws.url()).port!==String(wsPort)){errors.push('unexpected game endpoint');return;}
    ws.on('close',()=>disconnects.push(Date.now()));
    ws.on('framesent',f=>{try{sent.push(JSON.parse(f.payload));}catch{}});
    ws.on('framereceived',f=>{try{
      const m=decodeObservedFrame(ws,f.payload);
      if(m.type==='snapshot'){latest=m;packets.push(m);}
      if(m.type==='welcome'){playerId=m.playerId;map=m.mapConfig??map;}
      if(m.type==='lobby_welcome'||m.type==='lobby_update'){lobby=m;map=m.mapConfig??map;}
    }catch{}});
  });
  await page.goto(base+'/?renderer='+mode);
  const ui=(selector)=>page.locator(selector);
  await until(()=>ui('[data-action="create"]').isEnabled(),name+' lobby connected');
  return {name,page,ui,packets,sent,errors,disconnects,
    get latest(){return latest;},get player(){return latest?.players.find(p=>p.id===playerId);},
    get playerId(){return playerId;},get map(){return map;},get lobby(){return lobby;}};
}
async function choose(b,id){
  const button=b.ui('[data-champ="'+id+'"]');
  await until(()=>button.isEnabled(),b.name+' roster available');await button.click();
  await until(async()=>await button.getAttribute('aria-pressed')==='true',b.name+' choose '+id);
}
async function maxLevel(b){
  await b.ui('#dev-toggle').click();await b.ui('#dev-max-skills').click();
  await until(()=>b.player?.level===18&&b.player.skills.R.rank===3,b.name+' actual DEV max level');
  await b.ui('#dev-toggle').click();
}
function screen(b,x,y){
  const p=b.player,m=b.map;
  const cx=Math.max(0,Math.min(m.worldW-W/Z,p.x-W/Z/2));
  const cy=Math.max(-80,Math.min(m.worldH-H/Z+130,p.y-H/Z/2+65));
  return{x:(x-cx)*Z,y:(y-cy)*Z};
}
async function moveTo(b,x,y){
  const pt=screen(b,x,y);
  assert.ok(pt.x>10&&pt.x<W-10&&pt.y>15&&pt.y<H-100,b.name+' move point outside view '+JSON.stringify(pt));
  await b.page.mouse.click(pt.x,pt.y,{button:'right'});
  await until(()=>b.player&&Math.hypot(b.player.x-x,b.player.y-y)<35,b.name+' move '+x+','+y,12000);
  await b.page.keyboard.press('s');
  await until(()=>b.player?.anim==='idle',b.name+' stop');
  await b.page.waitForTimeout(130);
}
async function travel(b,goalX,y){
  // Real movement around our own towers instead of modifying player position.
  const sign=b.player.x<goalX?1:-1;
  await moveTo(b,b.player.x+sign*95,y);
  while(Math.abs(b.player.x-goalX)>40){
    const x=b.player.x+Math.sign(goalX-b.player.x)*Math.min(490,Math.abs(goalX-b.player.x));
    await moveTo(b,x,y);
  }
}
let blue,red,capture;
try{
  blue=await client('blue','webgl');red=await client('red',opponentMode);
  await blue.ui('#lb-room-name').fill('Talon QA opponent');
  await blue.ui('[data-action="create"]').click();
  await until(()=>blue.ui('[data-action="ready"]').isVisible(),'room created');
  const join=red.page.locator('[data-action="join"]').first();
  await until(()=>join.isEnabled(),'red sees room');await join.click();
  await until(()=>red.ui('[data-action="ready"]').isVisible(),'red entered ordinary room');
  // Room sides may default to blue; explicitly select both.
  await blue.ui('[data-action="team"][data-team="blue"]').click();
  await red.ui('[data-action="team"][data-team="red"]').click();
  await choose(blue,'talon');await choose(red,'garen');
  await blue.ui('[data-action="ready"]').click();await red.ui('[data-action="ready"]').click();
  await until(()=>blue.ui('[data-action="start"]').isEnabled(),'both real guests ready');
  await blue.ui('[data-action="start"]').click();
  await until(()=>blue.player?.championId==='talon'&&red.player?.championId==='garen','both real clients in same match');
  assert.equal(blue.player.team,'blue');assert.equal(red.player.team,'red');
  assert.notEqual(blue.playerId,red.playerId);
  await Promise.all([maxLevel(blue),maxLevel(red)]);
  const y=350,center=blue.map.worldW/2;
  await Promise.all([travel(blue,center-180,y),travel(red,center+25,y)]);
  await until(()=>red.latest.players.some(p=>p.id===blue.playerId),'opponent visible before stealth');
  assert.ok(Math.hypot(red.player.x-blue.player.x,red.player.y-blue.player.y)<300);
  await red.page.evaluate(()=>{window.__talonBladeQA.frames.length=0;});
  const start=red.packets.length;
  capture=await recordScreencast(red.page,true);
  await blue.page.keyboard.press('r');
  await until(()=>blue.player?.skills.R.active&&red.latest.projectiles.some(p=>p.visual==='talon_r_out'),'real hidden R outbound');
  await until(()=>!red.latest.players.some(p=>p.id===blue.playerId),'enemy no visible Talon during R');
  await until(()=>red.latest.zones.filter(z=>z.visual==='talon_r_blade').length===12,'enemy sees public parked ring');
  await red.page.screenshot({path:output+'/opponent-parked.png'});
  await until(()=>blue.player.skills.R.activeTimer<2.08,'recast allowed');
  await blue.page.keyboard.press('r');
  await until(()=>red.latest.projectiles.some(p=>p.visual==='talon_r_return'),'enemy sees actual return');
  await red.page.screenshot({path:output+'/opponent-return.png'});
  await until(()=>!red.latest.projectiles.some(p=>p.visual?.startsWith('talon_r_'))&&!red.latest.zones.some(z=>z.visual==='talon_r_blade'),'returned');
  await red.page.waitForTimeout(250);
  const frames=await red.page.evaluate(()=>window.__talonBladeQA.frames),packets=red.packets.slice(start);
  const returnSamples=packets.flatMap(s=>[...s.projectiles,...(s.projectileEnds??[])]).filter(p=>p.visual==='talon_r_return');
  assert.ok(returnSamples.length>12);
  assert.ok(returnSamples.every(p=>!p.launch),'enemy received confidential launch metadata');
  const ids=new Set(returnSamples.map(p=>p.parkedBladeId));assert.equal(ids.size,12);assert.ok(!ids.has(undefined));
  let overlap=0,missing=0,draws=0,maxSpinError=0;
  for(const f of frames){
    const expectedSpin=(f.spinClock%.4)*Math.PI*5;
    for(const d of f.draws.filter(d=>d.frame.startsWith('r-'))){
      assert.equal(d.size,32);assert.equal(d.texture,'talon-blades-v2:3');
      maxSpinError=Math.max(maxSpinError,Math.abs(Math.atan2(Math.sin(d.angle-expectedSpin),Math.cos(d.angle-expectedSpin))));
    }
    for(const p of f.moving.filter(p=>p.visual==='talon_r_return')){
      if(f.parked.some(z=>z.id===p.parkedBladeId))overlap++;
      if(!f.draws.some(d=>d.id==='p:'+p.id&&d.native&&d.frame==='r-return'&&String(d.texture).includes('talon-blades')))missing++;
    }
    draws+=f.draws.length;
  }
  assert.equal(overlap,0,'enemy sees both phases of same knife');
  assert.equal(missing,0,'enemy missing actual blade frame');
  assert.ok(maxSpinError<.01,'enemy rotating blade used a different clock');
  assert.ok(draws>50);
  assert.equal(blue.errors.length+red.errors.length,0);assert.equal(blue.disconnects.length+red.disconnects.length,0);
  const clip=await capture.stop(output+'/frames');capture=undefined;
  const report={opponentMode,realPlayers:true,sharedBladeRevision:3,visibleBeforeStealth:true,hiddenDuringR:true,returnSamples:returnSamples.length,
    hiddenLaunch:true,parkIds:ids.size,overlap,missing,draws,maxSpinError,frames:clip.frames,pass:true};
  await writeFile(output+'/report.json',JSON.stringify({report,frames,packets},null,2));console.log(JSON.stringify(report));
}catch(error){
  const report={opponentMode,pass:false,error:String(error),bluePlayer:blue?.player,redPlayer:red?.player,blueErrors:blue?.errors,redErrors:red?.errors};
  console.error(JSON.stringify(report));await writeFile(output+'/failure.json',JSON.stringify(report,null,2));
  await capture?.stop(output+'/failed-frames').catch(()=>{});
  await red?.page.screenshot({path:output+'/failed-red.png'}).catch(()=>{});await blue?.page.screenshot({path:output+'/failed-blue.png'}).catch(()=>{});
  process.exitCode=1;
}finally{await browser.close();}
