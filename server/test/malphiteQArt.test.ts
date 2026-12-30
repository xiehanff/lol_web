import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {executeCast} from '../src/skills.js';
import {snapshotProjectile} from '../src/projectileTimeline.js';
import {DT} from '../src/constants.js';
import malphite from '../src/config/malphite.json' with {type:'json'};

function fixture(angle:number){
  const room=new GameRoom();
  function create(championId:string,team:'blue'|'red',x:number,y:number){
    const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
    room.handleMessage(id,JSON.stringify({type:'join',username:championId,championId,team}));
    const p=room.players.get(id)!;p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.mp=1000;p.aaCooldown=999;return p;
  }
  const p=create('malphite','blue',3150,580),target=create('vayne','red',3150+Math.cos(angle)*220,580+Math.sin(angle)*220);
  return{room,p,target};
}
for(const [name,angle,px,py] of [['right',0,270,158],['down',Math.PI/2,72,157],['left',Math.PI,36,150],['up',-Math.PI/2,268,96]] as const){
  test('Malphite Q '+name+' starts on authority center, slower, actual hit still applies slow',()=>{
    const {room,p,target}=fixture(angle);const hp=target.hp;
    assert.ok(executeCast(room,p,'Q',target.x,target.y,target.id));
    const shot=room.projectiles.find(v=>v.kind==='malphite_q')!;
    assert.ok(shot);assert.equal(shot.speed,650);assert.equal(shot.visualHeight,40);
    assert.equal(shot.x,p.x);
    assert.equal(shot.y,p.y);
    assert.equal(snapshotProjectile(shot).visualHeight,40);
    room.step(DT);assert.equal(target.hp,hp);
    for(let i=0;i<Math.ceil(.75/DT);i++)room.step(DT);
    assert.ok(target.hp<hp&&target.slowRemaining>0);
    assert.equal(room.projectiles.some(v=>v.id===shot.id),false);
  });
}
test('Malphite R only hits at landing, preserving original radius and control',()=>{
  const {room,p,target}=fixture(0),hp=target.hp;
  const x=target.x,y=target.y;
  assert.ok(executeCast(room,p,'R',x,y));assert.equal(target.hp,hp);
  room.step(DT,false);assert.ok(p.dash);assert.equal(room.effects.some(e=>e.kind==='malphite_r_impact'),false);
  for(let i=0;i<Math.ceil(.6/DT);i++)room.step(DT,false);
  const impact=room.effects.find(e=>e.kind==='malphite_r_impact')!;
  assert.ok(impact);assert.ok(Math.hypot(impact.x-x,impact.y-y)<.1);
  assert.equal(impact.radius,malphite.skills.R.params.radius);assert.equal(target.ccHardType,'knockup');
});
