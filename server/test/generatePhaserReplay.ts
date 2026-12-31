import {decodeTestFrame} from './snapshotWire.js';
// Explicit development benchmark: build deterministic authority snapshots,
// keeping all ten heroes alive to stress rendering, not to measure balance.
import {closeSync,openSync,writeFileSync,writeSync} from 'node:fs';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {positionDiscontinuityEpoch} from '../src/positionDiscontinuity.js';
import {DT,getMapConfig,LANE_Y,WORLD_W} from '../src/constants.js';
import type {SnapshotMessage} from '../src/protocol.js';
import type {ChampionId} from '../src/champions.js';

let seed=13;
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const room=new GameRoom(),frames:SnapshotMessage[]=[];
// Network research captures the exact JSON that would be sent to every peer,
// without exposing production player data or changing the simulation.
const networkTrace=process.argv[4]==='--network-trace';
const traceFd=networkTrace?openSync(process.argv[2],'w'):undefined;
// Opt-in server-only marker sidecar for motion transport research. Raw wire
// snapshots stay byte-for-byte unchanged. Never send hidden roster entries.
const markerFd=networkTrace&&process.argv.includes('--motion-markers')?
  openSync(process.argv[2]+'.discontinuities.tsv','w'):undefined;
const groups:ChampionId[][]=[
  ['lucian','lux','braum','vi','ashe','morgana','jinx','syndra','malphite','maokai'],
  ['vayne','annie','blitzcrank','xinzhao','garen','leesin','swain','ahri','missfortune','tryndamere'],
  ['pantheon','veigar','akali','masteryi','leona','lucian','lux','braum','vi','morgana'],
  ['talon','lux','vi','ashe','leona','morgana','jinx','syndra','malphite','maokai'],
];
const ids=groups[Number(process.argv[3]??1)-1];
if(!ids)throw Error('choose replay group 1, 2, 3 or 4');
const players=ids.map((championId,i)=>{
  const ws={readyState:1,bufferedAmount:0,send(raw:string){
    const msg=decodeTestFrame(this,raw);
    if(traceFd!==undefined&&msg.type==='snapshot'){
      const raw=JSON.stringify(msg);
      writeSync(traceFd,i+'\t'+raw+'\n');
      if(markerFd!==undefined){
        const {tick,players:visible}=JSON.parse(raw) as SnapshotMessage;
        const discontinuities=Object.fromEntries(visible.map(p=>[p.id,positionDiscontinuityEpoch(room.players.get(p.id)!)]));
        writeSync(markerFd,i+'\t'+JSON.stringify({tick,discontinuities})+'\n');
      }
    }
    if(i!==0)return;
    if(msg.type==='snapshot')frames.push(msg);
  }} as unknown as WebSocket;
  const id=room.handleConnect(ws),team=i<5?'blue':'red';
  room.handleMessage(id,JSON.stringify({type:'join',username:championId,championId,team}));
  const p=room.players.get(id)!;
  p.level=18;p.ranks={Q:5,W:5,E:5,R:3};computeStats(p,room);
  p.x=WORLD_W/2+(team==='blue'?-1:1)*(100+(i%5)*32);p.y=LANE_Y+(i%5-2)*88;
  p.moveTarget=null;
  return p;
});
for(let wave=0;wave<3;wave++)spawnMinionWave(room);
for(const [i,m] of [...room.minions.values()].entries()){
  m.x=WORLD_W/2+(m.team==='blue'?-1:1)*(260+i%8*32);m.y=LANE_Y+(i%8-3.5)*44;
}
const accepted:Record<string,number>={};
for(let tick=0;tick<600;tick++){
  for(const [i,p] of players.entries()){
    if(!p.alive)continue;
    p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
    const enemy=players[(i+5)%10];
    if((tick+i*7)%60===0){
      const skill=(['Q','W','E','R'] as const)[Math.floor((tick+i*7)/60)%4];
      if(executeCast(room,p,skill,enemy.x,enemy.y,enemy.id)){accepted[p.championId]=(accepted[p.championId]??0)+1;if(p.championId==='talon')accepted['talon_'+skill]=(accepted['talon_'+skill]??0)+1;}
    }
    if(tick%90===0)p.moveTarget={x:WORLD_W/2+(p.team==='blue'?-1:1)*(130+i%5*42),y:LANE_Y+Math.sin(tick/90+i)*240};
  }
  room.step(DT);
}
if(frames.length!==600)throw Error('missing replay frames: '+frames.length);
if(markerFd!==undefined)closeSync(markerFd);
if(traceFd!==undefined)closeSync(traceFd);
else writeFileSync(process.argv[2]??'../client/test/.fx-replay.json',JSON.stringify({map:getMapConfig(),playerId:players[0].id,frames}));
console.log(JSON.stringify({frames:frames.length,heroes:ids,accepted,maximumVisiblePlayers:Math.max(...frames.map(f=>f.players.length)),maximumProjectiles:Math.max(...frames.map(f=>f.projectiles.length)),maximumMinions:Math.max(...frames.map(f=>f.minions.length))}));
