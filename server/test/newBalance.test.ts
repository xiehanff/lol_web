import {offsetFromRay} from './projectileRayFixture.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {abilitySnapshot,updateAbilityRuntime} from '../src/heroRuntime.js';
import {updateProjectiles} from '../src/roomWorld.js';
import {COMBAT_TUNING,getSkillGeometry,levelAttackSpeedBonus,type ChampionId} from '../src/champions.js';
import {LANE_Y} from '../src/constants.js';
import lucian from '../src/config/lucian.json' with {type:'json'};
import vi from '../src/config/vi.json' with {type:'json'};
import morgana from '../src/config/morgana.json' with {type:'json'};
import ashe from '../src/config/ashe.json' with {type:'json'};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function player(room:GameRoom,championId:ChampionId,team:'blue'|'red',x=3000,y=LANE_Y){
  const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;assert.equal(p.championId,championId);
  p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);
  p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;room.minions.clear();return p;
}
function cast(room:GameRoom,p:ReturnType<typeof player>,skill:'Q'|'W'|'R',targetX:number,targetY:number){
  room.handleMessage(p.id,JSON.stringify({type:'cast',skill,targetX,targetY}));
}

test('Lucian and Vi base AS +20% at all levels; growth and existing 2.5 cap remain',()=>{
  near(lucian.basicAttack.as,.67*1.2);near(vi.basicAttack.as,.644*1.2);
  near(lucian.basicAttack.asPerLvPct,.055);near(vi.basicAttack.asPerLvPct,.022);
  assert.equal(COMBAT_TUNING.maxAttackSpeed,2.5);
  for(const hero of ['lucian','vi'] as const){
    const room=new GameRoom(),p=player(room,hero,'blue');
    const original=hero==='lucian'?.67:.644;
    for(const lv of [1,6,12,18]){
      p.level=lv;computeStats(p,room);
      near(p.stats.as,original*1.2*(1+levelAttackSpeedBonus(hero,lv)));
    }
    p.kills=10000;computeStats(p,room);assert.equal(p.stats.as,COMBAT_TUNING.maxAttackSpeed);
  }
});

test('Morgana Q +30% range and successive 20%/30% travel speed reductions affect actual projectile and snapshot',()=>{
  const Q=morgana.skills.Q.params;near(Q.range,470*1.3);near(Q.missileSpeed,900*.8*.7);
  for(const hit of [true,false]){
    const room=new GameRoom(),p=player(room,'morgana','blue'),enemy=player(room,'vayne','red',3550);
    if(!hit)enemy.x=p.x+Q.range+enemy.radius+Q.corridorRadius+2;
    const hp=enemy.hp;cast(room,p,'Q',3800,LANE_Y);
    assert.equal(room.buildSkillState(p,'Q').geometry?.range,Q.range);
    let shot=abilitySnapshot(room,'blue').projectiles.find(v=>v.visual==='morgana_q')!;const start=shot;
    near(Math.hypot(shot.vx,shot.vy),Q.missileSpeed);near(shot.radius,Q.corridorRadius);
    updateAbilityRuntime(room,.25);shot=abilitySnapshot(room,'blue').projectiles.find(v=>v.visual==='morgana_q')!;
    near(shot.x,start.x+start.vx*.25);near(shot.y,start.y+start.vy*.25);near(enemy.hp,hp);
    updateAbilityRuntime(room,1);assert.equal(enemy.hp<hp,hit);assert.equal(enemy.rootRemaining>0,hit);
  }
});

