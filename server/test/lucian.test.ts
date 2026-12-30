import {RECENT_ATTACK_WINDOW_SECONDS} from '../src/champions.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage,computeStats} from '../src/combat.js';
import {executeCast,updatePlayerDash} from '../src/skills.js';
import {abilitySnapshot,applyCharm,updateAbilityRuntime} from '../src/heroRuntime.js';
import {updateProjectiles} from '../src/roomWorld.js';
import {getSkillGeometry,GROWTH_WEIGHTS,growthOf,type ChampionId} from '../src/champions.js';
import {growthPoints} from '../src/growthStats.js';
import {BRIDGE_LEFT,DT,LANE_Y} from '../src/constants.js';
import config from '../src/config/lucian.json' with {type:'json'};
import {lucianKit} from '../src/lucianSkills.js';
const P=config.skills.P.params,Q=config.skills.Q.params,W=config.skills.W.params;
const E=config.skills.E.params,R=config.skills.R.params;
function player(room:GameRoom,hero:ChampionId,team:'blue'|'red',x:number,y=LANE_Y){
  const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:hero,championId:hero,team}));
  const p=room.players.get(id)!;
  assert.equal(p.championId,hero);
  p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};
  computeStats(p,room);p.hp=1000;p.mp=1000;p.shields=[];
  return p;
}
function near(a:number,b:number){assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);}
function drainDash(room:GameRoom,p:ReturnType<typeof player>){
  for(let i=0;i<90&&p.dash;i++)updatePlayerDash(room,p,DT);
  assert.equal(p.dash,null);
}
function preparePassive(room:GameRoom,p:ReturnType<typeof player>){
  p.aaCooldown=1;p.aaWindup=.1;
  assert.ok(executeCast(room,p,'E',p.x+70,p.y));
  assert.equal(p.aaCooldown,0);assert.equal(p.aaWindup,0);
  drainDash(room,p);
}

