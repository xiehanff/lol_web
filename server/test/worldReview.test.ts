import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {BUSHES,DT,LANE_Y} from '../src/constants.js';
import {applyDamage,computeStats} from '../src/combat.js';
import {abilitySnapshot,summonTibbers} from '../src/heroRuntime.js';
import {spawnMinionWave,updateMinions,updateRelics,updateStructures} from '../src/roomWorld.js';
import {executeCast} from '../src/skills.js';
import {broadcastSnapshots} from '../src/roomSnapshots.js';
import {visibleEffectsForTeam} from '../src/effectVisibility.js';
import {handleDevCommand} from '../src/training.js';
import type {ChampionId} from '../src/champions.js';
import type {Team,SnapshotMessage} from '../src/protocol.js';
function player(room:GameRoom,championId:ChampionId,team:Team,x:number,y=LANE_Y,dev=false,snapshots?:SnapshotMessage[]){
  const ws={readyState:1,send(raw:string){const msg=decodeTestFrame(this,raw);if(msg.type==='snapshot')snapshots?.push(msg);}} as unknown as WebSocket;
  const id=room.handleConnect(ws,dev);
  room.handleMessage(id,JSON.stringify({type:'join',username:championId,championId,team}));
  const p=room.players.get(id)!;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.x=x;p.y=y;computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;return p;
}

test('turret aggro prioritizes champion damage over minions but cannot reset ramp by alternating attackers',()=>{
  const room=new GameRoom(),x=room.structures.get('blue_turret')!.x;
  const defender=player(room,'lux','blue',x-100);
  const a=player(room,'vayne','red',x+200),b=player(room,'vi','red',x+220),tower=room.structures.get('blue_turret')!;
  spawnMinionWave(room);const minion=[...room.minions.values()].find(m=>m.team==='red')!;minion.x=tower.x+180;minion.y=tower.y;
  updateStructures(room,DT);assert.equal(tower.targetId,minion.id);
  applyDamage(room,a,defender,10,'true','skill');assert.equal(tower.targetId,a.id);
  tower.aaCooldown=0;updateStructures(room,DT);tower.aaCooldown=0;updateStructures(room,DT);assert.equal(tower.rampStacks,1);
  applyDamage(room,b,defender,10,'true','skill');assert.equal(tower.targetId,a.id);
  tower.aaCooldown=0;updateStructures(room,DT);assert.equal(tower.rampStacks,2);
  a.x=tower.x+tower.range+a.radius+10;applyDamage(room,b,defender,10,'true','skill');
  assert.equal(tower.targetId,b.id);assert.equal(tower.rampStacks,0);
});

test('invalid stealth, untargetable or dead late damage source cannot steal aggro or leave a hidden targetId',()=>{
  const room=new GameRoom(),x=room.structures.get('blue_turret')!.x,snaps:SnapshotMessage[]=[];
  const victim=player(room,'lux','blue',x-100,LANE_Y,false,snaps);
  const yi=player(room,'masteryi','red',x+200),tower=room.structures.get('blue_turret')!;
  for(const kind of ['stealth','alpha','dead']){
    tower.targetId=null;yi.alive=kind!=='dead';yi.invisibleRemaining=kind==='stealth'?1:0;yi.heroState.yiQ=kind==='alpha'?1:0;
    // Damage can arrive after the source has gone invisible, died or entered Alpha.
    room.switchTurretAggro(yi,victim);assert.equal(tower.targetId,null,kind);
    tower.targetId=yi.id;broadcastSnapshots(room);
    assert.equal(snaps.at(-1)!.structures.find(s=>s.id===tower.id)!.targetId,null,kind);
  }
});

test('ordinary bush target inside turret range is visible to tower team, not globally stealth, and visibility ends with tower',()=>{
  const room=new GameRoom(),x=room.structures.get('blue_turret')!.x,snaps:SnapshotMessage[]=[];
  const defender=player(room,'lux','blue',x-220,LANE_Y,false,snaps);
  const bush=BUSHES.find(b=>b.id==='bush_blue_bottom')!;
  const enemy=player(room,'vayne','red',bush.x+10,bush.y+10),tower=room.structures.get('blue_turret')!;
  assert.equal(room.isEnemyVisibleToTeam(enemy,defender.team),true);
  updateStructures(room,DT);assert.equal(tower.targetId,enemy.id);
  broadcastSnapshots(room);assert.ok(snaps.at(-1)!.players.some(p=>p.id===enemy.id));
  assert.equal(snaps.at(-1)!.structures.find(s=>s.id===tower.id)!.targetId,enemy.id);
  enemy.invisibleRemaining=1;assert.equal(room.isEnemyVisibleToTeam(enemy,defender.team),false);
  updateStructures(room,DT);assert.equal(tower.targetId,null);
  enemy.invisibleRemaining=0;tower.alive=false;assert.equal(room.isEnemyVisibleToTeam(enemy,defender.team),false);
});

