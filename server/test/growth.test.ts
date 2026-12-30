import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage,computeStats} from '../src/combat.js';
import {GROWTH_WEIGHTS,GROWTH_CAPS,growthOf,XP_TO_NEXT,XP_REWARDS,LEVEL_UP_MANA_RESTORE_PCT,resourceTypeOf,CHAMPIONS,type ChampionId} from '../src/champions.js';
import {growthPoints,participationStats,basicAttackDamage,cooldownRate,cooldownSeconds} from '../src/growthStats.js';
import {DT,LANE_Y} from '../src/constants.js';
import {addShield} from '../src/heroRuntime.js';

function player(room:GameRoom,hero:ChampionId='vayne',team:'blue'|'red'='blue'){
 const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
 room.handleMessage(id,JSON.stringify({type:'join',username:hero,championId:hero,team}));
 const p=room.players.get(id)!;p.x=team==='blue'?3000:3050;p.y=LANE_Y;return p;
}
function near(a:number,b:number){assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);}
test('kill > final-hit turret > assist > participated turret, and role profiles remain unique',()=>{
 assert.ok(GROWTH_WEIGHTS.kill>GROWTH_WEIGHTS.turretKill&&GROWTH_WEIGHTS.turretKill>GROWTH_WEIGHTS.assist&&GROWTH_WEIGHTS.assist>GROWTH_WEIGHTS.turretAssist);
 const all=(['vayne','ashe','vi','xinzhao','malphite','blitzcrank','lux','annie'] as const).map(id=>growthOf(id).perKill);
 assert.equal(new Set(all.map(x=>JSON.stringify(x))).size,8);
 assert.ok(all.every(x=>Object.values(x).every(v=>v>0)));
 assert.ok(growthOf('vi').perKill.bonusAd>growthOf('vayne').perKill.bonusAd);
 assert.ok(growthOf('vayne').perKill.critChancePct>growthOf('vi').perKill.critChancePct);
 assert.ok(growthOf('ashe').perKill.attackSpeedPct>growthOf('malphite').perKill.attackSpeedPct);
 assert.ok(growthOf('malphite').perKill.maxHp>growthOf('vi').perKill.maxHp);
 assert.ok(growthOf('blitzcrank').perKill.mr>growthOf('lux').perKill.mr);
 assert.ok(growthOf('lux').perKill.skillAmpPct>growthOf('ashe').perKill.skillAmpPct);
 assert.ok(growthOf('annie').perKill.abilityHaste>growthOf('ashe').perKill.abilityHaste);
});
test('real kill and damage/CC/shield assists get growth once, no stale assist on the next death',()=>{
 const room=new GameRoom(),killer=player(room,'vi'),damage=player(room,'ashe'),control=player(room,'blitzcrank'),support=player(room,'lux'),spectator=player(room,'annie');
 const victim=player(room,'vayne','red');victim.shields=[];victim.hp=500;
 const old={...killer.stats};
 applyDamage(room,damage,victim,20,'true','aa');
 applyDamage(room,damage,victim,20,'true','aa');
 applyCC(room,victim,'root',1,0,control.id);
 addShield(killer,50,4,undefined,support.id);
 applyDamage(room,victim,killer,10,'true','aa');
 applyDamage(room,killer,victim,10000,'true','aa');
 assert.equal(killer.kills,1);assert.equal(killer.assists,0);
 assert.equal(damage.assists,1);assert.equal(control.assists,1);assert.equal(support.assists,1);assert.equal(spectator.assists,0);
 near(growthPoints(killer),GROWTH_WEIGHTS.kill);near(growthPoints(damage),GROWTH_WEIGHTS.assist);
 near(killer.stats.ad,old.ad+growthOf('vi').perKill.bonusAd);
 assert.equal(killer.stats.maxHp,Math.round(old.maxHp+growthOf('vi').perKill.maxHp));
 assert.ok(killer.stats.abilityHaste>old.abilityHaste);
 applyDamage(room,killer,victim,10000,'true','aa');assert.equal(killer.kills,1);
 victim.alive=true;victim.hp=100;victim.shields=[];
 applyDamage(room,killer,victim,10000,'true','aa');
 assert.equal(killer.kills,2);assert.equal(damage.assists,1);assert.equal(control.assists,1);assert.equal(support.assists,1);
});
test('only damage to an active turret counts; final hitter and each unique contributor receive separate tiers',()=>{
 const room=new GameRoom(),last=player(room,'vayne'),a=player(room,'malphite'),b=player(room,'lux'),idle=player(room,'vi');
 const tower=room.structures.get('red_turret')!,inner=room.structures.get('red_inner_turret')!;
 assert.equal(applyDamage(room,idle,inner,100,'true','aa'),0);
 assert.equal(inner.contributors.size,0);
 tower.hp=100;
 applyDamage(room,a,tower,15,'true','aa');applyDamage(room,a,tower,15,'true','aa');
 applyDamage(room,b,tower,10,'true','aa');applyDamage(room,last,tower,1000,'true','aa');
 assert.equal(last.turretKills,1);assert.equal(last.turretAssists,0);
 assert.equal(a.turretAssists,1);assert.equal(b.turretAssists,1);assert.equal(idle.turretAssists,0);
 near(growthPoints(last),GROWTH_WEIGHTS.turretKill);near(growthPoints(a),GROWTH_WEIGHTS.turretAssist);
 assert.equal(tower.contributors.size,0);
 applyDamage(room,last,tower,1000,'true','aa');assert.equal(last.turretKills,1);
 room.resetWorld();assert.equal(last.turretKills,0);assert.equal(a.turretAssists,0);near(growthPoints(last),0);
});
test('minion final blow never invents a player tower last hit; past damage counts even if away',()=>{
 const room=new GameRoom(),p=player(room,'annie'),q=player(room,'vi');
 for(let n=0;n<125;n++)room.step(DT);
 const m=[...room.minions.values()].find(x=>x.team==='blue')!;
 const turret=room.structures.get('red_turret')!;turret.hp=100;
 applyDamage(room,p,turret,10,'true','aa');p.x=170;
 applyDamage(room,m,turret,1000,'true','minion');
 assert.equal(p.turretKills,0);assert.equal(p.turretAssists,1);assert.equal(q.turretAssists,0);
});
test('level-up and permanent reward growth have class emphasis',()=>{
 const room=new GameRoom(),warrior=player(room,'xinzhao'),tank=player(room,'malphite'),mage=player(room,'lux'),adc=player(room,'ashe');
 const before=[warrior,tank,mage,adc].map(p=>({...p.stats}));
 for(const p of [warrior,tank,mage,adc])room.addPlayerXp(p,XP_TO_NEXT[p.level]);
 assert.ok(tank.stats.maxHp-before[1].maxHp>warrior.stats.maxHp-before[0].maxHp);
 assert.ok(warrior.stats.ad-before[0].ad>adc.stats.ad-before[3].ad);
 assert.ok(adc.stats.critChancePct-before[3].critChancePct>warrior.stats.critChancePct-before[0].critChancePct);
 assert.ok(mage.stats.skillAmpPct-before[2].skillAmpPct>adc.stats.skillAmpPct-before[3].skillAmpPct);
 assert.ok(mage.stats.abilityHaste-before[2].abilityHaste>adc.stats.abilityHaste-before[3].abilityHaste);
});
test('crit is resolved once at attack launch; towers cannot crit or consume crit progress',()=>{
 const room=new GameRoom(),p=player(room,'vayne'),enemy=player(room,'lux','red'),tower=room.structures.get('red_turret')!;
 p.stats.critChancePct=.5;p.critProgress=0;
 assert.deepEqual(basicAttackDamage(p,enemy,100),{damage:100,critical:false});
 const before=p.critProgress;
 assert.deepEqual(basicAttackDamage(p,tower,100),{damage:100,critical:false});near(p.critProgress,before);
 assert.deepEqual(basicAttackDamage(p,enemy,100),{damage:100*GROWTH_CAPS.critDamageMultiplier,critical:true});
 p.critProgress=.99;room.firePlayerAutoAttack(p,enemy,false);
 assert.ok(room.projectiles.at(-1)?.critical);
 near(room.projectiles.at(-1)!.damage,p.stats.ad*GROWTH_CAPS.critDamageMultiplier);
});
test('amp works on skill damage but not true damage or AA; haste accelerates active spells and Vi recharge only',()=>{
 const room=new GameRoom(),p=player(room,'lux'),v=player(room,'vayne','red'),vi=player(room,'vi');
 p.kills=10;computeStats(p,room);v.shields=[];v.hp=v.stats.maxHp;
 near(applyDamage(room,p,v,100,'magic','skill'),100*(1+p.stats.skillAmpPct)*100/(100+v.stats.mr));
 near(applyDamage(room,p,v,100,'true','skill'),100);
 near(applyDamage(room,p,v,100,'physical','aa'),100*100/(100+v.stats.armor));
 vi.kills=20;computeStats(vi,room);vi.viECharges=1;vi.viERechargeTimer=10;
 p.cooldowns.Q=10;p.aaCooldown=1;
 const rate=cooldownRate(p),viRate=cooldownRate(vi);
 room.step(DT);
 near(p.cooldowns.Q,10-DT*rate);near(vi.viERechargeTimer,10-DT*viRate);near(p.aaCooldown,1-DT);
 near(room.buildSkillState(p,'Q').cd,Number(cooldownSeconds(p,p.cooldowns.Q).toFixed(2)));
 assert.ok(participationStats(p).skillAmpPct>growthOf('lux').perLevel.skillAmpPct*(p.level-1));
});