test('Lucian P consumes a single attack event, two independent hits, one crit roll and two E refunds',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  const enemy=player(room,'vayne','red',3250);
  preparePassive(room,p);p.stats.critChancePct=.4;p.critProgress=.1;
  enemy.stats.armor=0;
  const previousCD=p.cooldowns.E,ad=p.stats.ad,ratio=P.secondDamageRatio+(p.level-1)*P.secondDamagePerLevel;
  room.firePlayerAutoAttack(p,enemy,false);
  assert.equal(p.heroState.lucianPassiveRemaining,0);
  assert.equal(room.projectiles.length,1);
  assert.equal(room.projectiles[0].critical,false);
  near(p.critProgress,.5);
  updateProjectiles(room,1);
  near(enemy.hp,1000-ad*(1+ratio));
  near(p.critProgress,.5);
  near(p.cooldowns.E,previousCD-2*E.passiveChampionHitRefund);
  assert.equal(room.projectiles.length,0);
});
test('Lucian second shot can secure the kill once; lethal primary never shoots a corpse',()=>{
  for(const primaryKills of [false,true]){
    const room=new GameRoom(),p=player(room,'lucian','blue',3000);
    const enemy=player(room,'vayne','red',3250);
    preparePassive(room,p);p.stats.critChancePct=0;enemy.stats.armor=0;
    enemy.hp=p.stats.ad*(primaryKills?.9:1.1);
    const previousCD=p.cooldowns.E;
    room.firePlayerAutoAttack(p,enemy,false);
    updateProjectiles(room,1);
    assert.equal(enemy.alive,false);
    assert.equal(p.kills,1);near(growthPoints(p),GROWTH_WEIGHTS.kill);
    near(p.cooldowns.E,previousCD-E.passiveChampionHitRefund*(primaryKills?1:2));
    assert.equal(room.projectiles.length,0);
    updateProjectiles(room,1);assert.equal(p.kills,1);
  }
});
test('Lucian Q locks only within short range, winds up, strikes extended line once',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  const nearEnemy=player(room,'vayne','red',3200);
  const behind=player(room,'vi','red',3390);
  const off=player(room,'vayne','red',3340,LANE_Y+100);
  assert.equal(executeCast(room,p,'Q',behind.x,behind.y,behind.id),false);
  assert.equal(p.cooldowns.Q,0);assert.equal(p.pendingCast?.targetId,behind.id);
  assert.ok(executeCast(room,p,'Q',nearEnemy.x,nearEnemy.y,nearEnemy.id));
  assert.equal(nearEnemy.hp,1000);assert.equal(behind.hp,1000);
  lucianKit.tick!(room,p,Q.castSeconds);
  near(p.heroState.lucianQArtUntil,room.time+.22);near(p.heroState.lucianQArtFacing,0);
  const raw=Q.damage[0]+p.stats.bonusAd*Q.bonusAdRatio;
  near(nearEnemy.hp,1000-raw*(1+p.stats.skillAmpPct)*100/(100+nearEnemy.stats.armor));
  near(behind.hp,1000-raw*(1+p.stats.skillAmpPct)*100/(100+behind.stats.armor));
  assert.equal(off.hp,1000);
  const previous=nearEnemy.hp;
  lucianKit.tick!(room,p,Q.castSeconds);near(nearEnemy.hp,previous);
  assert.equal(getSkillGeometry('lucian','Q')?.range,Q.range);
});
test('Lucian W collides with first unit, explodes once, marks nearby; own later hit grants speed',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  const first=player(room,'vayne','red',3200);
  const splash=player(room,'vi','red',3200,LANE_Y+70);
  const behind=player(room,'vayne','red',3420);
  assert.ok(executeCast(room,p,'W',3480,LANE_Y));
  updateAbilityRuntime(room,1);
  assert.ok(first.hp<1000);assert.ok(splash.hp<1000);assert.equal(behind.hp,1000);
  assert.ok(p.heroMarks.has(first.id));assert.ok(p.heroMarks.has(splash.id));
  assert.equal(p.heroState.lucianWRemaining??0,0);
  const originalSpeed=p.stats.ms;
  p.stats.critChancePct=0;
  room.firePlayerAutoAttack(p,first,false);updateProjectiles(room,1);
  assert.equal(p.heroState.lucianWRemaining,W.speedDuration);
  computeStats(p,room);
  near(p.stats.ms,originalSpeed*(1+W.speedBonusPct[0]));
});
test('Lucian E caps movement by range, clips map edge, rejects completely blocked attempts',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  assert.ok(executeCast(room,p,'E',5000,LANE_Y));
  drainDash(room,p);near(p.x,3000+E.range);
  p.cooldowns.E=0;p.x=BRIDGE_LEFT+p.radius+22;p.mp=1000;
  assert.ok(executeCast(room,p,'E',BRIDGE_LEFT-500,LANE_Y));
  drainDash(room,p);near(p.x,BRIDGE_LEFT+p.radius);
  p.cooldowns.E=0;p.aaCooldown=1;p.heroState.lucianPassiveRemaining=0;
  const mana=p.mp;
  assert.equal(executeCast(room,p,'E',BRIDGE_LEFT-500,LANE_Y),false);
  assert.equal(p.mp,mana);assert.equal(p.cooldowns.E,0);assert.equal(p.aaCooldown,1);
  assert.equal(p.heroState.lucianPassiveRemaining,0);
});
test('Lucian R preserves fixed direction while moving, finite shots, each intercepts one target',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  const blocker=player(room,'vayne','red',3190,LANE_Y);
  const behind=player(room,'vi','red',3300);
  blocker.hp=100000;behind.hp=100000;
  assert.ok(executeCast(room,p,'R',3650,LANE_Y));
  assert.equal(lucianKit.canAttack!(p),false);
  room.firePlayerAutoAttack(p,blocker,false);
  assert.equal(room.projectiles.length,0);
  // Move and change facing after cast; direction of later bullets is still fixed.
  p.x+=25;p.facing=Math.PI;
  for(let t=0;t<R.duration;t+=DT)lucianKit.tick!(room,p,DT);
  const shots=abilitySnapshot(room,'blue').projectiles;
  assert.equal(shots.length,R.bulletCount[0]);assert.equal(p.heroState.lucianREmitted,R.bulletCount[0]);
  assert.ok(shots.every(s=>s.visual==='lucian_r'&&s.radius===R.corridorRadius&&s.vx>0&&Math.abs(s.vx-shots[0].vx)<1e-6&&Math.abs(s.vy-shots[0].vy)<1e-6));
  assert.equal(getSkillGeometry('lucian','R')?.corridorRadius,R.corridorRadius);
  lucianKit.tick!(room,p,1);
  assert.equal(abilitySnapshot(room,'blue').projectiles.length,R.bulletCount[0]);
  updateAbilityRuntime(room,1);
  assert.ok(blocker.hp<100000);assert.equal(behind.hp,100000);
  assert.equal(lucianKit.canAttack!(p),true);
});
test('Lucian R allows actual movement; recast or hard control cancels without extra volleys',()=>{
  for(const cancel of ['recast','stun'] as const){
    const room=new GameRoom(),p=player(room,'lucian','blue',3000);
    assert.ok(executeCast(room,p,'R',3650,LANE_Y));
    room.handleMessage(p.id,JSON.stringify({type:'move',x:3000,y:LANE_Y+100}));
    for(let i=0;i<4;i++)room.step(DT);
    assert.ok(p.y>LANE_Y);
    const mana=p.mp,previous=p.heroState.lucianREmitted;
    if(cancel==='recast'){
      assert.ok(executeCast(room,p,'R',3650,LANE_Y));assert.equal(p.mp,mana);
    }else applyCC(room,p,'stun',1,0);
    lucianKit.tick!(room,p,.5);
    assert.equal(p.heroState.lucianRRemaining,0);assert.equal(p.heroState.lucianREmitted,previous);
    assert.equal(lucianKit.canAttack!(p),true);
  }
});
test('Lucian levels and growth are role-specific; additional kills never multiply existing stats on recompute',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  const before={...p.stats};
  p.level+=1;computeStats(p,room);
  near(p.stats.baseAd-before.baseAd,config.basicAttack.adPerLv);
  near(p.stats.critChancePct-before.critChancePct,config.growth.perLevel.critChancePct);
  const levelStats={...p.stats};
  p.kills=1;computeStats(p,room);
  near(p.stats.ad-levelStats.ad,config.growth.perKill.bonusAd*GROWTH_WEIGHTS.kill);
  near(p.stats.abilityHaste-levelStats.abilityHaste,config.growth.perKill.abilityHaste*GROWTH_WEIGHTS.kill);
  const grown={...p.stats};computeStats(p,room);assert.deepEqual(p.stats,grown);
  assert.deepEqual(growthOf('lucian'),config.growth);
  assert.ok(p.stats.range<room.structures.get('red_turret')!.range);
});


