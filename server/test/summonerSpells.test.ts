import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import config from '../src/config/summoners.json' with {type:'json'};
import {GameRoom} from '../src/gameRoom.js';
import type {ChampionId} from '../src/champions.js';
import {applyDamage,computeStats,getTotalShield} from '../src/combat.js';
import {abilitySnapshot,updateAbilityRuntime} from '../src/heroRuntime.js';
import {updatePlayerDash} from '../src/skillDashes.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {broadcastSnapshots} from '../src/roomSnapshots.js';
import type {SnapshotMessage} from '../src/protocol.js';
import {BRIDGE_RIGHT,BUSHES,DT,LANE_Y} from '../src/constants.js';
import {hasSummonerMark,normalizeSummoners,summonerSnapshot,tickSummoners} from '../src/summonerSpells.js';
import type {PlayerEntity} from '../src/types.js';

const near=(actual:number,expected:number,eps=1e-6)=>assert.ok(Math.abs(actual-expected)<eps,`${actual} != ${expected}`);
function join(room:GameRoom,championId:ChampionId,team:'blue'|'red',summoners:unknown,x=3000,dev=false){
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const id=room.handleConnect(ws,dev);
  room.handleMessage(id,JSON.stringify({type:'join',username:championId,championId,team,summoners}));
  const p=room.players.get(id)!;
  assert.equal(p.championId,championId);
  p.x=x;p.y=LANE_Y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};
  computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return p;
}
function cast(room:GameRoom,p:PlayerEntity,slot:string,targetX?:number,targetY?:number,targetId?:string){
  room.handleMessage(p.id,JSON.stringify({type:'cast_summoner',slot,targetX,targetY,targetId}));
}
function step(room:GameRoom,seconds:number){for(let i=0;i<Math.ceil(seconds/DT);i++)room.step(DT);}

test('Summoner equipment normalizes strictly; invalid duplicate and spoofed slot messages do not cast or reset equipment',()=>{
  assert.deepEqual(normalizeSummoners(['ghost','barrier']),['ghost','barrier']);
  for(const bad of [null,['flash'],['flash','flash'],['flash','__proto__'],['flash','ghost','barrier']])
    assert.deepEqual(normalizeSummoners(bad),['flash','snowball']);
  const room=new GameRoom(),p=join(room,'garen','blue',['flash','exhaust']);
  assert.deepEqual(p.summoners,['flash','exhaust']);
  const x=p.x;cast(room,p,'Q',x+500,p.y);near(x,p.x);
  cast(room,p,'D',x+500,p.y);near(p.x,x+config.flash.range);
  const cd=p.summonerCooldowns.D;
  room.handleMessage(p.id,JSON.stringify({type:'join',username:'spoof',championId:'vayne',team:'red',summoners:['ghost','barrier']}));
  assert.equal(p.championId,'garen');assert.deepEqual(p.summoners,['flash','exhaust']);near(p.summonerCooldowns.D,cd);
});

test('Flash preserves mana and AA cooldown, clips bridge edges/buildings, and is blocked under root or hard CC',()=>{
  const room=new GameRoom(),p=join(room,'vayne','blue',['flash','barrier']);
  const mp=p.mp;p.aaCooldown=1;p.aaWindup=.1;p.moveTarget={x:p.x+300,y:p.y};
  p.rootRemaining=1;cast(room,p,'D',p.x+100,p.y);near(p.summonerCooldowns.D,0);p.rootRemaining=0;
  p.ccHardRemaining=1;cast(room,p,'D',p.x+100,p.y);near(p.summonerCooldowns.D,0);p.ccHardRemaining=0;
  const start=p.x;cast(room,p,'D',p.x+1000,p.y);
  near(p.x,start+config.flash.range);near(p.summonerCooldowns.D,config.flash.cooldown);
  near(p.mp,mp);near(p.aaCooldown,1);near(p.aaWindup,0);assert.equal(p.moveTarget,null);
  p.summonerCooldowns.D=0;p.x=BRIDGE_RIGHT-p.radius-20;
  cast(room,p,'D',p.x+500,p.y);near(p.x,BRIDGE_RIGHT-p.radius);
  p.summonerCooldowns.D=0;const tower=room.structures.get('blue_turret')!;
  p.x=tower.x-tower.radius-p.radius-35;p.y=tower.y;
  cast(room,p,'D',p.x+500,p.y);assert.ok(p.x<=tower.x-tower.radius-p.radius+1e-5);
});

