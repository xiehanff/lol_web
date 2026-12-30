import {offsetFromRay,radialContact} from './projectileRayFixture.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import { GameRoom } from '../src/gameRoom.js';
import { applyCC, applyDamage, computeStats } from '../src/combat.js';
import { executeCast } from '../src/skillCasts.js';
import { firePlayerAutoAttack } from '../src/roomPlayers.js';
import { abilitySnapshot, updateAbilityRuntime } from '../src/heroRuntime.js';
import { spawnMinionWave, updateProjectiles } from '../src/roomWorld.js';
import { DT, LANE_Y } from '../src/constants.js';
import config from '../src/config/jinx.json' with { type:'json' };
import { jinxKit as kit } from '../src/jinxSkills.js';
const {P,Q,W,E,R}=config.skills;
function player(room:GameRoom,team:'blue'|'red'='blue'){
  const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId:team==='blue'?'jinx':'vayne',team}));
  const p=room.players.get(id)!;
  assert.equal(p.championId,team==='blue'?'jinx':'vayne');
  p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.x=3000;p.y=LANE_Y;p.mp=1000;computeStats(p,room);
  return p;
}
const near=(a:number,b:number,tol=.001)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
function advance(room:GameRoom,seconds:number,p?:ReturnType<typeof player>){
  for(let i=0;i<Math.ceil(seconds/DT);i++){room.time+=DT;if(p)kit.tick!(room,p,DT);updateProjectiles(room,DT);updateAbilityRuntime(room,DT);}
}
test('Jinx minigun stacks and rocket mode modify actual AA, range, splash and mana',()=>{
  const room=new GameRoom(),p=player(room),a=player(room,'red'),b=player(room,'red'),off=player(room,'red');
  a.x+=110;b.x=a.x;b.y+=45;off.x=a.x;off.y+=Q.params.rocketSplashRadius+off.radius+5;
  a.hp=5000;b.hp=5000;off.hp=5000;
  const baseAs=p.stats.as,baseRange=p.stats.range;
  for(let i=0;i<Q.params.minigunMaxStacks;i++){firePlayerAutoAttack(room,p,a);advance(room,.2);}
  computeStats(p,room);near(p.stats.as,baseAs*(1+Q.params.minigunAttackSpeedPct[0]));
  assert.ok(executeCast(room,p,'Q'));near(p.stats.range,baseRange+Q.params.bonusRange[0]);
  near(p.stats.as,baseAs*Q.params.rocketAttackSpeedMultiplier);
  const mana=p.mp,hpA=a.hp,hpB=b.hp,hpOff=off.hp;
  firePlayerAutoAttack(room,p,a);
  assert.equal(room.projectiles.at(-1)?.visual,'jinx_rocket_aa');
  near(p.mp,mana-Q.params.rocketMana);
  advance(room,1);
  const damage=p.stats.ad*Q.params.rocketDamageRatio;
  near(a.hp,hpA-damage*100/(100+a.stats.armor));near(b.hp,hpB-damage*100/(100+b.stats.armor));near(off.hp,hpOff);
  p.mp=Q.params.rocketMana-1;kit.tick!(room,p,DT);computeStats(p,room);
  near(p.stats.range,baseRange);
  assert.equal(kit.skillState!(p,'Q').active,false);
});
test('Jinx W charges then hits first enemy only; applies slow',()=>{
  const room=new GameRoom(),p=player(room),a=player(room,'red'),b=player(room,'red');
  a.x+=180;b.x+=330;const hpA=a.hp,hpB=b.hp;
  assert.ok(executeCast(room,p,'W',p.x+W.params.range,p.y));
  advance(room,W.params.castSeconds/2,p);
  assert.equal(abilitySnapshot(room,p.team).projectiles.length,0);
  advance(room,W.params.castSeconds+W.params.range/W.params.missileSpeed,p);
  assert.ok(a.hp<hpA);near(b.hp,hpB);near(a.slowPct,W.params.slowPct[0]);
});
test('Jinx W authoritative windup locks aim and movement, then fires only after guide expires',()=>{
  const room=new GameRoom(),p=player(room),target=player(room,'red');
  room.minions.clear();room.structures.clear();
  target.x+=240;const x=p.x,y=p.y,hp=target.hp;
  room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'W',targetX:p.x+W.params.range,targetY:p.y}));
  const guide=room.buildSkillState(p,'W');
  assert.equal(guide.active,true);near(guide.activeTimer!,W.params.castSeconds);near(guide.aimAngle!,0);
  assert.equal(guide.geometry?.range,624);
  assert.equal(guide.geometry?.corridorRadius,W.params.corridorRadius);
  room.handleMessage(p.id,JSON.stringify({type:'move',x:p.x,y:p.y+180}));
  assert.equal(kit.canMove!(p),false);assert.equal(kit.canAttack!(p),false);
  const before=target.hp;
  for(let i=0;i<Math.floor(W.params.castSeconds/DT)-1;i++)room.step(DT);
  near(p.x,x);near(p.y,y);near(room.buildSkillState(p,'W').aimAngle!,0);
  assert.equal(abilitySnapshot(room,p.team).projectiles.filter(pr=>pr.visual==='jinx_w').length,0);
  assert.ok(target.hp>=before);
  room.step(DT);
  assert.equal(room.buildSkillState(p,'W').active,undefined);
  const projectile=abilitySnapshot(room,p.team).projectiles.find(pr=>pr.visual==='jinx_w');
  assert.ok(projectile);
  near(Math.hypot(projectile.vx,projectile.vy),W.params.missileSpeed);
  for(let i=0;i<Math.ceil(W.params.range/W.params.missileSpeed/DT);i++)room.step(DT);
  assert.ok(target.hp<hp);
});
test('Jinx W victim can dodge the telegraphed direction with real movement before impact',()=>{
  const room=new GameRoom(),p=player(room),target=player(room,'red');
  room.minions.clear();room.structures.clear();
  target.x+=350;const hp=target.hp;
  room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'W',targetX:target.x,targetY:target.y}));
  room.handleMessage(target.id,JSON.stringify({type:'move',x:target.x,y:target.y+180}));
  for(let i=0;i<Math.ceil((W.params.castSeconds+W.params.range/W.params.missileSpeed)/DT)+2;i++)room.step(DT);
  assert.ok(target.y>p.y+target.radius+W.params.corridorRadius);
  assert.ok(target.hp>=hp,'dodged target must not take W damage');
  assert.equal(target.slowRemaining,0);
});
test('Jinx W line reaches 624 units, never hits beyond endpoint collision radius',()=>{
  const check=(beyond:boolean)=>{
    const room=new GameRoom(),p=player(room),target=player(room,'red');
    const extension=target.radius+W.params.corridorRadius;
    target.x=p.x+W.params.range+extension+(beyond?1:-1);
    const hp=target.hp;
    assert.ok(executeCast(room,p,'W',target.x,target.y));
    advance(room,W.params.castSeconds+W.params.range/W.params.missileSpeed+.1,p);
    if(beyond){near(target.hp,hp);near(target.slowRemaining,0);}
    else assert.ok(target.hp<hp);
  };
  check(false);check(true);
});
test('Jinx W hard CC, silence and death cancel windup without launching or refunding',()=>{
  for(const interruption of ['stun','silence','death'] as const){
    const room=new GameRoom(),p=player(room),target=player(room,'red');
    target.x+=200;
    assert.ok(executeCast(room,p,'W',target.x,target.y));
    const mana=p.mp,cd=p.cooldowns.W;
    advance(room,W.params.castSeconds/2,p);
    if(interruption==='death')applyDamage(room,target,p,100000,'true','skill');
    else assert.ok(applyCC(room,p,interruption,1,0,target.id));
    kit.tick!(room,p,DT);
    assert.equal(room.buildSkillState(p,'W').active,undefined);
    advance(room,W.params.range/W.params.missileSpeed+W.params.castSeconds,p);
    assert.equal(abilitySnapshot(room,p.team).projectiles.filter(pr=>pr.visual==='jinx_w').length,0);
    near(p.mp,mana);near(p.cooldowns.W,cd);
    assert.equal(kit.canMove!(p),true);
  }
});
test('Jinx E independent arm/trigger traps root heroes not minions and deduplicate per target',()=>{
  const room=new GameRoom(),p=player(room),a=player(room,'red'),b=player(room,'red');
  a.x+=180;b.x=a.x;b.y+=E.params.spacing;
  const hpA=a.hp,hpB=b.hp;
  spawnMinionWave(room);
  const minion=[...room.minions.values()].find(m=>m.team==='red')!;
  minion.x=a.x;minion.y=a.y-E.params.spacing;
  const hpM=minion.hp;
  assert.ok(executeCast(room,p,'E',a.x,a.y));
  assert.equal(abilitySnapshot(room,p.team).zones.length,3);
  assert.ok(abilitySnapshot(room,p.team).zones.every(z=>z.armed===false));
  advance(room,E.params.armSeconds/2);
  assert.ok(abilitySnapshot(room,p.team).zones.every(z=>z.armed===false));
  near(a.hp,hpA);near(b.hp,hpB);
  advance(room,E.params.armSeconds);
  assert.ok(a.hp<hpA&&b.hp<hpB);near(minion.hp,hpM);
  near(a.rootRemaining,E.params.rootDuration);near(b.rootRemaining,E.params.rootDuration);
  assert.equal(abilitySnapshot(room,p.team).zones.length,1);
  assert.equal(abilitySnapshot(room,p.team).zones[0].armed,true);
  a.y=minion.y;const hpAfter=a.hp;
  advance(room,.5);near(a.hp,hpAfter);
  assert.equal(abilitySnapshot(room,p.team).zones.length,1);
  advance(room,E.params.duration+.1);
  assert.equal(abilitySnapshot(room,p.team).zones.length,0);
});
test('Jinx R ignores minions, scales damage with distance and missing HP, splashes other units',()=>{
  const room=new GameRoom(),p=player(room),a=player(room,'red'),b=player(room,'red'),off=player(room,'red');
  a.x+=600;a.hp=a.stats.maxHp/2;b.x=a.x;b.y+=75;off.x=a.x+300;
  spawnMinionWave(room);const m=[...room.minions.values()].find(m=>m.team==='red')!;m.x=p.x+100;m.y=p.y;
  const hpA=a.hp,hpB=b.hp,hpOff=off.hp,hpM=m.hp;
  assert.ok(executeCast(room,p,'R',p.x+R.params.range,p.y));
  const shot=abilitySnapshot(room,p.team).projectiles.find(pr=>pr.visual==='jinx_r')!;
  const traveled=radialContact(shot,p,a);
  advance(room,R.params.range/R.params.missileSpeed);
  const base=(R.params.damage[0]+p.stats.ad*R.params.adRatio)*(R.params.minDistanceMultiplier+(1-R.params.minDistanceMultiplier)*traveled/R.params.maxDamageDistance);
  near(a.hp,hpA-(base+(a.stats.maxHp-hpA)*R.params.missingHpRatio[0])*(1+p.stats.skillAmpPct)*100/(100+a.stats.armor));
  near(b.hp,hpB-base*R.params.splashDamageRatio*(1+p.stats.skillAmpPct)*100/(100+b.stats.armor));
  near(off.hp,hpOff);near(m.hp,hpM);
});
test('Jinx P actual hero kill activates stats; stale assist does not renew',()=>{
  const room=new GameRoom(),p=player(room),a=player(room,'red'),ally=player(room),b=player(room,'red');
  a.x+=300;b.x+=450;
  applyDamage(room,p,a,10000,'true','skill');assert.equal(kit.passive!(p).active,true);
  const activeMs=p.stats.ms;
  kit.tick!(room,p,P.params.moveDecaySeconds+.1);computeStats(p,room);
  assert.equal(kit.passive!(p).active,true);assert.ok(p.stats.ms<activeMs);
  kit.tick!(room,p,P.params.duration);computeStats(p,room);
  assert.equal(kit.passive!(p).active,false);
  applyDamage(room,p,b,5,'true','skill');room.time+=P.params.takedownWindow+.1;
  applyDamage(room,ally,b,10000,'true','skill');assert.equal(kit.passive!(p).active,false);
});