test('Lucian R permits E reposition and snapshot aim remains fixed; Q/W are blocked during channel',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  const target=player(room,'vayne','red',3200);
  assert.ok(executeCast(room,p,'R',3650,LANE_Y));
  const angle=lucianKit.skillState!(p,'R').aimAngle;
  assert.equal(angle,0);
  assert.equal(executeCast(room,p,'Q',target.x,target.y,target.id),false);
  assert.equal(executeCast(room,p,'W',target.x,target.y),false);
  assert.equal(p.cooldowns.Q,0);assert.equal(p.cooldowns.W,0);
  assert.ok(executeCast(room,p,'E',p.x,p.y+100));
  drainDash(room,p);
  near(p.y,LANE_Y+100);
  assert.equal(lucianKit.skillState!(p,'R').aimAngle,angle);
  lucianKit.tick!(room,p,.5);
  const shots=abilitySnapshot(room,'blue').projectiles;
  assert.ok(shots.length>1&&shots.every(s=>s.vx>0&&Math.abs(s.vx-shots[0].vx)<1e-6&&Math.abs(s.vy-shots[0].vy)<1e-6));
});
test('Lucian R charm and death cancel remaining volleys, and death clears armed state',()=>{
  for(const kind of ['charm','death'] as const){
    const room=new GameRoom(),p=player(room,'lucian','blue',3000);
    const enemy=player(room,'ahri','red',3200);
    assert.ok(executeCast(room,p,'R',3650,LANE_Y));
    const before=p.heroState.lucianREmitted;
    if(kind==='charm')assert.ok(applyCharm(room,enemy,p,.5,1));
    else applyDamage(room,enemy,p,10000,'true','skill');
    lucianKit.tick!(room,p,.5);
    assert.equal(p.heroState.lucianRRemaining??0,0);
    assert.equal(p.heroState.lucianREmitted??0,kind==='death'?0:before);
    assert.equal(lucianKit.skillState!(p,'R').active,false);
    if(kind==='death')assert.equal(lucianKit.passive!(p).active,false);
  }
});
test('Lucian passive expires, W explodes at endpoint once without a line collision',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  const enemy=player(room,'vayne','red',3000+W.range-20,LANE_Y+70);
  assert.ok(executeCast(room,p,'W',3000+W.range,LANE_Y));
  updateAbilityRuntime(room,1);
  assert.ok(enemy.hp<1000);
  const after=enemy.hp;updateAbilityRuntime(room,1);near(enemy.hp,after);
  assert.ok(p.heroMarks.has(enemy.id));assert.equal(p.heroState.lucianWRemaining??0,0);
  lucianKit.tick!(room,p,P.duration+.1);
  assert.equal(lucianKit.passive!(p).active,false);
  enemy.stats.armor=0;p.stats.critChancePct=0;
  room.firePlayerAutoAttack(p,enemy,false);updateProjectiles(room,1);
  near(enemy.hp,after-p.stats.ad);
});
test('Lucian high-rank Q and R consume configured mana, damage and volley count',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  const enemy=player(room,'vayne','red',3190);
  p.level=18;p.ranks.Q=5;p.ranks.R=3;computeStats(p,room);p.mp=1000;
  enemy.stats.armor=0;enemy.hp=10000;
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y,enemy.id));
  assert.equal(p.mp,1000-Q.mana[4]);assert.equal(p.cooldowns.Q,Q.cd[4]);
  lucianKit.tick!(room,p,Q.castSeconds);
  near(enemy.hp,10000-(Q.damage[4]+p.stats.bonusAd*Q.bonusAdRatio)*(1+p.stats.skillAmpPct));
  p.animTimer=0;
  assert.ok(executeCast(room,p,'R',3650,LANE_Y));
  assert.equal(p.mp,1000-Q.mana[4]-R.mana);assert.equal(p.cooldowns.R,R.cd[2]);
  lucianKit.tick!(room,p,R.duration);
  assert.equal(abilitySnapshot(room,'blue').projectiles.length,R.bulletCount[2]);
});

