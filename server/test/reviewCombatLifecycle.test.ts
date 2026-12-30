import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {type ChampionId,MALPHITE_P,VAYNE_E} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
import {applyDamage,applyCC,computeStats,hasMalphiteShield} from '../src/combat.js';
import {dashToTarget,updateAbilityRuntime} from '../src/heroRuntime.js';
import {executeCast} from '../src/skills.js';
import {castSummoner,hasSummonerMark} from '../src/summonerSpells.js';
import {isUntargetable} from '../src/heroKits.js';
import {updatePlayerDash,startKnockback} from '../src/skillDashes.js';
import {spawnMinionWave,updateMinions,updateProjectiles} from '../src/roomWorld.js';
import {updatePlayer} from '../src/roomPlayers.js';
import {buildStatuses} from '../src/statusState.js';
import lux from '../src/config/lux.json' with {type:'json'};

const near=(actual:number,expected:number,epsilon=1e-6)=>assert.ok(Math.abs(actual-expected)<=epsilon,`${actual} != ${expected}`);
function player(room:GameRoom,championId:ChampionId,team:'blue'|'red',x=3000,y=LANE_Y){
  const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
  room.handleMessage(id,JSON.stringify({type:'join',username:championId,championId,team,summoners:['flash','snowball']}));
  const p=room.players.get(id)!;
  p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  room.minions.clear();return p;
}

test('Maokai only has untargetability during his own W, not the marked Snowball dash',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue'),enemy=player(room,'garen','red',3250);
  assert.ok(executeCast(room,p,'W',enemy.x,enemy.y,enemy.id));
  assert.equal(isUntargetable(p),true);
  for(let i=0;i<30&&p.dash;i++)updatePlayerDash(room,p,DT);
  assert.equal(isUntargetable(p),false);p.x=3000;
  assert.ok(castSummoner(room,p,'F',enemy.x,enemy.y));updateAbilityRuntime(room,1);
  assert.ok(hasSummonerMark(p,enemy.id));assert.ok(castSummoner(room,p,'F',undefined,undefined,enemy.id));
  assert.ok(p.dash);assert.equal(isUntargetable(p),false);
  assert.equal(applyDamage(room,enemy,p,10,'true','skill'),10);
});

test('Vayne E displacement supplies hard control; casts including summoners cannot spend during flight',()=>{
  const room=new GameRoom(),v=player(room,'vayne','blue'),enemy=player(room,'malphite','red',3200);
  assert.ok(executeCast(room,v,'E',enemy.x,enemy.y,enemy.id));updateProjectiles(room,1);
  assert.ok(enemy.knockback);assert.equal(enemy.ccHardType,'knockback');
  near(enemy.ccHardRemaining,VAYNE_E.knockbackDist/VAYNE_E.knockbackSpeed);
  assert.ok(buildStatuses(enemy).some(s=>s.kind==='knockback'));
  const mp=enemy.mp;assert.equal(executeCast(room,enemy,'W'),false);assert.equal(executeCast(room,enemy,'R',3400,LANE_Y),false);
  assert.equal(castSummoner(room,enemy,'D',3400,LANE_Y),false);assert.equal(enemy.mp,mp);assert.equal(enemy.cooldowns.W,0);
  // Even in the displacement grace period the physical motion itself still gates casts.
  enemy.ccHardRemaining=0;assert.equal(executeCast(room,enemy,'W'),false);assert.equal(castSummoner(room,enemy,'F',3400,LANE_Y),false);
});

test('Partially damaged Granite Shield regenerates after the full out-of-combat delay, never duplicates',()=>{
  const room=new GameRoom(),p=player(room,'malphite','blue'),enemy=player(room,'garen','red',3400);
  updatePlayer(room,p,DT);const full=Math.round(p.stats.maxHp*MALPHITE_P.shieldMaxHpRatio);
  assert.ok(hasMalphiteShield(p));applyDamage(room,enemy,p,20,'true','skill');
  const duration=MALPHITE_P.getRechargeTime(p.level),partial=p.shields.find(s=>s.source==='malphite_p')!;
  near(partial.amount,full-20);updatePlayer(room,p,duration-.1);near(partial.amount,full-20);
  updatePlayer(room,p,.2);near(partial.amount,full);assert.equal(p.shields.filter(s=>s.source==='malphite_p').length,1);
  // Losing the shield changes W's passive armor immediately, not one tick later.
  const shieldArmor=p.stats.armor;applyDamage(room,enemy,p,full,'true','skill');assert.equal(hasMalphiteShield(p),false);assert.ok(p.stats.armor<shieldArmor);
  applyDamage(room,enemy,p,100000,'true','skill');p.respawnTimer=.01;p.malphitePassiveTimer=.01;updatePlayer(room,p,DT);
  assert.equal(p.alive,true);assert.equal(p.respawnTimer,0);assert.equal(hasMalphiteShield(p),true);assert.ok(p.stats.armor>=shieldArmor);
});

test('Lux R rejects new windups and remains stationary until the fixed beam resolves',()=>{
  const room=new GameRoom(),p=player(room,'lux','blue'),enemy=player(room,'garen','red',3300);
  assert.ok(executeCast(room,p,'R',enemy.x,enemy.y));const mp=p.mp,timer=p.animTimer;
  for(const skill of ['Q','W','E'] as const){assert.equal(executeCast(room,p,skill,enemy.x,enemy.y),false);assert.equal(p.cooldowns[skill],0);}
  assert.equal(p.mp,mp);assert.equal(p.animTimer,timer);
  p.moveTarget={x:3200,y:LANE_Y};updatePlayer(room,p,lux.skills.R.params.castSeconds-.1);near(p.x,3000);
  updateAbilityRuntime(room,lux.skills.R.params.castSeconds+DT);assert.ok(enemy.hp<enemy.stats.maxHp);
});