test('Jinx P triggers from real destruction of an enemy turret she damages',()=>{
  const room=new GameRoom(),p=player(room);
  const turret=[...room.structures.values()].find(s=>s.team==='red'&&s.structureType==='turret'&&!s.protectedBy.some(id=>room.structures.get(id)?.alive))!;
  assert.ok(turret);
  applyDamage(room,p,turret,100000,'true','aa');
  assert.equal(turret.alive,false);
  assert.equal(kit.passive!(p).active,true);
});

test('Jinx W widened by 25%: guide, actual projectile and lateral hit boundary agree',()=>{
  for(const hit of [true,false]){
    const room=new GameRoom(),p=player(room),target=player(room,'red');
    room.minions.clear();room.structures.clear();
    target.x+=350;

    const hp=target.hp;
    assert.ok(executeCast(room,p,'W',p.x+624,p.y));
    near(room.buildSkillState(p,'W').geometry!.corridorRadius!,13.75);
    advance(room,W.params.castSeconds+.04,p);
    const shot=abilitySnapshot(room,p.team).projectiles.find(pr=>pr.visual==='jinx_w')!;
    near(shot.radius,13.75);near(Math.hypot(shot.vx,shot.vy),900);offsetFromRay(shot,target,target.radius+(hit?12.5:14.25));
    advance(room,1,p);
    assert.equal(target.hp<hp,hit);
  }
});

test('Jinx W release keeps pistol art briefly without holding movement or attack',()=>{
  const room=new GameRoom(),p=player(room);
  room.minions.clear();room.structures.clear();
  assert.ok(executeCast(room,p,'W',p.x+W.params.range,p.y));
  advance(room,W.params.castSeconds,p);
  const released=kit.skillState!(p,'W');
  assert.equal(released.active,undefined);
  near(released.aimAngle!,0);
  assert.equal(kit.canMove!(p),true);
  assert.equal(kit.canAttack!(p),true);
  advance(room,.2,p);
  assert.equal(kit.skillState!(p,'W').aimAngle,undefined);
});
