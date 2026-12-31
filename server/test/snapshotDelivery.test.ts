import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {LobbyCoordinator} from '../src/lobbyCoordinator.js';
import {DT,LANE_Y} from '../src/constants.js';
import {SNAPSHOT_BUFFER_LIMIT} from '../src/socketDelivery.js';
import {requestSnapshotKeyframe} from '../src/snapshotDelivery.js';
import {SnapshotStream} from '../../shared/network/snapshotStream.mjs';
import type {SnapshotMessage,BattleEffectsMessage} from '../src/protocol.js';
import {launchLine,updateAbilityRuntime} from '../src/heroRuntime.js';
function mock(){
  return {readyState:1,bufferedAmount:0,packets:[] as any[],closes:[] as number[],send(raw:string){this.packets.push(JSON.parse(raw));},
    close(code:number){this.closes.push(code);this.readyState=3;},terminate(){this.readyState=3;}};
}
function joined(room:GameRoom){
  const raw=mock(),ws=raw as unknown as WebSocket;
  const id=room.handleConnect(ws);room.handleMessage(id,JSON.stringify({type:'join',username:'delta',championId:'lux',team:'blue'}));
  const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;return {raw,ws,p};
}
const statePackets=(s:ReturnType<typeof mock>)=>s.packets.filter(Array.isArray);
test('new protocol required; older or unknown version cannot establish session',()=>{
  const lobby=new LobbyCoordinator();
  try{
    for(const snapshotProtocol of [undefined,0,1,3,'2']){
      const raw=mock(),ws=raw as unknown as WebSocket;lobby.attach(ws);
      lobby.message(ws,JSON.stringify({type:'hello',snapshotProtocol}));
      assert.equal(lobby.playerCount,0);
      assert.equal(raw.packets[0].code,'protocol_mismatch');assert.deepEqual(raw.closes,[1013]);
    }
    const raw=mock(),ws=raw as unknown as WebSocket;lobby.attach(ws);
    lobby.message(ws,JSON.stringify({type:'hello',snapshotProtocol:2}));
    assert.equal(raw.packets.at(-1).snapshotProtocol,2);assert.equal(lobby.playerCount,1);
  }finally{lobby.stop();}
});
test('skipped state never advances baseline; terminal and effect still reliable; resync forces only requested peer',()=>{
  const room=new GameRoom(),a=joined(room),b=joined(room);
  const reader=new SnapshotStream<SnapshotMessage,BattleEffectsMessage>();
  room.step(DT);
  const initial=statePackets(a.raw).at(-1);assert.equal(initial[0],'K');assert.equal(reader.receive(initial)?.tick,1);
  a.raw.bufferedAmount=SNAPSHOT_BUFFER_LIMIT;
  launchLine(room,a.p,{tx:a.p.x+20,ty:a.p.y,range:20,radius:4,speed:1000,visual:'lux_q'});
  updateAbilityRuntime(room,.1);
  room.emitEffect({kind:'hero_area',x:a.p.x,y:a.p.y,radius:20,duration:.1});
  room.step(DT);
  assert.equal(statePackets(a.raw).length,1);
  const events=a.raw.packets.at(-1);assert.equal(events.type,'battle_effects');assert.equal(events.epoch,initial[1]);
  assert.equal(events.effects.length,1);assert.equal(events.projectileEnds.length,1);reader.receive(events);
  a.raw.bufferedAmount=0;
  room.step(DT);
  const next=statePackets(a.raw).at(-1);assert.equal(next[0],'D');assert.equal(next[3],initial[2]);
  const reconstructed=reader.receive(next) as SnapshotMessage;
  assert.equal(reconstructed.tick,3);assert.deepEqual(reconstructed.projectileEnds,events.projectileEnds);
  assert.ok(!a.raw.packets.slice(-1).some(p=>p.type==='battle_effects'));
  requestSnapshotKeyframe(a.ws,initial[1]+1,1000);room.step(DT);assert.equal(statePackets(a.raw).at(-1)[0],'D');
  // Drop tick 4 at the application receiver. Tick 5 must fail, not update.
  room.step(DT);assert.equal(reader.receive(statePackets(a.raw).at(-1)),undefined);
  const request=reader.decoder.takeKeyframeRequest();assert.ok(request);assert.equal(request.epoch,initial[1]);
  requestSnapshotKeyframe(a.ws,request.epoch,1001);room.step(DT);
  assert.equal(statePackets(a.raw).at(-1)[0],'K');assert.equal(statePackets(b.raw).at(-1)[0],'D');
  assert.equal(reader.receive(statePackets(a.raw).at(-1))?.tick,6);
  requestSnapshotKeyframe(a.ws,request.epoch,1002);room.step(DT);assert.equal(statePackets(a.raw).at(-1)[0],'D');
});
test('world reset changes epoch and cannot carry old terminal events into next match',()=>{
  const room=new GameRoom(),a=joined(room),reader=new SnapshotStream<SnapshotMessage,BattleEffectsMessage>();
  room.step(DT);const initial=statePackets(a.raw).at(-1);reader.receive(initial);
  const old={type:'battle_effects',epoch:initial[1],tick:2,effects:[],projectileEnds:[{id:'old',endedAtTick:2}]};
  reader.receive(old);
  room.resetWorld();room.step(DT);
  const current=statePackets(a.raw).at(-1);assert.equal(current[0],'K');assert.ok(current[1]>initial[1]);
  assert.equal((reader.receive(current) as SnapshotMessage).projectileEnds,undefined);
  assert.equal(reader.receive(old),undefined);assert.equal(reader.receive(initial),undefined);
});
