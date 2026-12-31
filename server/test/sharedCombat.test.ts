import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GameRoom} from '../src/gameRoom.js';
import {BRIDGE_TOP,BRIDGE_LEFT,DT,LANE_Y} from '../src/constants.js';
import {sweepTerrain} from '../src/physics.js';
import {applyCC,computeStats,isMinionExecutable} from '../src/combat.js';
import {validateSkillParams,validateLateGrowth} from '../src/champions.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {executeCast} from '../src/skills.js';
import type {WebSocket} from 'ws';

test('sweeps from exact wall contact cannot move outward but allow moving inward',()=>{
 const room=new GameRoom(),r=22;
 assert.equal(sweepTerrain(room,3000,BRIDGE_TOP+r,0,-1,80,r),0);
 assert.equal(sweepTerrain(room,BRIDGE_LEFT+r,LANE_Y,-1,0,80,r),0);
 assert.equal(sweepTerrain(room,3000,BRIDGE_TOP+r,0,1,80,r),80);
 assert.ok(Math.abs(sweepTerrain(room,3000,BRIDGE_TOP+r+20,0,-1,80,r)-20)<.001);
});
test('minion stun status is replicated to clients and removed after expiration',()=>{
 const room=new GameRoom();let snapshot:any;
 const ws={readyState:1,send(raw:string){const m=decodeTestFrame(this,raw);if(m.type==='snapshot')snapshot=m;}} as WebSocket;
 const id=room.handleConnect(ws);room.handleMessage(id,JSON.stringify({type:'join',username:'Annie',team:'blue',championId:'annie'}));
 for(let i=0;i<125;i++)room.step(DT);
 const m=[...room.minions.values()].find(x=>x.team==='red')!;
 applyCC(room,m,'stun',.4,0,id);room.step(DT);
 assert.equal(snapshot.minions.find((x:any)=>x.id===m.id).ccType,'stun');
 assert.ok(snapshot.minions.find((x:any)=>x.id===m.id).ccRemaining>0);
 for(let i=0;i<15;i++)room.step(DT);
 assert.equal(snapshot.minions.find((x:any)=>x.id===m.id).ccType,null);
});
test('validateSkillParams rejects zero/negative spacings, ticks and excessive segments (H5)',()=>{
 assert.throws(()=>validateSkillParams('braum','R',{range:510,fissureSpacing:0}));
 assert.throws(()=>validateSkillParams('morgana','W',{tickSeconds:0}));
 assert.throws(()=>validateSkillParams('braum','R',{range:510,fissureSpacing:1}));
});
test('overlapping slows and AS slows restore weaker remaining duration after stronger expires (M1)',()=>{
 const room=new GameRoom();
 const a=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
 const b=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
 room.handleMessage(a,JSON.stringify({type:'join',username:'a',team:'blue',championId:'garen'}));
 room.handleMessage(b,JSON.stringify({type:'join',username:'b',team:'red',championId:'vayne'}));
 const p=room.players.get(a)!;p.ranks.Q=1;p.x=3000;p.y=LANE_Y;computeStats(p,room);
 applyCC(room,p,'slow',2.5,0.3,b);
 applyCC(room,p,'slow',0.4,0.38,b);
 assert.equal(p.slowPct,0.38);
 for(let i=0;i<18;i++)room.step(DT);
 assert.equal(p.slowPct,0.3);assert.ok(p.slowRemaining>1.5);
 // Weak slow must never overwrite strong slow with <= 0.1s left.
 p.slows=[];p.slowPct=0;p.slowRemaining=0;
 applyCC(room,p,'slow',0.08,0.8,b);
 applyCC(room,p,'slow',1.0,0.2,b);
 assert.equal(p.slowPct,0.8);
 for(let i=0;i<4;i++)room.step(DT);
 assert.equal(p.slowPct,0.2);
 // AS slow mirrors same behavior; Garen Q clears only movement slow.
 applyCC(room,p,'as_slow',2.0,0.25,b);
 applyCC(room,p,'as_slow',0.2,0.5,b);
 assert.equal(p.asSlowPct,0.5);
 for(let i=0;i<8;i++)room.step(DT);
 assert.equal(p.asSlowPct,0.25);
 assert.ok(executeCast(room,p,'Q'));
 assert.equal(p.slowPct,0);assert.equal(p.asSlowPct,0.25);
});
test('server minion lastHit flag accounts for exhaust reduction and armor shred (M9)',()=>{
 const room=new GameRoom();
 const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
 room.handleMessage(id,JSON.stringify({type:'join',username:'v',team:'blue',championId:'vayne'}));
 const p=room.players.get(id)!;computeStats(p,room);
 spawnMinionWave(room);
 const m=[...room.minions.values()].find(x=>x.team==='red')!;
 const normalDmg=p.stats.ad*100/(100+m.armor);
 m.hp=normalDmg-1;
 assert.equal(isMinionExecutable(p,m),true);
 p.exhaust={remaining:2,damageReduction:0.3};
 assert.equal(isMinionExecutable(p,m),false);
 p.exhaust=undefined;
 m.hp=p.stats.ad*100/(100+m.armor*0.8)-1;
 m.armorShredRemaining=0;assert.equal(isMinionExecutable(p,m),false);
 m.armorShredRemaining=2;assert.equal(isMinionExecutable(p,m),true);
});


test('late growth rejects missing, nonnumeric and negative fields before stats can become NaN',()=>{
 const valid={afterLevel:11,hpPerLevel:45,armorPerLevel:2,mrPerLevel:2.5};
 assert.doesNotThrow(()=>validateLateGrowth('tank',valid));
 assert.throws(()=>validateLateGrowth('tank',{afterLevel:11,hpPerLevel:45,armorPerLevel:2}));
 assert.throws(()=>validateLateGrowth('tank',{...valid,hpPerLevel:-1}));
 assert.throws(()=>validateLateGrowth('tank',{...valid,mrPerLevel:NaN}));
 assert.throws(()=>validateLateGrowth('tank',{...valid,afterLevel:18}));
});