test('Ghost stacks independently with hero haste; barrier absorbs damage, breaks, and expires without consuming mana',()=>{
  const room=new GameRoom(),p=join(room,'vayne','blue',['ghost','barrier']),enemy=join(room,'garen','red',['flash','ghost'],3400);
  p.hasteRemaining=10;p.hastePct=.15;computeStats(p,room);const base=p.stats.ms,mp=p.mp;
  cast(room,p,'D');computeStats(p,room);near(p.stats.ms,base*(1+config.ghost.moveSpeedPct));
  assert.ok(summonerSnapshot(p).D.active);near(p.summonerCooldowns.D,config.ghost.cooldown);
  cast(room,p,'F');const shield=config.barrier.baseShield+config.barrier.shieldPerLevel*(p.level-1),hp=p.hp;
  near(getTotalShield(p),shield);near(p.mp,mp);
  applyDamage(room,enemy,p,shield-10,'true','skill');near(p.hp,hp);near(getTotalShield(p),10);
  applyDamage(room,enemy,p,20,'true','skill');near(p.hp,hp-10);near(getTotalShield(p),0);
  p.summonerCooldowns.F=0;step(room,config.barrier.duration+DT);cast(room,p,'F');assert.ok(getTotalShield(p)>0);
  step(room,config.barrier.duration+DT);near(getTotalShield(p),0);
  tickSummoners(room,p,config.ghost.duration+DT);computeStats(p,room);near(p.stats.ms,base);assert.equal(summonerSnapshot(p).D.active,false);
});

test('Exhaust only accepts a visible in-range enemy champion and reduces non-true damage before shields',()=>{
  const room=new GameRoom(),p=join(room,'garen','blue',['exhaust','ghost']),enemy=join(room,'vayne','red',['flash','ghost'],3400),ally=join(room,'vi','blue',['flash','ghost'],3080);
  cast(room,p,'D',undefined,undefined,ally.id);near(p.summonerCooldowns.D,0);
  cast(room,p,'D',undefined,undefined,enemy.id);near(p.summonerCooldowns.D,0);
  enemy.x=p.x+config.exhaust.range;
  cast(room,p,'D',undefined,undefined,enemy.id);
  near(p.summonerCooldowns.D,config.exhaust.cooldown);near(enemy.slowPct,config.exhaust.slowPct);near(enemy.exhaust!.remaining,config.exhaust.duration);
  near(applyDamage(room,enemy,p,100,'physical','aa'),100*100/(100+p.stats.armor)*(1-config.exhaust.damageReduction));
  near(applyDamage(room,enemy,p,100,'magic','aa'),100*100/(100+p.stats.mr)*(1-config.exhaust.damageReduction));
  near(applyDamage(room,enemy,p,100,'true','aa'),100);
  step(room,config.exhaust.duration+DT);assert.equal(enemy.exhaust,undefined);
  near(applyDamage(room,enemy,p,100,'physical','aa'),100*100/(100+p.stats.armor));
});

test('Snowball hits the nearest non-building enemy, marks only that target, supports validated second cast during CD',()=>{
  const room=new GameRoom(),p=join(room,'garen','blue',['snowball','ghost']),enemy=join(room,'vayne','red',['flash','ghost'],3500);
  spawnMinionWave(room);const minion=[...room.minions.values()].find(m=>m.team==='red')!;
  minion.x=p.x+220;minion.y=p.y;const mHp=minion.hp,enemyHp=enemy.hp;
  cast(room,p,'D',p.x+config.snowball.range,p.y);assert.equal(abilitySnapshot(room,p.team).projectiles[0].visual,'summoner_snowball');
  near(p.summonerCooldowns.D,config.snowball.cooldown);
  updateAbilityRuntime(room,config.snowball.range/config.snowball.speed);
  near(mHp-minion.hp,config.snowball.baseDamage+config.snowball.damagePerLevel*(p.level-1));near(enemy.hp,enemyHp);
  assert.ok(hasSummonerMark(p,minion.id));assert.equal(summonerSnapshot(p).D.markedCast?.targetId,minion.id);
  let blue:SnapshotMessage|undefined,red:SnapshotMessage|undefined;
  p.ws.send=(data:unknown)=>{blue=decodeTestFrame(p.ws,data);};
  enemy.ws.send=(data:unknown)=>{red=decodeTestFrame(enemy.ws,data);};
  broadcastSnapshots(room);
  assert.equal(blue?.minions.find(m=>m.id===minion.id)?.heroMark,'snowball');
  assert.notEqual(red?.minions.find(m=>m.id===minion.id)?.heroMark,'snowball');
  assert.equal(blue?.players.find(u=>u.id===p.id)?.summonerSpells?.D.markedCast?.targetId,minion.id);
  const cd=p.summonerCooldowns.D;
  cast(room,p,'D',undefined,undefined,enemy.id);assert.equal(p.dash,null);assert.ok(hasSummonerMark(p,minion.id));
  p.rootRemaining=1;cast(room,p,'D',undefined,undefined,minion.id);assert.equal(p.dash,null);p.rootRemaining=0;
  const hp=minion.hp;cast(room,p,'D',undefined,undefined,minion.id);assert.ok(p.dash);assert.equal(hasSummonerMark(p,minion.id),false);
  while(p.dash)updatePlayerDash(room,p,DT);
  near(hp-minion.hp,config.snowball.dashBaseDamage+config.snowball.dashDamagePerLevel*(p.level-1));near(p.summonerCooldowns.D,cd);
});