// The E follow-up is driven by real attack release, not click or windup.
test('Lucian E resumes the last fired AA in range and releases the empowered follow-up',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  const enemy=player(room,'vayne','red',3250);
  enemy.hp=100000;
  room.firePlayerAutoAttack(p,enemy,false);
  assert.ok(executeCast(room,p,'E',3070,LANE_Y));
  assert.equal(p.dash?.resumeAttackTargetId,enemy.id);
  drainDash(room,p);
  assert.equal(p.attackTargetId,enemy.id);
  assert.equal(p.moveTarget,null);
  for(let i=0;i<18;i++)room.step(DT);
  assert.equal(lucianKit.passive!(p).active,false);
  assert.ok(enemy.hp<100000);
  assert.ok(p.cooldowns.E<E.cd[0]-E.passiveChampionHitRefund);
});

test('Lucian E ignores merely selected or winding up AA, expired AA and blind misses',()=>{
  for(const reason of ['selected','windup','expired','blind'] as const){
    const room=new GameRoom(),p=player(room,'lucian','blue',3000);
    const enemy=player(room,'vayne','red',3250);
    if(reason==='selected'||reason==='windup'){
      room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
      if(reason==='windup'){
        room.step(DT);
        assert.ok(p.aaWindup>0);assert.equal(room.projectiles.length,0);
      }
    }else if(reason==='expired'){
      room.firePlayerAutoAttack(p,enemy,false);room.time+=RECENT_ATTACK_WINDOW_SECONDS+.001;
    }else{
      p.blindRemaining=1;room.firePlayerAutoAttack(p,enemy,false);assert.equal(room.projectiles.length,0);
    }
    assert.ok(executeCast(room,p,'E',3070,LANE_Y));
    assert.equal(p.dash?.resumeAttackTargetId,undefined);
    drainDash(room,p);assert.equal(p.attackTargetId,null);
  }
});