test('Morgana W reduces damage 8% per rank and retains its tick interval',()=>{
  const W=morgana.skills.W.params;
  const old=[19,27,35,43,51];W.damage.forEach((v,i)=>near(v,old[i]*.92));
  near(W.tickSeconds,.5);near(W.duration,4);near(W.maxMissingHpBonus,.7);
  for(let rank=1;rank<=5;rank++){
    const room=new GameRoom(),p=player(room,'morgana','blue'),enemy=player(room,'vayne','red',3200);
    p.ranks.W=rank;p.level=18;computeStats(p,room);p.mp=p.stats.maxMp;
    enemy.stats.mr=0;const hp=enemy.hp;
    cast(room,p,'W',enemy.x,enemy.y);
    updateAbilityRuntime(room,W.tickSeconds-.01);near(enemy.hp,hp);
    updateAbilityRuntime(room,.01);
    near(hp-enemy.hp,old[rank-1]*.92*(1+p.stats.skillAmpPct));
  }
});

test('Ashe W +20% reaches a new target beyond old endpoint; projectile geometry and first-hit limit agree',()=>{
  const W=ashe.skills.W.params;near(W.range,460*1.2);assert.equal(W.arrowCount,7);assert.equal(W.missileSpeed,850);
  assert.equal(getSkillGeometry('ashe','W')?.range,W.range);
  for(const hit of [true,false]){
    const room=new GameRoom(),p=player(room,'ashe','blue'),enemy=player(room,'vayne','red',3510);
    if(!hit)enemy.x=p.x+W.range+enemy.radius+W.corridorRadius+1;
    const hp=enemy.hp;cast(room,p,'W',3800,LANE_Y);
    assert.equal(room.buildSkillState(p,'W').geometry?.range,W.range);
    assert.equal(abilitySnapshot(room,'blue').projectiles.filter(s=>s.visual==='ashe_w').length,W.arrowCount);
    updateAbilityRuntime(room,1);assert.equal(enemy.hp<hp,hit);
    if(hit){const damage=(W.damage[0]+p.stats.ad*W.adRatio)*(100/(100+enemy.stats.armor))*(1+p.stats.skillAmpPct);near(hp-enemy.hp,damage);}
  }
});

test('Ashe Q attack speed bonus increases 20% relative at each rank and remains capped',()=>{
  const Q=ashe.skills.Q.params,old=[.2,.27,.34,.41,.48];Q.attackSpeedBonusPct.forEach((v,i)=>near(v,old[i]*1.2));
  for(let rank=1;rank<=5;rank++){
    const room=new GameRoom(),p=player(room,'ashe','blue'),enemy=player(room,'vayne','red',3070);
    p.ranks.Q=rank;enemy.hp=10000;p.stats.critChancePct=0;
    for(let i=0;i<Q.focusStacks;i++){room.firePlayerAutoAttack(p,enemy,false);updateProjectiles(room,1);}
    assert.equal(p.heroState.asheFocus,Q.focusStacks);
    const base=p.stats.as;cast(room,p,'Q',enemy.x,enemy.y);computeStats(p,room);
    near(p.stats.as,Math.min(COMBAT_TUNING.maxAttackSpeed,base*(1+old[rank-1]*1.2)));
    p.kills=10000;computeStats(p,room);assert.equal(p.stats.as,2.5);
  }
});

test('Ashe R +30% corridor matches actual collision and published projectile radius',()=>{
  const R=ashe.skills.R.params;near(R.corridorRadius,22*1.3);assert.equal(R.missileSpeed,900);assert.equal(R.range,1700);
  for(const hit of [true,false]){
    const room=new GameRoom(),p=player(room,'ashe','blue'),enemy=player(room,'vayne','red',3500);

    const hp=enemy.hp;cast(room,p,'R',3900,LANE_Y);
    const shot=abilitySnapshot(room,'blue').projectiles.find(s=>s.visual==='ashe_r')!;
    offsetFromRay(shot,enemy,enemy.radius+(hit?25:R.corridorRadius+.5));near(shot.radius,R.corridorRadius);near(room.buildSkillState(p,'R').geometry!.corridorRadius!,R.corridorRadius);
    updateAbilityRuntime(room,2);assert.equal(enemy.hp<hp,hit);assert.equal(enemy.ccHardType==='stun',hit);
  }
});
