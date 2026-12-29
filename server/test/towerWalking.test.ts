import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {walkToward,clampToBridge} from '../src/physics.js';
import {DT} from '../src/constants.js';

test('walk orders near a tower reach legal edge points, do not orbit, and move away on next command',()=>{
 const room=new GameRoom(),ws={readyState:1,send(){}} as unknown as WebSocket;
 const id=room.handleConnect(ws);
 room.handleMessage(id,JSON.stringify({type:'join',username:'test',championId:'vi',team:'blue'}));
 const p=room.players.get(id)!,tower=room.structures.get('blue_turret')!;
 p.x=tower.x-250;p.y=tower.y-120;
 const target={x:tower.x-10,y:tower.y};
 room.handleMessage(id,JSON.stringify({type:'move',...target}));
 const dest={...p.moveTarget!};
 for(let i=0;i<150&&p.moveTarget;i++)room.updatePlayer(p,DT);
 assert.equal(p.moveTarget,null,'old code stalled roughly eight units short of legal tower-edge destination');
 assert.ok(Math.hypot(p.x-dest.x,p.y-dest.y)<=6);
 room.handleMessage(id,JSON.stringify({type:'move',x:tower.x+200,y:tower.y}));
 for(let i=0;i<150&&p.moveTarget;i++){
   room.updatePlayer(p,DT);
   assert.ok(Math.hypot(p.x-tower.x,p.y-tower.y)>=tower.radius+p.radius-.1,'no passage through tower');
 }
 assert.equal(p.moveTarget,null);assert.ok(p.x>tower.x+194);
});
test('shared Rapier walking routes around every structure at multiple hull sizes and legal approach angles',()=>{
 const room=new GameRoom();
 for(const structure of room.structures.values()){
  for(const radius of [15,22,30]){
   const r=structure.radius+radius;
   for(const side of [-1,1])for(const offset of [-100,0,100]){
    const start=clampToBridge(room,structure.x+side*180,structure.y+offset,radius);
    for(const dx of [-r,0,r,180*side,-180*side]){
     const goal=clampToBridge(room,structure.x+dx,structure.y+(dx===0?r:0),radius);
     let p=start;
     for(let i=0;i<160&&Math.hypot(p.x-goal.x,p.y-goal.y)>6;i++){
      p=walkToward(room,p.x,p.y,goal.x,goal.y,radius,260/30);
      assert.ok(Math.hypot(p.x-structure.x,p.y-structure.y)>=r-.1,structure.id+' crossed solid hull');
     }
     assert.ok(Math.hypot(p.x-goal.x,p.y-goal.y)<=6,JSON.stringify({structure:structure.id,radius,side,offset,dx,p,goal}));
    }
   }
  }
 }
});
