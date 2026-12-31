import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {updateAbilityRuntime} from '../src/heroRuntime.js';
import {broadcastSnapshots} from '../src/roomSnapshots.js';
import {hasLeeQMark} from '../src/leesinSkills.js';
import {LANE_Y,BUSHES} from '../src/constants.js';
import type {SnapshotMessage} from '../src/protocol.js';
import type {ChampionId} from '../src/champions.js';
import cfg from '../src/config/leesin.json' with {type:'json'};

function join(room:GameRoom,championId:ChampionId,team:'blue'|'red',x:number){
 let snapshot:SnapshotMessage|undefined;
 const id=room.handleConnect({readyState:1,send(raw:unknown){const m=decodeTestFrame(this,raw);if(m.type==='snapshot')snapshot=m;}} as unknown as WebSocket);
 room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
 const p=room.players.get(id)!;p.x=x;p.y=LANE_Y;p.mp=p.stats.maxMp;
 return {p,snap:()=>snapshot};
}
const castQ=(room:GameRoom,id:string,x:number,y:number)=>{const p=room.players.get(id)!,mark=room.buildSkillState(p,'Q').markedCast;room.handleMessage(id,JSON.stringify({type:'cast',skill:'Q',targetX:x,targetY:y,castPhase:mark?'lee_q2':'lee_q1',targetId:mark?.targetId}));};
test('Lee Q mark and snowball icon coexist for allies, Q2 respects actual range and reveal expiry',()=>{
 const room=new GameRoom(),{p,snap}=join(room,'leesin','blue',3000),{p:t,snap:red}=join(room,'vayne','red',3300),{snap:ally}=join(room,'lux','blue',2900);
 castQ(room,p.id,t.x,t.y);updateAbilityRuntime(room,1);
 assert.ok(hasLeeQMark(p,t.id));
 room.handleMessage(p.id,JSON.stringify({type:'cast_summoner',slot:'F',targetX:t.x,targetY:t.y}));updateAbilityRuntime(room,1);
 broadcastSnapshots(room);
 assert.deepEqual(snap()?.players.find(x=>x.id===t.id)?.heroMarks,['snowball','leesin']);
 assert.deepEqual(ally()?.players.find(x=>x.id===t.id)?.heroMarks,['snowball','leesin']);
 assert.equal(red()?.players.find(x=>x.id===t.id)?.heroMarks,undefined);
 const mark=snap()?.players.find(x=>x.id===p.id)?.skills.Q.markedCast;
 assert.equal(mark?.range,cfg.skills.Q.params.recastRange);
 const bush=BUSHES.find(b=>b.id==='bush_red_top')!;t.x=bush.x+20;t.y=bush.y+20;
 assert.ok(room.isEnemyVisibleToTeam(t,'blue'));
 const mp=p.mp;
 p.x=t.x-cfg.skills.Q.params.recastRange-t.radius-5;p.y=t.y;
 castQ(room,p.id,t.x,t.y);assert.equal(p.dash,null);assert.equal(p.mp,mp);
 p.x+=10;castQ(room,p.id,t.x,t.y);assert.equal(p.dash?.targetId,t.id);
 room.tick++;broadcastSnapshots(room);
 assert.deepEqual(snap()?.players.find(x=>x.id===t.id)?.heroMarks,['snowball']);
 assert.equal(room.buildSkillState(p,'Q').markedCast,undefined);
});
test('Lee mark persists but cannot dash to a currently untargetable enemy',()=>{
 const room=new GameRoom(),{p}=join(room,'leesin','blue',3000),{p:t}=join(room,'masteryi','red',3200);
 castQ(room,p.id,t.x,t.y);updateAbilityRuntime(room,1);
 assert.ok(hasLeeQMark(p,t.id));
 room.handleMessage(t.id,JSON.stringify({type:'cast',skill:'Q',targetX:p.x,targetY:p.y,targetId:p.id}));
 assert.ok(t.heroState.yiQ>0);
 const mp=p.mp;
 castQ(room,p.id,t.x,t.y);assert.equal(p.dash,null);assert.equal(p.mp,mp);assert.ok(hasLeeQMark(p,t.id));
});

test('stale Q1 duplicate after hit cannot consume Lee mark or trigger Q2; valid recast uses fixed target',()=>{
 const room=new GameRoom(),{p}=join(room,'leesin','blue',3000),{p:t}=join(room,'vayne','red',3200);
 const initial=JSON.stringify({type:'cast',skill:'Q',castPhase:'lee_q1',targetX:t.x,targetY:t.y,targetId:t.id});
 room.handleMessage(p.id,initial);updateAbilityRuntime(room,1);assert.ok(hasLeeQMark(p,t.id));
 const mp=p.mp;room.handleMessage(p.id,initial);assert.equal(p.dash,null);assert.equal(p.mp,mp);assert.ok(hasLeeQMark(p,t.id));
 room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'Q',castPhase:'lee_q2',targetId:'wrong'}));assert.equal(p.dash,null);
 room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'Q',castPhase:'lee_q2',targetId:t.id,targetX:p.x-50,targetY:p.y}));
 assert.equal(p.dash?.targetId,t.id);assert.equal(hasLeeQMark(p,t.id),false);
});