test('attached aura coordinates are shared with owner team but not enemies without bush vision',()=>{
  const bush=BUSHES[4],x=bush.x+bush.w/2,y=bush.y+bush.h/2;
  for(const [hero,skill,visual] of [['leona','W','leona_w'],['swain','R','swain_r'],['morgana','R','morgana_r']] as const){
    const room=new GameRoom(),caster=player(room,hero,'blue',x,y),enemy=player(room,'lux','red',x,y+120);
    assert.equal(room.isEnemyVisibleToTeam(caster,'red'),false,hero);
    assert.ok(executeCast(room,caster,skill,caster.x,caster.y),hero);
    assert.ok(abilitySnapshot(room,'blue').zones.some(z=>z.visual===visual),hero);
    assert.ok(!abilitySnapshot(room,'red').zones.some(z=>z.visual===visual),hero);
    enemy.y=y;assert.ok(abilitySnapshot(room,'red').zones.some(z=>z.visual===visual),hero);
    enemy.y=y+120;assert.ok(!abilitySnapshot(room,'red').zones.some(z=>z.visual===visual),hero);
  }
});

test('bush sapling uses point vision, not caster visibility; public ground zones are retained',()=>{
  const bush=BUSHES[4],x=bush.x+bush.w/2,y=bush.y+bush.h/2;
  const room=new GameRoom(),caster=player(room,'maokai','blue',x,y),enemy=player(room,'lux','red',x+500,y+150);
  assert.ok(executeCast(room,caster,'E',x,y));caster.y=y+150;
  assert.equal(room.isEnemyVisibleToTeam(caster,'red'),true);
  assert.ok(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='maokai_e_bush'));
  assert.ok(!abilitySnapshot(room,'red').zones.some(z=>z.visual==='maokai_e_bush'));
  enemy.x=x;enemy.y=y;assert.ok(abilitySnapshot(room,'red').zones.some(z=>z.visual==='maokai_e_bush'));
  // Ordinary public ground telegraphs remain visible even if the caster is hidden.
  const lux=enemy;lux.cooldowns.Q=0;lux.ranks.R=1;lux.animTimer=0;lux.mp=lux.stats.maxMp;
  assert.ok(executeCast(room,lux,'R',lux.x+200,lux.y));
  assert.ok(!abilitySnapshot(room,'blue').zones.some(z=>z.visual==='lux_r_charge'));
  assert.ok(visibleEffectsForTeam(room,'blue').some(e=>e.visual==='lux_r'&&e.telegraph));
});

test('training dummy cannot claim relic, heal from it or grant bush vision',()=>{
  const room=new GameRoom(true),hero=player(room,'vayne','blue',3300,LANE_Y,true);
  const r=room.relics[0];r.available=true;
  handleDevCommand(room,hero,{type:'dev_dummy',x:r.x,y:r.y});
  const dummy=[...room.players.values()].find(p=>p.trainingDummy)!;assert.ok(dummy);dummy.hp=100;
  updateRelics(room,DT);assert.equal(r.available,true);
  hero.x=r.x+15;hero.y=r.y;hero.hp=100;updateRelics(room,DT);
  assert.equal(r.healTriggerTeam,'blue');assert.equal(r.available,false);r.healTimer=0;
  updateRelics(room,DT);assert.equal(dummy.hp,100);assert.ok(hero.hp>100);
  const b=BUSHES[4];dummy.x=hero.x=b.x+20;dummy.y=hero.y=b.y+20;
  assert.equal(room.isEnemyVisibleToTeam(hero,'red'),false);
});

test('Tibbers pursues visible champion within existing acquireRange rather than farther lane minion; normal minion still lane focused',()=>{
  const room=new GameRoom();room.structures.clear();
  const owner=player(room,'annie','blue',3000),enemy=player(room,'lux','red',3200);
  spawnMinionWave(room);const minion=[...room.minions.values()].find(m=>m.team==='red')!;
  const lane=[...room.minions.values()].find(m=>m.team==='blue'&&m.minionType==='melee')!;room.minions.clear();
  minion.x=3370;minion.y=LANE_Y;lane.x=3000;lane.y=LANE_Y+120;room.minions.set(minion.id,minion);room.minions.set(lane.id,lane);
  summonTibbers(room,owner,{x:3000,y:LANE_Y,duration:10,hp:1000,radius:25,ad:20,armor:30,mr:30,range:58,as:.8,ms:250,auraRadius:100,auraDps:10});
  const bear=[...room.minions.values()].find(m=>m.summon)!;
  const x=bear.x;updateMinions(room,DT);assert.ok(bear.x>x);
  // A champion on the other side changes the preferred direction, despite a minion still east.
  enemy.x=2800;const before=bear.x,laneBefore=lane.x;updateMinions(room,DT);assert.ok(bear.x<before);assert.ok(lane.x>laneBefore);
});