test('Snowball extends both phases by 50%, honors collision edges and rejects recast even marginally beyond authoritative range',()=>{
  const snow=config.snowball;
  near(snow.range,700*1.5);near(snow.recastRange,850*1.5);
  near(snow.speed,1000);near(snow.dashSpeed,1250);near(snow.cooldown,70);
  near(snow.baseDamage,50);near(snow.damagePerLevel,5);near(snow.dashBaseDamage,35);near(snow.dashDamagePerLevel,3);
  for(const hits of [true,false]){
    const room=new GameRoom(),p=join(room,'garen','blue',['snowball','ghost'],2500),enemy=join(room,'vayne','red',['flash','ghost'],3500);
    enemy.x=p.x+snow.range+enemy.radius+snow.corridorRadius+(hits?-.01:.01);
    const before=enemy.hp;
    near(summonerSnapshot(p).D.geometry!.range,snow.range);
    cast(room,p,'D',p.x+snow.range,p.y);
    updateAbilityRuntime(room,snow.range/snow.speed);
    assert.equal(hasSummonerMark(p,enemy.id),hits);
    near(before-enemy.hp,hits?snow.baseDamage+snow.damagePerLevel*(p.level-1):0);
    if(!hits)continue;
    const mark=summonerSnapshot(p).D.markedCast!;near(mark.range,snow.recastRange);
    const cd=p.summonerCooldowns.D;
    enemy.x=p.x+snow.recastRange+enemy.radius+.01;
    cast(room,p,'D',undefined,undefined,enemy.id);
    assert.equal(p.dash,null);assert.ok(hasSummonerMark(p,enemy.id));near(p.summonerCooldowns.D,cd);
    enemy.x=p.x+snow.recastRange+enemy.radius;
    const hp=enemy.hp;
    cast(room,p,'D',undefined,undefined,enemy.id);
    assert.ok(p.dash);assert.equal(hasSummonerMark(p,enemy.id),false);
    for(let i=0;i<100&&p.dash;i++)updatePlayerDash(room,p,DT);
    assert.equal(p.dash,null);
    near(hp-enemy.hp,snow.dashBaseDamage+snow.dashDamagePerLevel*(p.level-1));near(p.summonerCooldowns.D,cd);
  }
});

test('Snowball duplicate initial packet after hit cannot trigger a second-phase dash or spend the mark',()=>{
  const room=new GameRoom(),p=join(room,'garen','blue',['snowball','ghost']),enemy=join(room,'vayne','red',['flash','ghost'],3250);
  const initial={type:'cast_summoner',slot:'D',targetX:enemy.x,targetY:enemy.y};
  const send=()=>room.handleMessage(p.id,JSON.stringify(initial));
  send();updateAbilityRuntime(room,1);assert.ok(hasSummonerMark(p,enemy.id));
  const cd=p.summonerCooldowns.D,x=p.x,y=p.y;
  send();cast(room,p,'D');
  assert.equal(p.dash,null);near(p.x,x);near(p.y,y);near(p.summonerCooldowns.D,cd);
  assert.ok(hasSummonerMark(p,enemy.id));
  cast(room,p,'D',undefined,undefined,enemy.id);
  assert.ok(p.dash);assert.equal(hasSummonerMark(p,enemy.id),false);
});