test('last-hit minion experience adds configured bonus without removing nearby shared XP',()=>{
 const room=new GameRoom(),p=player(room,'vayne'),q=player(room,'lux'),remote=player(room,'vi');
 for(let n=0;n<125;n++)room.step(DT);
 remote.x=5000;const m=[...room.minions.values()].find(x=>x.team==='red'&&x.minionType==='melee')!;
 m.x=p.x=q.x=3000;m.y=p.y=q.y=LANE_Y;
 p.xp=q.xp=remote.xp=0;
 applyDamage(room,p,m,10000,'true','aa');
 const share=XP_REWARDS.minion.melee/Math.max(1,2*XP_REWARDS.shareFactor);
 near(p.xp,share+XP_REWARDS.lastHitBonus.melee);
 near(q.xp,share);near(remote.xp,0);
});
test('kill and tower contribution bonuses are awarded once outside nearby range, even while dead',()=>{
 const room=new GameRoom(),p=player(room,'vi'),q=player(room,'lux'),idle=player(room,'ashe'),victim=player(room,'vayne','red');
 applyDamage(room,q,victim,5,'true','aa');q.x=200;q.alive=false;q.hp=0;idle.x=200;
 p.xp=q.xp=idle.xp=0;
 applyDamage(room,p,victim,10000,'true','aa');
 near(q.xp,XP_REWARDS.eventBonus.assist);near(idle.xp,0);
 near(p.xp,XP_REWARDS.eventBonus.kill+XP_REWARDS.championBase+victim.level*XP_REWARDS.championPerLevel);
 const tower=room.structures.get('red_turret')!;tower.hp=100;
 applyDamage(room,q,tower,10,'true','aa');
 p.xp=q.xp=idle.xp=0;q.xp=XP_TO_NEXT[q.level]-1;
 const prev=q.level;applyDamage(room,p,tower,1000,'true','aa');
 assert.equal(q.level,prev+1);near(q.xp,XP_REWARDS.eventBonus.turretAssist-1);assert.equal(q.hp,0);
 near(p.xp,XP_REWARDS.eventBonus.turretKill);near(idle.xp,0);
 applyDamage(room,p,tower,1000,'true','aa');near(p.xp,XP_REWARDS.eventBonus.turretKill);
});

