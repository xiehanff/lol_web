import {decodeTestFrame} from './snapshotWire.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {abilitySnapshot,launchLine,updateAbilityRuntime} from '../src/heroRuntime.js';
import {projectileEnds,clearProjectileTimeline,pendingProjectileEnds,markProjectileEndsSent} from '../src/projectileTimeline.js';
import {BUSHES,DT,LANE_Y} from '../src/constants.js';
import type {SnapshotMessage} from '../src/protocol.js';
import {executeCast} from '../src/skills.js';
function join(room:GameRoom,championId:'lucian'|'lux'|'ahri'|'swain'='lucian',team:'blue'|'red'='blue',sent?:SnapshotMessage[]){
  const ws={readyState:1,send(raw:string){const m=decodeTestFrame(this,raw);if(m.type==='snapshot')sent?.push(m);}} as unknown as WebSocket;
  const id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:'p',championId,team}));
  const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;p.ranks={Q:1,W:1,E:1,R:1};return p;
}
test('line samples include launch and exact range terminal with no simulated extra distance',()=>{
 const room=new GameRoom(),p=join(room);room.tick=10;
 launchLine(room,p,{tx:p.x+320,ty:p.y,range:320,radius:8,speed:1000,visual:'lucian_r'});
 const launch=abilitySnapshot(room,p.team).projectiles[0];assert.equal(launch.launch?.x,launch.x);assert.ok(launch.launch?.fromCaster);assert.equal(launch.visualHeight,40);
 updateAbilityRuntime(room,.2);assert.ok(Math.abs(abilitySnapshot(room,p.team).projectiles[0].x-launch.x-launch.vx*.2)<1e-7);
 room.tick++;updateAbilityRuntime(room,.2);assert.equal(abilitySnapshot(room,p.team).projectiles.length,0);
 const end=projectileEnds(room)[0];assert.ok(Math.abs(Math.hypot(end.x-p.x,end.y-p.y)-320)<1e-7);assert.equal(end.endedAtTick,room.tick);
 assert.equal(projectileEnds(room).length,1);room.tick+=15;assert.equal(projectileEnds(room).length,0);clearProjectileTimeline(room);
});


test('terminal events are sent once per reliable socket, but skipped or reconnecting peers keep backlog',()=>{
 const room=new GameRoom(),p=join(room);room.tick=10;
 launchLine(room,p,{tx:p.x+80,ty:p.y,range:80,radius:8,speed:1000,visual:'lucian_r'});updateAbilityRuntime(room,.2);
 const ends=projectileEnds(room),a={} as WebSocket,b={} as WebSocket;assert.equal(ends.length,1);
 assert.equal(pendingProjectileEnds(room,a,ends).length,1);assert.equal(pendingProjectileEnds(room,a,ends).length,1); // skipped enqueue
 markProjectileEndsSent(room,a,ends);assert.equal(pendingProjectileEnds(room,a,ends).length,0);assert.equal(pendingProjectileEnds(room,b,ends).length,1);
 clearProjectileTimeline(room);assert.equal(pendingProjectileEnds(room,a,ends).length,1);
});

test('hidden bush caster launch origin is redacted from enemy active snapshots and projectileEnds',()=>{
 const blueSnaps:SnapshotMessage[]=[],redSnaps:SnapshotMessage[]=[];
 const room=new GameRoom(),lux=join(room,'lux','blue',blueSnaps),enemy=join(room,'lucian','red',redSnaps);
 const bush=BUSHES[0];
 lux.x=bush.x+bush.w/2;lux.y=bush.y+bush.h/2;lux.inBush=true;
 enemy.x=lux.x+600;enemy.y=LANE_Y;
 assert.ok(executeCast(room,lux,'Q',enemy.x,enemy.y));
 room.step(DT);
 const blueShot=blueSnaps.at(-1)!.projectiles.find(pr=>pr.visual==='lux_q')!;
 const redShot=redSnaps.at(-1)!.projectiles.find(pr=>pr.visual==='lux_q')!;
 assert.ok(blueShot.launch&&blueShot.launch.fromCaster);assert.equal(blueShot.visualHeight,40);assert.equal(redShot.visualHeight,40);
 assert.equal(redShot.launch,undefined);
 assert.ok(!redSnaps.at(-1)!.players.some(p=>p.id===lux.id));
 for(let i=0;i<60;i++)room.step(DT);
 const redEnd=redSnaps.flatMap(s=>s.projectileEnds??[]).find(pr=>pr.id===redShot.id);
 assert.ok(redEnd);assert.equal(redEnd.launch,undefined);
 const blueEnd=blueSnaps.flatMap(s=>s.projectileEnds??[]).find(pr=>pr.id===blueShot.id);
 assert.ok(blueEnd?.launch);
 clearProjectileTimeline(room);
});

