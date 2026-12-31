import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage} from '../src/combat.js';
import {DT,LANE_Y,BRIDGE_LEFT,BRIDGE_TOP} from '../src/constants.js';
import {isTrainingPeer,TRAINING_DUMMY_HP} from '../src/training.js';

function player(room:GameRoom,allowed=false,hero='vayne'){
 let welcome:any,snap:any;const ws={readyState:1,send(raw:string){const m=decodeTestFrame(this,raw);if(m.type==='welcome')welcome=m;if(m.type==='snapshot')snap=m;}} as WebSocket;
 const id=room.handleConnect(ws,allowed);
 const send=(msg:object)=>room.handleMessage(id,JSON.stringify(msg));
 send({type:'join',username:'Tester',championId:hero,team:'blue'});
 const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;
 return {p,send,welcome,snapshot:()=>snap};
}
test('training is rejected in production and for unauthorized dev peers',()=>{
 assert.equal(isTrainingPeer('192.168.0.2','http://localhost:5173'),false);
 assert.equal(isTrainingPeer('127.0.0.1','https://example.com'),false);
 assert.equal(isTrainingPeer('127.0.0.1','http://localhost:5173'),true);
 for(const [dev,allowed] of [[false,true],[true,false]]){
  const room=new GameRoom(dev),{p,send,welcome}=player(room,allowed);
  assert.equal(welcome.devToolsEnabled,false);
  send({type:'dev_max_skills'});send({type:'dev_dummy',x:3200,y:LANE_Y});
  send({type:'dev_options',noCooldown:true,infiniteResource:true});
  assert.equal(p.level,3);assert.equal(room.players.size,1);assert.equal(p.devTraining,undefined);
 }
});
test('authorized training sets levels and skill ranks, refreshes cooldown/resource without changing other players',()=>{
 const room=new GameRoom(true),{p,send,welcome,snapshot}=player(room,true,'malphite');
 assert.equal(welcome.devToolsEnabled,true);
 send({type:'dev_level',level:10});assert.equal(p.level,10);assert.equal(p.skillPoints,7);
 send({type:'dev_level',level:1000});assert.equal(p.level,10);
 send({type:'dev_max_skills'});assert.equal(p.level,18);assert.deepEqual(p.ranks,{Q:5,W:5,E:5,R:3});
 send({type:'dev_options',noCooldown:true,infiniteResource:true});
 p.mp=0;p.cooldowns={Q:20,W:20,E:20,R:20};room.step(DT);
 assert.deepEqual(p.cooldowns,{Q:0,W:0,E:0,R:0});assert.equal(p.mp,p.stats.maxMp);
 send({type:'cast',skill:'W'});room.step(DT);assert.equal(p.cooldowns.W,0);assert.ok(p.malphiteWActiveTimer>0);
 assert.deepEqual(snapshot().training,{noCooldown:true,infiniteResource:true,dummies:0});
 send({type:'dev_options',noCooldown:false,infiniteResource:false});p.cooldowns.Q=10;p.mp=0;room.step(DT);assert.ok(p.cooldowns.Q>9&&p.mp<p.stats.maxMp);
});
test('dummy has champion target semantics; static, damageable, controllable and respawns without rewards',()=>{
 const room=new GameRoom(true),{p,send,snapshot}=player(room,true);
 send({type:'dev_dummy',x:3180,y:LANE_Y});send({type:'dev_dummy',x:'no',y:0});
 const d=[...room.players.values()].find(v=>v.trainingDummy)!;
 assert.ok(d);assert.equal(d.kind,'player');assert.equal(d.team,'red');assert.equal(d.hp,TRAINING_DUMMY_HP);
 assert.equal(room.getLobbyPlayers().length,1);
 const x=d.x,y=d.y,oldXp=p.xp;
 room.firePlayerAutoAttack(p,d,false);for(let i=0;i<20;i++)room.step(DT);
 assert.ok(d.hp<TRAINING_DUMMY_HP);assert.equal(d.x,x);assert.equal(d.y,y);
 applyCC(room,d,'stun',.2,0,p.id);room.step(DT);assert.equal(d.ccHardType,'stun');
 assert.equal(snapshot().players.find((v:any)=>v.id===d.id).trainingDummy,true);
 applyDamage(room,p,d,50000,'true','skill');assert.equal(p.kills,0);assert.equal(room.blueKills,0);assert.ok(p.xp-oldXp<10);
 for(let i=0;i<70;i++)room.step(DT);
 assert.equal(d.alive,true);assert.equal(d.hp,TRAINING_DUMMY_HP);assert.equal(d.x,x);assert.equal(d.y,y);
 send({type:'dev_clear_dummies'});assert.equal(room.players.size,1);
 send({type:'dev_dummy',x:-100,y:-100});const edge=[...room.players.values()].find(v=>v.trainingDummy)!;assert.ok(edge.x>=BRIDGE_LEFT+edge.radius&&edge.y>=BRIDGE_TOP+edge.radius);
 room.resetWorld();assert.equal(room.players.size,1);
 send({type:'dev_dummy',x:3200,y:LANE_Y});room.handleDisconnect(p.id);assert.equal(room.players.size,0);
});