test('Lucian E does not auto-resume after target dies, leaves AA range, disappears, or is no longer enemy',()=>{
  for(const reason of ['dead','far','hidden','friendly'] as const){
    const room=new GameRoom(),p=player(room,'lucian','blue',3000);
    const enemy=player(room,'vayne','red',3250);
    room.firePlayerAutoAttack(p,enemy,false);
    assert.ok(executeCast(room,p,'E',3070,LANE_Y));
    if(reason==='dead')enemy.alive=false;
    else if(reason==='far')enemy.x=4000;
    else if(reason==='hidden')room.isEnemyVisibleToTeam=()=>false;
    else enemy.team=p.team;
    drainDash(room,p);
    assert.equal(p.attackTargetId,null);assert.equal(p.moveTarget,null);
  }
});

test('Lucian E does not overwrite a new movement, stop, attack or attack-move command received during dash',()=>{
  for(const type of ['move','stop','attack','attack_move'] as const){
    const room=new GameRoom(),p=player(room,'lucian','blue',3000);
    const enemy=player(room,'vayne','red',3250);
    const next=player(room,'vi','red',3100,LANE_Y+100);
    room.firePlayerAutoAttack(p,enemy,false);
    assert.ok(executeCast(room,p,'E',3070,LANE_Y));
    const msg=type==='attack'?{type,targetId:next.id}:type==='stop'?{type}:{type,x:2900,y:LANE_Y};
    room.handleMessage(p.id,JSON.stringify(msg));
    assert.equal(p.dash?.resumeAttackTargetId,undefined);
    drainDash(room,p);
    assert.equal(p.attackTargetId,type==='attack'?next.id:null);
    if(type==='move'||type==='attack_move')assert.equal(p.moveTarget?.x,2900);
  }
});

test('Lucian E does not queue AA during R, and interrupted E cannot restore stale targets',()=>{
  for(const reason of ['R','stun','death'] as const){
    const room=new GameRoom(),p=player(room,'lucian','blue',3000);
    const enemy=player(room,'vayne','red',3250);
    room.firePlayerAutoAttack(p,enemy,false);
    if(reason==='R')assert.ok(executeCast(room,p,'R',3650,LANE_Y));
    assert.ok(executeCast(room,p,'E',3070,LANE_Y));
    if(reason==='R')assert.equal(p.dash?.resumeAttackTargetId,undefined);
    else if(reason==='stun')applyCC(room,p,'stun',1,0);
    else applyDamage(room,enemy,p,10000,'true','skill');
    drainDash(room,p);
    assert.equal(p.attackTargetId,null);
  }
});

test('Lucian E recent-target follow-up chases visible enemy and stops after losing vision',()=>{
  const room=new GameRoom(),p=player(room,'lucian','blue',3000);
  const enemy=player(room,'vayne','red',3250);
  room.firePlayerAutoAttack(p,enemy,false);
  assert.ok(executeCast(room,p,'E',3070,LANE_Y));
  drainDash(room,p);
  assert.equal(p.attackTargetId,enemy.id);
  enemy.x=4000;
  const x=p.x;
  room.step(DT);
  assert.equal(p.attackTargetId,enemy.id);assert.ok(p.x>x);
  room.isEnemyVisibleToTeam=()=>false;room.step(DT);
  assert.equal(p.attackTargetId,null);assert.equal(p.moveTarget,null);
});

test('Lucian E uses most recent primary, never passive second shot, and clears history on reset',()=>{
  for(const reason of ['last','second','reset'] as const){
    const room=new GameRoom(),p=player(room,'lucian','blue',3000);
    const first=player(room,'vayne','red',3250),last=player(room,'vi','red',3200,LANE_Y+100);
    if(reason==='last'){
      room.firePlayerAutoAttack(p,first,false);room.firePlayerAutoAttack(p,last,false);
    }else if(reason==='second'){
      preparePassive(room,p);room.firePlayerAutoAttack(p,first,false);
      room.time+=RECENT_ATTACK_WINDOW_SECONDS+.001;updateProjectiles(room,1);
      p.cooldowns.E=0;
    }else{
      room.firePlayerAutoAttack(p,first,false);lucianKit.reset!(p);
    }
    assert.ok(executeCast(room,p,'E',p.x+40,p.y));
    drainDash(room,p);
    assert.equal(p.attackTargetId,reason==='last'?last.id:null);
  }
});
