// Real production UI plus nine independent WS peers, only against a private test server.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile,mkdir} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {SnapshotStream} from '../../shared/network/snapshotStream.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const {WebSocket}=createRequire(new URL('../../server/package.json',import.meta.url))('ws');
const url=process.env.QA_URL??'http://127.0.0.1:5395';
const output=process.env.QA_OUTPUT??'logs/network-research/round4-browser';
const humanHero=process.env.QA_HERO??'lux';
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
const health=()=>fetch(url+'/health').then(r=>r.json());
assert.equal((await health()).players,0,'private service must be empty');
await mkdir(output,{recursive:true});
async function until(fn,label,ms=12000){
  const end=Date.now()+ms;
  while(Date.now()<end){const result=fn();if(result)return result;await sleep(20);}
  throw Error('timeout: '+label);
}
const wsUrl=url.replace('http','ws')+'/ws';
const bots=[],errors=[];
class Bot{
  stream=new SnapshotStream();messages=[];latest=null;id=null;seq=0;frames=0;events=0;keys=0;disconnects=0;loadedId=null;
  constructor(){
    this.ws=new WebSocket(wsUrl);
    this.ws.on('error',e=>errors.push(String(e)));
    this.ws.on('close',()=>this.disconnects++);
    this.ws.on('message',data=>{
      try{
        const wire=JSON.parse(data.toString());
        if(Array.isArray(wire)){this.frames++;if(wire[0]==='K')this.keys++;}
        const msg=this.stream.receive(wire);
        if(!msg){if(this.stream.decoder.needKeyframe)errors.push('bot unexpected resync');return;}
        if(msg.type==='snapshot')this.latest=msg;
        else{this.messages.push(msg);if(msg.type==='room_state'&&msg.room?.status==='loading'&&msg.room.loadingId!==this.loadedId){this.loadedId=msg.room.loadingId;this.send({type:'room_loaded',loadingId:this.loadedId});}if(msg.type==='welcome')this.id=msg.playerId;if(msg.type==='battle_effects')this.events+=msg.effects.length;}
      }catch(e){errors.push(String(e));}
    });
  }
  send(msg){this.ws.send(JSON.stringify(msg));}
  input(msg){this.send({...msg,seq:++this.seq});}
  message(type,find=()=>true){return this.messages.find(m=>m.type===type&&find(m));}
  async join(roomId,championId,team){
    await until(()=>this.ws.readyState===WebSocket.OPEN,'bot open');
    this.send({type:'hello',snapshotProtocol:2});
    const w=await until(()=>this.message('lobby_welcome'),'bot welcome');
    this.send({type:'room_join',roomId});
    await until(()=>this.message('room_state',m=>m.room?.id===roomId),'bot room');
    this.send({type:'room_config',championId,team});
    await until(()=>this.message('room_state',m=>m.room?.members.some(p=>p.guestId===w.guestId&&p.championId===championId&&p.team===team)),'bot config');
    this.send({type:'room_ready',ready:true});
    await until(()=>this.message('room_state',m=>m.room?.members.some(p=>p.guestId===w.guestId&&p.ready)),'bot ready');
  }
  close(){this.ws.terminate();}
}
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
const page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});
let latest,room,meId,guestId,keys=[],sent=[],effects=[],receivedEnds=[],connections=0;
page.on('pageerror',e=>errors.push(String(e)));
page.on('websocket',ws=>{
  connections++;const stream=new SnapshotStream();
  ws.on('framereceived',f=>{try{
    const wire=JSON.parse(f.payload);
    if(Array.isArray(wire)&&wire[0]==='K')keys.push({tick:wire[2],epoch:wire[1],at:Date.now()});
    const m=stream.receive(wire);if(!m)return;
    if(m.type==='snapshot')latest=m;
    else if(m.type==='room_state')room=m.room;
    else if(m.type==='welcome')meId=m.playerId;
    else if(m.type==='lobby_welcome')guestId=m.guestId;
    else if(m.type==='battle_effects'){effects.push(...m.effects);receivedEnds.push(...(m.projectileEnds??[]));}
  }catch(e){errors.push(String(e));}});
  ws.on('framesent',f=>{try{sent.push({...JSON.parse(f.payload),at:Date.now()});}catch{}});
});
// Deliberately lose the next *state* delta inside the real application's
// receive callback. Events remain untouched, as they would during resync.
await page.addInitScript(()=>{
  window.__dropNextDelta=false;window.__droppedTick=null;
  const proto=WebSocket.prototype,d=Object.getOwnPropertyDescriptor(proto,'onmessage');
  Object.defineProperty(proto,'onmessage',{...d,set(fn){
    d.set.call(this,typeof fn!=='function'?fn:function(event){
      if(window.__dropNextDelta){try{const wire=JSON.parse(event.data);if(Array.isArray(wire)&&wire[0]==='D'){window.__dropNextDelta=false;window.__droppedTick=wire[2];return;}}catch{}}
      return fn.call(this,event);
    });
  }});
});
let timer;
try{
  await page.goto(url);
  await page.locator('.status-badge .connected').waitFor();
  await page.locator('[data-action=create]').click();
  await until(()=>room?.id,'UI creates room');
  const roomId=room.id;
  await page.locator('[data-action=champion][data-champ='+humanHero+']').click();
  await page.locator('[data-action=team][data-team=blue]').click();
  const roster=['lucian','braum','vi','ashe','morgana','jinx','syndra','malphite','maokai'];
  for(let i=0;i<roster.length;i++){const b=new Bot();bots.push(b);await b.join(roomId,roster[i],i<4?'blue':'red');}
  await page.locator('[data-action=ready]').click();
  await page.locator('[data-action=start]').click();
  await until(()=>latest?.players.some(p=>p.id===meId)&&bots.every(b=>b.latest),'ten actual battle peers');
  assert.equal((await health()).players,10);
  const before=latest.players.find(p=>p.id===meId);
  await page.mouse.click(990,450,{button:'right'});
  await until(()=>Math.hypot(latest.players.find(p=>p.id===meId).x-before.x,latest.players.find(p=>p.id===meId).y-before.y)>10,'UI movement');
  await page.mouse.move(1000,390);await page.keyboard.press('q');
  await until(()=>sent.some(m=>m.type==='cast'&&m.skill==='Q'),'UI skill');
  const players=()=>latest?.scoreboard??[];
  const self=()=>latest?.players.find(p=>p.id===meId);
  // Move all bots toward the center and cast real moves/skills using their own
  // current viewer snapshots. No training cheats or direct authority mutation.
  let round=0;
  timer=setInterval(()=>{
    round++;
    for(const [i,b] of bots.entries()){
      const own=b.latest?.players.find(p=>p.id===b.id);if(!own?.alive)continue;
      const enemy=b.latest.players.filter(p=>p.alive&&p.team!==own.team).sort((a,c)=>Math.hypot(a.x-own.x,a.y-own.y)-Math.hypot(c.x-own.x,c.y-own.y))[0];
      if(enemy&&Math.hypot(enemy.x-own.x,enemy.y-own.y)<620){
        const skill=['Q','W','E','R'][(round+i)%4];
        b.input({type:'cast',skill,targetId:enemy.id,targetX:enemy.x,targetY:enemy.y});
        b.input({type:'attack',targetId:enemy.id});
      }else b.input({type:'move',x:3600+(own.team==='blue'?-1:1)*120,y:580+(i%4-1.5)*80});
      if(own.skillPoints>0)for(const skill of ['R','Q','W','E'])if(own.skills[skill]?.canLevelUp){b.input({type:'level_up',skill});break;}
    }
  },170);
  await page.evaluate(()=>{window.__dropNextDelta=true;});
  await page.waitForFunction(()=>window.__droppedTick!==null);
  const dropped=await page.evaluate(()=>window.__droppedTick);
  const req=await until(()=>sent.find(m=>m.type==='snapshot_resync'&&m.lastTick<dropped),'real client requests keyframe');
  const recovery=await until(()=>keys.find(k=>k.tick>dropped&&k.at>=req.at),'server keyframe recovery');
  assert.ok(recovery.tick-dropped<30,'immediate recovery within 1 second');
  // Pan through the real minimap and move toward the fight. Keep the
  // camera at center so the measured frames actually paint the team fight.
  await page.mouse.click(1136,765);
  await page.mouse.click(640,460,{button:'right'});
  const started=Date.now(),duration=Number(process.env.QA_BATTLE_MS??50000);
  let maxCenterHeroes=0,centerCasts=0,captured=false;
  while(Date.now()-started<duration){
    const visible=(latest?.players??[]).filter(p=>p.alive&&!p.trainingDummy&&Math.abs(p.x-3600)<600);
    maxCenterHeroes=Math.max(maxCenterHeroes,visible.length);
    const own=self(),enemy=visible.find(p=>p.team!==own?.team);
    if(own?.alive&&enemy&&Math.hypot(enemy.x-own.x,enemy.y-own.y)<620){
      // The camera is centered at the minimap click; pointer is on the
      // projected enemy position, not a privileged server command.
      const x=640+(enemy.x-3600)*1.08,y=400+(enemy.y-580-40)*1.08;
      if(x>10&&x<1270&&y>50&&y<720){await page.mouse.move(x,y);const keys=humanHero==='janna'?['q','w','e','r']:['q','w','e'];await page.keyboard.press(keys[centerCasts++%keys.length]);}
    }
    if(!captured&&visible.length>=6){
      await page.screenshot({path:output+'/center-fight.png'});captured=true;
    }
    await sleep(250);
  }
  assert.ok(maxCenterHeroes>=6,'browser viewport must contain the actual fight');
  assert.ok(players().length>=10);assert.ok(effects.length>0);assert.ok(receivedEnds.length>0);
  assert.ok(sent.some(m=>m.type==='client_perf'&&m.frames>0));
  await page.screenshot({path:output+'/ten-player-battle.png'});
  const previousId=meId,previousGuest=guestId,previousTick=latest.tick,previousLevel=self()?.level,previousConnections=connections;
  const healthBefore=await health();
  await page.reload();
  await until(()=>connections>previousConnections&&meId===previousId&&latest?.tick>previousTick&&latest.players.some(p=>p.id===previousId),'reconnect retained player');
  assert.equal(guestId,previousGuest);assert.ok(self().level>=previousLevel);
  await page.screenshot({path:output+'/reconnected.png'});
  const perf=sent.filter(m=>m.type==='client_perf').map(m=>({frames:m.frames,windowMs:m.windowMs,frameP95Ms:m.frameP95Ms,renderP95Ms:m.renderP95Ms,renderP99Ms:m.renderP99Ms,snapshotCount:m.snapshotCount,snapshotGapMaxMs:m.snapshotGapMaxMs,snapshotWorkMaxMs:m.snapshotWorkMaxMs,ackMaxMs:m.ackMaxMs,hidden:m.hidden}));
  assert.deepEqual(errors,[]);
  const report={version:healthBefore.version,players:healthBefore.players,roomCount:healthBefore.rooms,keys:keys.length,droppedTick:dropped,resyncTick:recovery.tick,recoveryMs:recovery.at-req.at,events:effects.length,terminals:receivedEnds.length,maxCenterHeroes,centerCasts,
    botFrames:bots.map(b=>({frames:b.frames,keys:b.keys,events:b.events,disconnects:b.disconnects})),reconnected:{playerId:meId,level:self().level,previousTick,currentTick:latest.tick},perf,network:healthBefore.network,errors};
  await writeFile(output+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{clearInterval(timer);await browser.close();bots.forEach(b=>b.close());}
