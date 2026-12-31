import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {CHAMPIONS,basicAttackOf,type ChampionId} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
import type {SnapshotMessage,SnapshotPlayer} from '../src/protocol.js';
function player(room:GameRoom,championId:ChampionId,team:'blue'|'red',x:number,level:number,packets:SnapshotMessage[]){
 const ws={readyState:1,send(data:string){try{const m=decodeTestFrame(this,data);if(m.type==='snapshot')packets.push(m);}catch{}}} as unknown as WebSocket;
 const id=room.handleConnect(ws);room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
 const p=room.players.get(id)!;p.x=x;p.y=LANE_Y;p.level=level;p.ranks=level===18?{Q:5,W:5,E:5,R:3}:{Q:1,W:1,E:1,R:0};
 computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;return p;
}
function inspect(packets:SnapshotMessage[],id:string){return packets.flatMap(s=>s.players.filter(p=>p.id===id));}
test('all champions keep the actual attack pose through at least two snapshots at low and high level',()=>{
 for(const champion of Object.keys(CHAMPIONS) as ChampionId[]){
  for(const level of [3,18]){
   const packet:SnapshotMessage[]=[],room=new GameRoom(),p=player(room,champion,'blue',3000,level,packet),enemy=player(room,'garen','red',3070,level,[]);
   const expected=1/p.stats.as;room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
   let previous=0;const starts:number[]=[];
   for(let i=0;i<Math.ceil((expected*3+.5)/DT);i++){
    room.step(DT);
    if(p.aaCooldown>previous+.1)starts.push(i);
    previous=p.aaCooldown;
   }
   const frames=inspect(packet,p.id),attack=frames.filter(f=>f.attackPhase==='attack');
   assert.ok(attack.length>=2,`${champion} lv ${level} actual attack phase skipped`);
   const first=frames.findIndex(f=>f.attackPhase==='attack');
   assert.equal(frames[first+1]?.attackPhase,'attack',`${champion} lv ${level} only one snapshot`);
   assert.ok(starts.length>=2,`${champion} lv ${level} did not attack twice`);
   assert.ok(Math.abs((starts[1]-starts[0])*DT-expected)<DT*2,`${champion} lv ${level} attack cooldown changed`);
  }
 }
});
test('Vayne keeps Q empowered snapshot after the actual shot consumes Q and movement remains immediate',()=>{
 const packet:SnapshotMessage[]=[],room=new GameRoom(),p=player(room,'vayne','blue',3000,18,packet),enemy=player(room,'garen','red',3170,18,[]);
 p.vayneQEmpowered=true;p.vayneQEmpowerTimer=3;p.vayneQWaitingCd=true;
 room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
 for(let i=0;i<30&&!room.projectiles.some(q=>q.ownerId===p.id);i++)room.step(DT);
 assert.ok(room.projectiles.some(q=>q.ownerId===p.id&&q.radius===basicAttackOf('vayne').projectile!.empoweredRadius));
 assert.equal(p.vayneQEmpowered,false);
 const snap=inspect(packet,p.id).at(-1)!;
 assert.equal(snap.attackPhase,'attack');assert.equal(snap.attackEmpowered,true);
 const before=p.x,cd=p.aaCooldown;room.handleMessage(p.id,JSON.stringify({type:'move',x:before-150,y:p.y}));room.step(DT);
 assert.ok(p.x<before,'visual contact window must not lock movement');assert.ok(p.aaCooldown<cd,'cooldown must continue ticking');
});