test('each real level restores 15% of the new max mana in addition to max mana growth, mana only',()=>{
 const room=new GameRoom();
 for(const hero of Object.keys(CHAMPIONS) as ChampionId[]){
  const p=player(room,hero);p.mp=0;
  const old=p.stats.maxMp,level=p.level;
  room.addPlayerXp(p,XP_TO_NEXT[level]);assert.equal(p.level,level+1);
  near(p.mp,p.stats.maxMp-old+(resourceTypeOf(hero)==='mana'?p.stats.maxMp*LEVEL_UP_MANA_RESTORE_PCT:0));
 }
 const p=player(room,'lux');p.mp=p.stats.maxMp;room.addPlayerXp(p,XP_TO_NEXT[p.level]);near(p.mp,p.stats.maxMp);
 p.mp=0;p.alive=false;p.hp=0;room.addPlayerXp(p,XP_TO_NEXT[p.level]);near(p.mp,0);
});
test('multiple levels each restore mana, with no extra reward at level cap',()=>{
 const room=new GameRoom(),p=player(room,'lux');
 p.level=16;computeStats(p,room);p.mp=0;const old=p.stats.maxMp;
 room.addPlayerXp(p,XP_TO_NEXT[16]);const lv17=p.stats.maxMp;
 room.addPlayerXp(p,XP_TO_NEXT[17]);
 near(p.mp,p.stats.maxMp-old+(lv17+p.stats.maxMp)*LEVEL_UP_MANA_RESTORE_PCT);
 const after=p.mp;room.addPlayerXp(p,10000);near(p.mp,after);
});
