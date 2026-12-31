import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {type ChampionId,type SkillGeometry,getSkillGeometry} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
import type {SkillKey,SnapshotMessage} from '../src/protocol.js';
import {broadcastSnapshots} from '../src/roomSnapshots.js';

const cases:ReadonlyArray<readonly [ChampionId,SkillKey]>=
  [['annie','W'],['akali','Q'],['syndra','E'],['xinzhao','W'],['pantheon','E'],['missfortune','R']];
test('themed cone effects carry the authoritative hero skill ID and geometry through actual snapshots',()=>{
 for(const [hero,skill] of cases){
   const room=new GameRoom(),messages:unknown[]=[];
   const id=room.handleConnect({readyState:1,send(raw:string){messages.push(decodeTestFrame(this,raw));}} as unknown as WebSocket);
   room.handleMessage(id,JSON.stringify({type:'join',username:hero,championId:hero,team:'blue'}));
   const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};
   computeStats(p,room);p.mp=p.stats.maxMp;
   assert.ok(executeCast(room,p,skill,3300,p.y),hero);
   const spec=getSkillGeometry(hero,skill) as SkillGeometry;
   const tag=hero+'_'+skill.toLowerCase();
   const effectFromSnapshots=()=>messages.flatMap(m=>(m as {type?:string}).type==='snapshot'?(m as SnapshotMessage).effects:[]).find(e=>e.kind==='hero_cone'&&e.visual===tag);
   broadcastSnapshots(room);
   for(let i=0;i<60&&!effectFromSnapshots();i++)room.step(DT);
   const effect=effectFromSnapshots();
   assert.ok(effect,tag);
   assert.equal(effect.radius,spec.secondaryRange??spec.range,tag);
   assert.ok(effect.halfAngle&&effect.halfAngle>0,tag);
 }
});
