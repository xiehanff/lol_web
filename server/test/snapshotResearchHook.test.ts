import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {broadcastSnapshots} from '../src/roomSnapshots.js';
import {installSnapshotResearchSink} from '../src/snapshotResearchHook.js';
import {executeCast} from '../src/skills.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {BUSHES,DT,LANE_Y} from '../src/constants.js';
import type {SnapshotMessage} from '../src/protocol.js';

function join(room:GameRoom,championId:'lux'|'lucian'|'vayne'|'leesin'|'leona',team:'blue'|'red'){
  let snapshot:SnapshotMessage|undefined;
  const ws={readyState:1,bufferedAmount:0,send(raw:string){const msg=decodeTestFrame(this,raw);if(msg.type==='snapshot')snapshot=msg;}} as unknown as WebSocket;
  const id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;return {p,ws,snapshot:()=>snapshot};
}
test('opt-in direct research DTO exactly preserves fog and private state of normal JSON',()=>{
  const room=new GameRoom(),blue=join(room,'vayne','blue'),red=join(room,'lux','red'),ally=join(room,'lucian','red');
  const viewport=new Map<WebSocket,SnapshotMessage>(),rawReferences=new Map<WebSocket,SnapshotMessage>();
  const compare=()=>{
    room.tick++;broadcastSnapshots(room);
    const normal=[blue,red,ally].map(v=>v.snapshot()!);
    const dispose=installSnapshotResearchSink(room,{send(ws,dto){rawReferences.set(ws,dto);viewport.set(ws,JSON.parse(JSON.stringify(dto)));return true;}});
    broadcastSnapshots(room);
    dispose();
    for(const [i,v] of [blue,red,ally].entries())assert.deepEqual(viewport.get(v.ws),normal[i]);
  };
  const bush=BUSHES[0];red.p.x=bush.x+bush.w/2;red.p.y=bush.y+bush.h/2;red.p.inBush=true;
  ally.p.x=red.p.x;ally.p.y=LANE_Y;blue.p.x=red.p.x+600;
  red.p.ranks.Q=1;
  assert.ok(executeCast(room,red.p,'Q',blue.p.x,blue.p.y));
  room.step(DT,false);
  compare();
  const blueView=viewport.get(blue.ws)!,redView=viewport.get(red.ws)!;
  assert.ok(!blueView.players.some(p=>p.id===red.p.id));
  const hiddenShot=blueView.projectiles.find(p=>p.visual==='lux_q');
  assert.ok(hiddenShot);assert.equal(hiddenShot.launch,undefined);
  assert.ok(redView.projectiles.find(p=>p.visual==='lux_q')?.launch);
  assert.equal(rawReferences.get(blue.ws)!.structures,rawReferences.get(ally.ws)!.structures);
  assert.equal(rawReferences.get(red.ws)!.scoreboard,rawReferences.get(ally.ws)!.scoreboard);
  red.p.x=blue.p.x+80;red.p.y=LANE_Y;red.p.inBush=false;
  red.p.vayneWStacksBy.set(blue.p.id,2);
  compare();
  assert.equal(viewport.get(blue.ws)!.players.find(p=>p.id===red.p.id)?.vayneWStacks,2);
  assert.equal(viewport.get(ally.ws)!.players.find(p=>p.id===red.p.id)?.vayneWStacks,0);
  spawnMinionWave(room);
  compare();
  const commonMinions=rawReferences.get(blue.ws)!.minions;
  assert.equal(rawReferences.get(red.ws)!.minions,commonMinions);
  assert.equal(rawReferences.get(ally.ws)!.minions,commonMinions);
  const m=[...room.minions.values()].find(m=>m.team==='blue')!;
  red.p.heroMarks.set(m.id,room.time+1);
  compare();
  assert.notEqual(rawReferences.get(red.ws)!.minions,rawReferences.get(ally.ws)!.minions);
  assert.equal(viewport.get(red.ws)!.minions.find(p=>p.id===m.id)?.heroMark,'lux');
  assert.equal(viewport.get(ally.ws)!.minions.find(p=>p.id===m.id)?.heroMark,undefined);
  // A detached sink cannot intercept future normal sends.
  room.step(DT);assert.equal(blue.snapshot()?.tick,room.tick);
});


test('team mark memo preserves original order and does not leak private marks between viewers',()=>{
  const room=new GameRoom(),lux=join(room,'lux','blue'),lee=join(room,'leesin','blue'),leona=join(room,'leona','blue'),red=join(room,'vayne','red');
  const id=red.p.id;red.p.x=3250;
  lux.p.summonerTargets.F=id;lux.p.summonerState['F:mark']=3;lux.p.summoners=['flash','snowball'];
  lee.p.heroTarget=id;lee.p.heroState.leeQRemaining=3;
  leona.p.heroMarks.set(id,3);
  lux.p.heroMarks.set(id,3);
  lee.p.heroMarks.set(id,3);
  const observers=[lux,lee,leona,red];
  broadcastSnapshots(room);
  const originals=observers.map(v=>v.snapshot()!);
  const direct=new Map<WebSocket,SnapshotMessage>(),dispose=installSnapshotResearchSink(room,{send(ws,dto){direct.set(ws,JSON.parse(JSON.stringify(dto)));return true;}});
  broadcastSnapshots(room);dispose();
  for(const [i,v] of observers.entries())assert.deepEqual(direct.get(v.ws),originals[i]);
  const marks=(ws:WebSocket)=>direct.get(ws)!.players.find(p=>p.id===id)?.heroMarks;
  assert.deepEqual(marks(lux.ws),['snowball','leesin','lux','leona']);
  assert.deepEqual(marks(lee.ws),['snowball','leesin','leesin_e','leona']);
  assert.deepEqual(marks(leona.ws),['snowball','leesin','leona']);
  assert.equal(marks(red.ws),undefined);
});
