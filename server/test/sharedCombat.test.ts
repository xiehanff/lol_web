import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GameRoom} from '../src/gameRoom.js';
import {BRIDGE_TOP,BRIDGE_LEFT,DT,LANE_Y} from '../src/constants.js';
import {sweepTerrain} from '../src/physics.js';
import {applyCC} from '../src/combat.js';
import type {WebSocket} from 'ws';

test('sweeps from exact wall contact cannot move outward but allow moving inward',()=>{
 const room=new GameRoom(),r=22;
 assert.equal(sweepTerrain(room,3000,BRIDGE_TOP+r,0,-1,80,r),0);
 assert.equal(sweepTerrain(room,BRIDGE_LEFT+r,LANE_Y,-1,0,80,r),0);
 assert.equal(sweepTerrain(room,3000,BRIDGE_TOP+r,0,1,80,r),80);
 assert.ok(Math.abs(sweepTerrain(room,3000,BRIDGE_TOP+r+20,0,-1,80,r)-20)<.001);
});
test('minion stun status is replicated to clients and removed after expiration',()=>{
 const room=new GameRoom();let snapshot:any;
 const ws={readyState:1,send(raw:string){const m=JSON.parse(raw);if(m.type==='snapshot')snapshot=m;}} as WebSocket;
 const id=room.handleConnect(ws);room.handleMessage(id,JSON.stringify({type:'join',username:'Annie',team:'blue',championId:'annie'}));
 for(let i=0;i<125;i++)room.step(DT);
 const m=[...room.minions.values()].find(x=>x.team==='red')!;
 applyCC(room,m,'stun',.4,0,id);room.step(DT);
 assert.equal(snapshot.minions.find((x:any)=>x.id===m.id).ccType,'stun');
 assert.ok(snapshot.minions.find((x:any)=>x.id===m.id).ccRemaining>0);
 for(let i=0;i<15;i++)room.step(DT);
 assert.equal(snapshot.minions.find((x:any)=>x.id===m.id).ccType,null);
});