test('return projectiles spawned inside updateAbilityRuntime launch at the turnaround tick, not one tick early',()=>{
 const room=new GameRoom(),ahri=join(room,'ahri','blue');
 assert.ok(executeCast(room,ahri,'Q',ahri.x+900,ahri.y));
 let outEndTick:number|undefined;
 let retLaunchTick:number|undefined;
 for(let i=0;i<60;i++){
  room.step(DT);
  const ret=abilitySnapshot(room,'blue').projectiles.find(pr=>pr.visual==='ahri_q_return');
  if(ret){
   retLaunchTick=ret.launch?.tick;
   outEndTick=projectileEnds(room).find(pr=>pr.visual==='ahri_q_out')?.endedAtTick;
   break;
  }
 }
 assert.ok(outEndTick!==undefined&&retLaunchTick!==undefined);
 assert.equal(retLaunchTick,outEndTick);
 clearProjectileTimeline(room);
});


test('fixed line exposes the actual cursor distance without changing the authority range',()=>{
 const room=new GameRoom(),p=join(room);
 launchLine(room,p,{tx:p.x+230,ty:p.y,range:400,radius:8,speed:1000,visual:'lucian_w'});
 const launch=abilitySnapshot(room,'blue').projectiles[0].launch!;
 assert.equal(launch.aimDistance,230);assert.equal(launch.distance,400);assert.equal(launch.x,p.x);assert.equal(launch.y,p.y);
 updateAbilityRuntime(room,.4);const end=projectileEnds(room)[0];assert.ok(Math.abs(Math.hypot(end.x-p.x,end.y-p.y)-400)<1e-7);
});

test('return preserves relative outbound aim geometry and does not reveal a hidden launch',()=>{
 const room=new GameRoom(),p=join(room,'lux','blue'),enemy=join(room,'lucian','red');
 p.x=3000;p.y=LANE_Y;enemy.x=4500;enemy.y=LANE_Y;
 room.isEnemyVisibleToTeam=()=>false;
 launchLine(room,p,{tx:p.x+240,ty:p.y,range:400,radius:8,speed:1000,visual:'lux_w',
  onEnd(x,y,source){launchLine(room,p,{startX:x,startY:y,tx:p.x,ty:p.y,range:400,radius:8,speed:1000,visual:'lux_w_return',returnFrom:source});}});
 const outgoing=abilitySnapshot(room,'blue').projectiles[0].launch!;
 updateAbilityRuntime(room,.4);
 const returned=abilitySnapshot(room,'blue').projectiles.find(pr=>pr.visual==='lux_w_return')!;
 assert.deepEqual(returned.launch?.returnOrigin,{visual:'lux_w',facing:0,distance:outgoing.distance!,aimDistance:240,traveled:outgoing.distance!});
 assert.equal(abilitySnapshot(room,'red').projectiles.find(pr=>pr.visual==='lux_w_return')?.launch,undefined);
});

test('Lux home return records actual return distance and hides metadata if caster hid after outgoing launch',()=>{
 const room=new GameRoom(),p=join(room,'lux','blue');p.x=3000;p.y=LANE_Y;
 room.isEnemyVisibleToTeam=()=>true;
 launchLine(room,p,{tx:p.x+190,ty:p.y,range:380,radius:8,speed:1000,visual:'lux_w',onEnd(x,y,source){
  room.isEnemyVisibleToTeam=()=>false;
  launchLine(room,p,{startX:x,startY:y,tx:p.x,ty:p.y,range:3300,radius:8,speed:1000,visual:'lux_w_return',returnFrom:source,homeToCaster:true});
 }});
 updateAbilityRuntime(room,.38);
 const returned=abilitySnapshot(room,'blue').projectiles.find(pr=>pr.visual==='lux_w_return')!;
 assert.equal(returned.launch?.distance,3300);assert.ok(Math.abs(returned.launch!.aimDistance!-380)<1e-7);
 assert.equal(abilitySnapshot(room,'red').projectiles.find(pr=>pr.visual==='lux_w_return')?.launch,undefined);
});
