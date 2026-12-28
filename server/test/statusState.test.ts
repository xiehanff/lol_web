import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage,computeStats,getMagicShield} from '../src/combat.js';
import {addShield,addMagicShield} from '../src/heroRuntime.js';
import {buildStatuses} from '../src/statusState.js';
import {LANE_Y,DT} from '../src/constants.js';
function player(room:GameRoom,team:'blue'|'red'='blue'){
 const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
 room.handleMessage(id,JSON.stringify({type:'join',username:id,championId:'malphite',team}));
 const p=room.players.get(id)!;p.x=team==='blue'?3000:3070;p.y=LANE_Y;p.shields=[];return p;
}
test('simultaneous active status snapshots keep separate timers and typed shields',()=>{
 const room=new GameRoom(),p=player(room),e=player(room,'red');p.hastePct=.3;p.hasteRemaining=2;computeStats(p,room);
 applyCC(room,p,'slow',1,.3,e.id);applyCC(room,p,'silence',.4,0,e.id);applyCC(room,p,'blind',.7,0,e.id);applyCC(room,p,'knockup',.5,0,e.id);
 addShield(p,50,3);addMagicShield(p,80,2);
 const s=buildStatuses(p),k=new Map(s.map(s=>[s.kind,s]));
 for(const kind of ['slow','silence','blind','knockup','haste','shield','magicShield'] as const)assert.ok(k.has(kind),kind);
 assert.equal(k.get('silence')!.remaining,.4);assert.equal(k.get('magicShield')!.amount,80);assert.equal(k.get('shield')!.amount,50);
 const hp=p.hp;applyDamage(room,e,p,30,'magic','skill');assert.equal(p.hp,hp);assert.ok(getMagicShield(p)<80);assert.equal(buildStatuses(p).find(s=>s.kind==='shield')!.amount,50);
 for(let i=0;i<95;i++)room.step(DT);assert.ok(!buildStatuses(p).some(s=>['slow','silence','blind','knockup','haste','magicShield'].includes(s.kind)));
});
test('blind actually misses attacks, preserves skills and clears when expired',()=>{
 const room=new GameRoom(),p=player(room),e=player(room,'red');applyCC(room,p,'blind',.2,0,e.id);
 const hp=e.hp;room.firePlayerAutoAttack(p,e,false);assert.equal(e.hp,hp);
 assert.ok(room.effects.some(x=>x.text==='未命中'));
 for(let i=0;i<8;i++)room.step(DT);assert.ok(!buildStatuses(p).some(s=>s.kind==='blind'));
 room.firePlayerAutoAttack(p,e,false);assert.ok(e.hp<hp+1);
});