test('Vi R abort, timeout, range limit and contact all settle clear of a live tower after passing through it',()=>{
  for(const finish of ['abort','timeout','range','contact'] as const){
    const room=new GameRoom(),tower=room.structures.get('blue_turret')!;
    const p=player(room,'vi','blue',tower.x-150,tower.y),target=player(room,'garen','red',tower.x+60,tower.y);
    assert.ok(executeCast(room,p,'R',target.x,target.y,target.id));assert.ok(p.dash);
    // Simulate the legal mid-flight position while traversing the structure.
    p.x=tower.x;p.y=tower.y;
    if(finish==='abort')target.alive=false;
    if(finish==='timeout')p.dash.elapsed=p.dash.maxDuration;
    if(finish==='range'){target.x=tower.x+250;p.dash.traveled=p.dash.maxDist;}
    if(finish==='contact')target.x=tower.x+p.radius+target.radius;
    updatePlayerDash(room,p,DT);
    assert.equal(p.dash,null,finish);assert.equal(p.unstoppable,false,finish);
    assert.ok(Math.hypot(p.x-tower.x,p.y-tower.y)>=tower.radius+p.radius-.01,finish);
  }
});

test('A melee strike reflected by Annie E cannot overwrite its attacker death animation',()=>{
  const room=new GameRoom(),p=player(room,'garen','blue'),annie=player(room,'annie','red',3050);
  assert.ok(executeCast(room,annie,'E',annie.x,annie.y,annie.id));p.hp=1;
  p.aaWindup=.001;p.aaWindupTargetId=annie.id;p.attackTargetId=annie.id;p.anim='attack';
  updatePlayer(room,p,DT);assert.equal(p.alive,false);assert.equal(p.anim,'dead');
  p.respawnTimer=.01;updatePlayer(room,p,DT);assert.equal(p.alive,true);assert.equal(p.anim,'idle');assert.equal(p.respawnTimer,0);
});

test('Pantheon cannot Flash or recast Snowball during Grand Starfall windup',()=>{
  const room=new GameRoom(),p=player(room,'pantheon','blue'),enemy=player(room,'garen','red',3250);
  assert.ok(castSummoner(room,p,'F',enemy.x,enemy.y));updateAbilityRuntime(room,1);assert.ok(hasSummonerMark(p,enemy.id));
  assert.ok(executeCast(room,p,'R',3400,LANE_Y));
  assert.equal(castSummoner(room,p,'D',3100,LANE_Y),false);assert.equal(p.summonerCooldowns.D,0);
  assert.equal(castSummoner(room,p,'F',undefined,undefined,enemy.id),false);assert.ok(hasSummonerMark(p,enemy.id));assert.equal(p.dash,null);
  p.moveTarget={x:3300,y:LANE_Y};updatePlayer(room,p,.1);near(p.x,3000);
});

test('A minion hard control timer ages alongside knockback instead of being restarted after it',()=>{
  const room=new GameRoom(),source=player(room,'vi','blue');spawnMinionWave(room);
  const m=[...room.minions.values()].find(m=>m.team==='red')!;m.x=3200;m.y=LANE_Y;
  applyCC(room,m,'knockback',.5,0,source.id);startKnockback(room,m,source.x,source.y,190,false,0,source.id,380);
  updateMinions(room,.25);near(m.ccHardRemaining,.25);assert.ok(m.knockback);
  updateMinions(room,.25);near(m.ccHardRemaining,0);assert.equal(m.knockback,null);
});

test('Targeted dash landing at its timeout resolves contact and zero-distance casts clear obsolete windups',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue'),target=player(room,'garen','red',3100);
  let arrivals=0;dashToTarget(room,p,target,10000,()=>arrivals++);assert.ok(p.dash);
  p.dash.maxDuration=DT;updatePlayerDash(room,p,DT);assert.equal(arrivals,1);assert.equal(p.dash,null);
  p.x=target.x-p.radius-target.radius;p.moveTarget={x:3500,y:LANE_Y};p.attackMoveTarget={x:3500,y:LANE_Y};p.aaWindup=.2;p.aaWindupTargetId=target.id;p.aaEmpoweredSnapshot=true;
  dashToTarget(room,p,target,10000,()=>arrivals++);assert.equal(arrivals,2);assert.equal(p.moveTarget,null);assert.equal(p.attackMoveTarget,null);assert.equal(p.aaWindup,0);assert.equal(p.aaWindupTargetId,null);assert.equal(p.aaEmpoweredSnapshot,false);
});

test('Malphite Q preserves a stronger current temporary haste instead of overwriting it',()=>{
  const room=new GameRoom(),p=player(room,'malphite','blue'),target=player(room,'garen','red',3200);
  p.hastePct=.7;p.hasteRemaining=2;
  assert.ok(executeCast(room,p,'Q',target.x,target.y,target.id));updateProjectiles(room,1);
  near(p.hastePct,.7);near(p.hasteRemaining,2);assert.ok(target.slowRemaining>0);
});
