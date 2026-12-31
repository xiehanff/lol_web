/** Deterministic 10-hero stress fixture, not a real match or balance test.
 * Usage: pnpm --dir server exec tsx scripts/fx-replay.ts ../client/test/.fx-replay.json */
import {writeFileSync} from 'node:fs';
import {decodeTestFrame} from '../test/snapshotWire.js';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {getMapConfig,DT,LANE_Y} from '../src/constants.js';
import {computeStats} from '../src/combatStats.js';
import {executeCast} from '../src/skills.js';
import type {ChampionId} from '../src/champions.js';
import type {SnapshotMessage,SkillKey} from '../src/protocol.js';
import type {PlayerEntity} from '../src/types.js';

const file=process.argv[2];if(!file)throw new Error('Provide a trace output path.');
let seed=20261229;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const room=new GameRoom(),frames:SnapshotMessage[]=[],players:PlayerEntity[]=[];
const picks:ChampionId[]=['lux','morgana','braum','ashe','xinzhao'];
for(const team of ['blue','red'] as const)for(const championId of picks){
  const capture=players.length===0;
  const ws={readyState:1,bufferedAmount:0,send(data:string){
    if(capture){const m=decodeTestFrame(this,data);if(m.type==='snapshot')frames.push(m);}
  }} as unknown as WebSocket;
  const id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:championId,championId,team}));
  players.push(room.players.get(id)!);
}
for(let i=0;i<players.length;i++){
  const p=players[i];p.level=11;p.ranks={Q:4,W:3,E:3,R:2};
  p.x=i<5?2770:3290;p.y=LANE_Y-180+(i%5)*90;computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
}
// Frequent casts keep visual load high. Restore resources and remove control
// before scripted casts; normal GameRoom snapshots still drive all VFX.
for(let tick=0;tick<450;tick++){
  for(const p of players){p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;}
  if(tick%45===0)for(const p of players){
    if(!p.alive)continue;
    p.ccHardRemaining=p.rootRemaining=p.silenceRemaining=0;p.charm=undefined;p.dash=null;
    const skill:SkillKey=p.championId==='lux'||p.championId==='braum'?'R':p.championId==='morgana'?'Q':'W';
    p.cooldowns[skill]=0;executeCast(room,p,skill,p.team==='blue'?3350:2710,p.y);
  }
  room.step(DT);
}
if(frames.length!==450||!frames.some(f=>f.effects.length))throw Error('Incomplete FX replay: '+frames.length+' frames');
writeFileSync(file,JSON.stringify({map:getMapConfig(),playerId:players[0].id,frames}));
console.log('FX replay:',frames.length,'frames,',players.length,'heroes →',file);