test('Snowball mark reveals a fogged enemy to casting side only; expires and cannot reappear after death',()=>{
  const room=new GameRoom(),p=join(room,'garen','blue',['snowball','ghost']),enemy=join(room,'vayne','red',['flash','ghost'],3250);
  cast(room,p,'D',enemy.x,enemy.y);updateAbilityRuntime(room,1);
  assert.ok(hasSummonerMark(p,enemy.id));
  const bush=BUSHES.find(b=>b.id==='bush_red_top')!;enemy.x=bush.x+10;enemy.y=bush.y+10;
  assert.ok(room.isEnemyVisibleToTeam(enemy,'blue'));
  tickSummoners(room,p,config.snowball.recastWindow+DT);assert.equal(hasSummonerMark(p,enemy.id),false);assert.equal(room.isEnemyVisibleToTeam(enemy,'blue'),false);
  // Cast a second projectile but die before it reaches its target.
  p.summonerCooldowns.D=0;enemy.x=p.x+300;enemy.y=p.y;
  cast(room,p,'D',enemy.x,enemy.y);
  applyDamage(room,enemy,p,99999,'true','skill');assert.equal(p.alive,false);
  const cd=p.summonerCooldowns.D;step(room,.2);assert.equal(hasSummonerMark(p,enemy.id),false);
  assert.ok(p.summonerCooldowns.D<cd&&p.summonerCooldowns.D>0);
  p.respawnTimer=DT;step(room,.1);assert.ok(p.alive);assert.ok(p.summonerCooldowns.D>0);assert.equal(summonerSnapshot(p).D.active,false);
  room.resetWorld();near(p.summonerCooldowns.D,0);assert.deepEqual(p.summoners,['snowball','ghost']);
});

test('Authorized no-cooldown training keeps snowball flight and recast locks, but starts ready after mark expires',()=>{
  const room=new GameRoom(true),p=join(room,'garen','blue',['snowball','flash'],3000,true),enemy=join(room,'vayne','red',['flash','ghost'],3300);
  room.handleMessage(p.id,JSON.stringify({type:'dev_options',noCooldown:true,infiniteResource:false}));
  cast(room,p,'D',enemy.x,enemy.y);cast(room,p,'D',enemy.x,enemy.y);
  assert.equal(abilitySnapshot(room,p.team).projectiles.length,1);
  updateAbilityRuntime(room,1);assert.ok(hasSummonerMark(p,enemy.id));
  cast(room,p,'D',undefined,undefined,enemy.id);assert.ok(p.dash);while(p.dash)updatePlayerDash(room,p,DT);
  tickSummoners(room,p,DT);near(p.summonerCooldowns.D,0);
  assert.equal(hasSummonerMark(p,enemy.id),false);
});

test('Exhaust gives assist credit even if an existing stronger slow is not replaced',()=>{
 const room=new GameRoom(),p=join(room,'garen','blue',['exhaust','ghost']),ally=join(room,'vi','blue',['flash','ghost'],3080),enemy=join(room,'vayne','red',['flash','ghost'],3250);
 enemy.slowPct=.7;enemy.slowRemaining=3;
 cast(room,p,'D',undefined,undefined,enemy.id);
 assert.ok(enemy.exhaust);assert.equal(enemy.slowPct,.7);
 applyDamage(room,ally,enemy,99999,'true','skill');
 assert.equal(p.assists,1);
});

test('Flash uses standard ARAM cooldown of 300 seconds with 70 summoner haste, independent of hero ability haste',()=>{
  const room=new GameRoom(),p=join(room,'lux','blue',['flash','snowball']);
  p.stats.abilityHaste=150;
  cast(room,p,'D',p.x+100,p.y);
  near(summonerSnapshot(p).D.maxCd,300/1.7);near(p.summonerCooldowns.D,300/1.7);
  tickSummoners(room,p,60);
  near(p.summonerCooldowns.D,300/1.7-60);
  const x=p.x;cast(room,p,'D',x+100,p.y);near(p.x,x);
  tickSummoners(room,p,120);cast(room,p,'D',x+100,p.y);near(p.x,x+100);
});
test('Snowball remains a fixed free-aim ray: a sidestep evades, movement along the line does not',()=>{
  for(const sideways of [false,true]){
    const room=new GameRoom(),p=join(room,'garen','blue',['snowball','flash'],3000);
    const target=join(room,'vayne','red',['flash','ghost'],3400);
    const hp=target.hp,start={x:target.x,y:target.y};
    cast(room,p,'D',target.x,target.y); // only a coordinate, no target ID
    room.handleMessage(target.id,JSON.stringify({type:'move',x:start.x+(sideways?0:200),y:start.y+(sideways?200:0)}));
    step(room,1);
    assert.ok(Math.hypot(target.x-start.x,target.y-start.y)>60,'target must actually have moved');
    assert.equal(target.hp<hp,!sideways);
    assert.equal(hasSummonerMark(p,target.id),!sideways);
  }
});
