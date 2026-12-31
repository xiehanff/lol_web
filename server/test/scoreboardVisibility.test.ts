import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {BUSHES,DT,LANE_Y} from '../src/constants.js';
import type {SnapshotMessage} from '../src/protocol.js';
function join(room:GameRoom,team:'blue'|'red',sent:SnapshotMessage[]){
  const ws={readyState:1,send(raw:string){const m=decodeTestFrame(this,raw);if(m.type==='snapshot')sent.push(m);}} as unknown as WebSocket;
  const id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:team,championId:'vayne',team}));
  return room.players.get(id)!;
}
test('Tab scoreboard keeps hidden opponents without including combat/world data',()=>{
  const room=new GameRoom(),bs:SnapshotMessage[]=[],rs:SnapshotMessage[]=[];
  const b=join(room,'blue',bs),r=join(room,'red',rs);
  const bush=BUSHES[0];
  r.x=bush.x+bush.w/2;r.y=bush.y+bush.h/2;r.inBush=true;
  b.x=3000;b.y=LANE_Y;
  r.kills=2;r.cs=8;
  room.step(DT);
  const hidden=bs.at(-1)!;
  assert.ok(!hidden.players.some(p=>p.id===r.id));
  const row=hidden.scoreboard!.find(p=>p.id===r.id)!;
  assert.equal(row.kills,2);assert.equal(row.cs,8);
  assert.deepEqual(Object.keys(row).sort(),['id','username','championId','championName','team','themeColor','level','kills','deaths','assists','turretKills','turretAssists','growthPoints','cs','cannonCs','damageDealt'].sort());
  r.y=LANE_Y;r.inBush=false;
  room.step(DT);
  const visible=bs.at(-1)!;
  assert.ok(visible.players.some(p=>p.id===r.id));
  assert.deepEqual(visible.scoreboard!.find(p=>p.id===r.id),row);
});
