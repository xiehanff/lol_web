import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import { GameRoom } from '../src/gameRoom.js';
import { CHAMPIONS, COMBAT_TUNING, MINION_BALANCE, FARM_GROWTH, basicAttackOf, getSkillGeometry, MALPHITE_E, MALPHITE_R, VAYNE_E, VAYNE_Q, VI_E, VI_Q, VI_R, MALPHITE_Q, type ChampionId } from '../src/champions.js';
import { BRIDGE_TOP, BLUE_FOUNTAIN, DT, LANE_Y, WORLD_W, RELIC_RESPAWN } from '../src/constants.js';
import { executeCast, releaseViQ, startKnockback, startViQCharge, triggerViEShockwave, updatePlayerDash, updateUnitKnockback, walkToward } from '../src/skills.js';
import type { PlayerEntity } from '../src/types.js';

function player(room:GameRoom,id:ChampionId, team:'blue'|'red'='blue'):PlayerEntity {
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const pid=room.handleConnect(ws);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;
  p.level=6;p.ranks.R=1;p.mp=1000;p.x=1400;p.y=560;
  return p;
}
function drain(room:GameRoom,p:PlayerEntity){for(let i=0;i<100&&p.dash;i++)updatePlayerDash(room,p,DT);assert.equal(p.dash,null);}
const near=(actual:number,expected:number,epsilon=.001)=>assert.ok(Math.abs(actual-expected)<epsilon,`${actual} != ${expected}`);

test('Vayne Q travels the compact fixed distance and refuses to overrun a wall',()=>{
  const room=new GameRoom(),p=player(room,'vayne');
  p.x=3000;assert.ok(executeCast(room,p,'Q',3300,560));drain(room,p);near(p.x,3000+VAYNE_Q.dashDist);near(p.y,560);
  p.vayneQWaitingCd=false;p.cooldowns.Q=0;p.x=1400;p.y=BRIDGE_TOP+p.radius+65;
  assert.ok(executeCast(room,p,'Q',1400,0));drain(room,p);near(p.y,BRIDGE_TOP+p.radius);
});
test('Vi Q minimum, maximum, and first champion contact regardless of insertion order',()=>{
  for(const ratio of [0,1]){
    const room=new GameRoom(),p=player(room,'vi');
    p.x=150;p.y=330;assert.ok(startViQCharge(room,p,1100,330));p.viQChargeElapsed=ratio*VI_Q.maxPowerTime;
    assert.ok(releaseViQ(room,p,1100,330));drain(room,p);near(p.x,150+(ratio?VI_Q.maxDist:VI_Q.minDist));
  }
  const room=new GameRoom(),p=player(room,'vi'),far=player(room,'vayne','red'),close=player(room,'malphite','red');
  p.x=3000;far.x=3170;close.x=3140;
  assert.ok(startViQCharge(room,p,3800,560));p.viQChargeElapsed=VI_Q.maxPowerTime;assert.ok(releaseViQ(room,p,3800,560));
  const farHP=far.hp;drain(room,p);
  near(p.x,3140-p.radius-close.radius-VI_Q.corridorRadius);assert.equal(far.hp,farHP);assert.ok(close.knockback);
});
test('targeted spells reject empty space and walk into current authoritative range',()=>{
  const room=new GameRoom(),p=player(room,'vayne'),enemy=player(room,'vi','red');enemy.x=p.x+VAYNE_E.range+enemy.radius+1;
  const mp=p.mp;
  assert.equal(executeCast(room,p,'E',enemy.x,enemy.y),false);assert.equal(p.pendingCast,null);
  assert.equal(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id),false);assert.equal(p.mp,mp);assert.equal(p.pendingCast?.targetId,enemy.id);
  enemy.x-=1;assert.ok(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id));assert.equal(room.projectiles[0].kind,'vayne_e');
});
test('Malphite E circle hits hull overlap but excludes one unit beyond range; R clamps to configured range',()=>{
  const room=new GameRoom(),p=player(room,'malphite'),inside=player(room,'vayne','red'),outside=player(room,'vi','red');
  inside.x=p.x+MALPHITE_E.radius+inside.radius;outside.x=p.x+MALPHITE_E.radius+outside.radius+1;
  const hp=inside.hp, hp2=outside.hp;assert.ok(executeCast(room,p,'E'));assert.ok(inside.hp<hp);assert.equal(outside.hp,hp2);
  p.x=500;p.y=330;assert.ok(executeCast(room,p,'R',2400,330));drain(room,p);near(p.x,500+MALPHITE_R.range);near(p.y,330);
});
test('Malphite R uses reduced base cooldown at all three ranks',()=>{
  assert.deepEqual(MALPHITE_R.cd,[110,85,60]);
  for(const [index,level] of [6,11,18].entries()){
    const room=new GameRoom(),p=player(room,'malphite');p.level=level;p.ranks.R=index+1;
    assert.ok(executeCast(room,p,'R',p.x+100,p.y));
    assert.equal(p.cooldowns.R,[110,85,60][index]);
  }
});
test('Malphite R can ground-cast at own position without drifting; Vi R locks only enemy champions',()=>{
  const room=new GameRoom(),p=player(room,'malphite');p.x=1400;
  assert.ok(executeCast(room,p,'R',p.x,p.y));drain(room,p);near(p.x,1400);near(p.y,560);
  const vi=player(room,'vi'),enemy=player(room,'vayne','red');vi.x=1400;enemy.x=vi.x+VI_R.range+enemy.radius+1;
  assert.equal(executeCast(room,vi,'R',enemy.x,enemy.y,enemy.id),false);enemy.x-=1;
  assert.ok(executeCast(room,vi,'R',enemy.x,enemy.y,enemy.id));drain(room,vi);near(enemy.x-vi.x,vi.radius+enemy.radius);
});
test('walking automatically routes around friendly nexus on center line',()=>{
  const room=new GameRoom(),p=player(room,'vayne');p.x=BLUE_FOUNTAIN.spawnX;p.y=BLUE_FOUNTAIN.spawnY;
  for(let i=0;i<200;i++){const next=walkToward(room,p.x,p.y,900,LANE_Y,p.radius,11);p.x=next.x;p.y=next.y;}
  near(p.x,900,1);near(p.y,LANE_Y,1);
});
test('geometry advertised to the client uses the authoritative skill tables',()=>{
  assert.equal(getSkillGeometry('vayne','Q')?.range,VAYNE_Q.dashDist);
  assert.equal(getSkillGeometry('vayne','E')?.range,VAYNE_E.range);
  assert.equal(getSkillGeometry('malphite','R')?.radius,MALPHITE_R.radius);
  assert.equal(getSkillGeometry('vi','Q')?.minRange,VI_Q.minDist);
  assert.equal(getSkillGeometry('vi','Q')?.range,VI_Q.maxDist);
  assert.equal(getSkillGeometry('vi','R')?.range,VI_R.range);
});

test('Vayne E knockback travels configured distance, stops at exact wall and applies stun',()=>{
  const room=new GameRoom(),p=player(room,'vayne'),enemy=player(room,'vi','red');
  enemy.x=1500;enemy.y=400;
  startKnockback(room,enemy,1200,400,VAYNE_E.knockbackDist,true,50,p.id);
  for(let i=0;i<100&&enemy.knockback;i++)updateUnitKnockback(room,enemy,DT);
  near(enemy.x,1500+VAYNE_E.knockbackDist);
  enemy.x=1500;enemy.y=BRIDGE_TOP+enemy.radius+75;
  startKnockback(room,enemy,1500,enemy.y+300,VAYNE_E.knockbackDist,true,50,p.id);
  for(let i=0;i<100&&enemy.knockback;i++)updateUnitKnockback(room,enemy,DT);
  near(enemy.y,BRIDGE_TOP+enemy.radius);assert.equal(enemy.ccHardType,'stun');
});
test('Malphite Q uses configured range plus victim hull; Vi E cone extends from primary victim, not caster',()=>{
  const room=new GameRoom(),mal=player(room,'malphite'),primary=player(room,'vayne','red');
  primary.x=mal.x+MALPHITE_Q.range+primary.radius+1;
  assert.equal(executeCast(room,mal,'Q',primary.x,primary.y,primary.id),false);
  primary.x-=1;assert.ok(executeCast(room,mal,'Q',primary.x,primary.y,primary.id));
  const vi=player(room,'vi'),a=player(room,'vayne','red'),b=player(room,'vayne','red'),behind=player(room,'vayne','red');
  vi.x=1100;primary.x=1200;a.x=primary.x+VI_E.coneLength+a.radius;
  b.x=primary.x+VI_E.coneLength+b.radius+1;behind.x=1150;
  const ah=a.hp,bh=b.hp,ch=behind.hp;
  triggerViEShockwave(room,vi,primary);
  assert.ok(a.hp<ah);assert.equal(b.hp,bh);assert.equal(behind.hp,ch);
});

test('skill points can be spent while alive or waiting to respawn, never twice or on invalid keys',()=>{
  const room=new GameRoom(),p=player(room,'vayne');
  p.skillPoints=2;p.ranks.Q=1;p.ranks.W=1;
  const upgrade=(skill:string)=>room.handleMessage(p.id,JSON.stringify({type:'level_up',skill}));
  upgrade('Q');assert.equal(p.ranks.Q,2);assert.equal(p.skillPoints,1);
  p.alive=false;p.hp=0;
  upgrade('invalid');assert.equal(p.skillPoints,1);
  upgrade('W');assert.equal(p.ranks.W,2);assert.equal(p.skillPoints,0);
  upgrade('W');assert.equal(p.ranks.W,2);assert.equal(p.skillPoints,0);
});

test('turret can acquire every player within its advertised radius, including hull overlap',()=>{
  const room=new GameRoom(),p=player(room,'vayne');
  const tower=room.structures.get('red_turret')!;
  // Vayne's max attack distance must be well inside turret acquisition range.
  p.x=tower.x-p.stats.range-tower.radius;p.y=tower.y;
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:tower.id}));
  room.step(DT);
  assert.equal(tower.targetId,p.id);
  assert.ok(room.projectiles.some(pr=>pr.kind==='turret_shot'&&pr.targetId===p.id));
  p.x=tower.x-tower.range-p.radius;
  room.step(DT);assert.equal(tower.targetId,p.id);
  p.x-=10;p.attackTargetId=null;p.moveTarget=null;
  room.step(DT);assert.equal(tower.targetId,null);
});

test('Vayne Q remains directional near the cursor and stealth starts after the roll',()=>{
  const room=new GameRoom(),p=player(room,'vayne');
  p.x=3000;p.vayneRRemaining=8;
  assert.ok(executeCast(room,p,'Q',p.x+10,p.y));
  assert.equal(p.invisibleRemaining,0);
  drain(room,p);near(p.x,3000+VAYNE_Q.dashDist);
  assert.equal(p.invisibleRemaining,VAYNE_Q.invisDuration);
  assert.equal(p.vayneQEmpowerTimer,VAYNE_Q.empowerDuration);
  assert.ok(p.vayneQWaitingCd);
});

test('base champion walking follows shared movement tuning',()=>{
  for(const hero of ['vayne','malphite','vi'] as const){
    const room=new GameRoom(),p=player(room,hero);
    p.x=3000;p.y=LANE_Y;
    const start=p.x;
    room.handleMessage(p.id,JSON.stringify({type:'move',x:start+400,y:p.y}));
    room.step(DT);
    near(p.stats.ms,Math.max(COMBAT_TUNING.minMoveSpeed,CHAMPIONS[hero].ms*COMBAT_TUNING.moveSpeedMultiplier));
    near(p.x-start,Math.max(COMBAT_TUNING.minMoveSpeed,CHAMPIONS[hero].ms*COMBAT_TUNING.moveSpeedMultiplier)*DT);
  }
});

test('Vayne reverse Q cancels prior move and attack-move without starting it again',()=>{
  const room=new GameRoom(),p=player(room,'vayne');
  p.x=1500;p.y=700;
  room.handleMessage(p.id,JSON.stringify({type:'move',x:2100,y:700}));
  for(let i=0;i<8;i++)room.step(DT);
  const start=p.x;
  assert.ok(executeCast(room,p,'Q',p.x-100,p.y));
  for(let i=0;i<90;i++)room.step(DT);
  near(p.x,start-VAYNE_Q.dashDist);
  assert.equal(p.moveTarget,null);assert.equal(p.attackMoveTarget,null);assert.equal(p.attackTargetId,null);
});

test('Vi Q stops exactly at friendly building or bridge wall and exposes collision',()=>{
  const room=new GameRoom(),p=player(room,'vi');
  p.x=170;p.y=LANE_Y;assert.ok(startViQCharge(room,p,1000,LANE_Y));p.viQChargeElapsed=1.5;
  assert.ok(releaseViQ(room,p,1000,LANE_Y));drain(room,p);
  const nexus=room.structures.get('blue_nexus')!;
  near(p.x,nexus.x-nexus.radius-p.radius);assert.ok(room.effects.some(e=>e.kind==='vi_q_blocked'));
  p.cooldowns.Q=0;p.mp=1000;p.x=1450;p.y=BRIDGE_TOP+p.radius+70;
  assert.ok(startViQCharge(room,p,p.x,0));p.viQChargeElapsed=1.5;
  assert.ok(releaseViQ(room,p,p.x,0));drain(room,p);near(p.y,BRIDGE_TOP+p.radius);
});

test('first wave has room for melee last-hits outside turret circles on both sides',()=>{
  const room=new GameRoom(),p=player(room,'malphite');
  p.x=WORLD_W/2;p.y=LANE_Y;
  for(let i=0;i<590;i++)room.step(DT);
  const troops=[...room.minions.values()].filter(m=>m.minionType==='melee');
  assert.equal(troops.length,8);
  for(const m of troops){
    const enemyTower=room.structures.get(m.team==='blue'?'red_turret':'blue_turret')!;
    assert.ok(Math.hypot(m.x-enemyTower.x,m.y-enemyTower.y)>enemyTower.range+p.radius+100);
  }
});

test('turret drops ramp upon leaving range and retargets correctly on re-entry',()=>{
  const room=new GameRoom(),p=player(room,'vayne');const turret=room.structures.get('red_turret')!;
  p.x=turret.x-turret.range;p.y=turret.y;room.step(DT);
  turret.rampStacks=3;turret.rampTargetId=p.id;p.x=turret.x-turret.range-p.radius-1;room.step(DT);
  assert.equal(turret.targetId,null);assert.equal(turret.rampStacks,0);
  p.x=turret.x-turret.range;turret.aaCooldown=0;room.step(DT);
  assert.equal(turret.targetId,p.id);assert.equal(turret.rampStacks,0);
});

test('relic contest picks nearest player once, heals both in range and respawns',()=>{
  const room=new GameRoom(),a=player(room,'vayne'),b=player(room,'vi','red');
  const r=room.relics[0];r.available=true;
  a.x=r.x+40;a.y=r.y;b.x=r.x+5;b.y=r.y;
  a.hp=100;b.hp=100;room.step(DT);assert.equal(r.healTriggerTeam,'red');assert.equal(r.available,false);assert.ok(b.hp>a.hp+20);
  for(let i=0;i<80;i++)room.step(DT);assert.ok(a.hp>120);assert.equal(r.healingActive,false);
  a.x=1500;b.x=1800;a.y=b.y=560;
  for(let i=0;i<Math.ceil((RELIC_RESPAWN+1)/DT);i++)room.step(DT);assert.equal(r.available,true);
});

test('classic map has four turrets per side, wide neutral zone and ordered protection',async()=>{
  const {getStructureInvulnerable,applyDamage}=await import('../src/combat.js');
  const room=new GameRoom(),p=player(room,'vayne');
  p.x=WORLD_W/2;p.y=LANE_Y;
  for(const team of ['blue','red']){
    const units=[...room.structures.values()].filter(s=>s.team===team);
    assert.equal(units.filter(s=>s.structureType==='turret').length,4);
    const outer=room.structures.get(team+'_turret')!,inner=room.structures.get(team+'_inner_turret')!;
    const top=room.structures.get(team+'_nexus_turret_top')!,bottom=room.structures.get(team+'_nexus_turret_bottom')!,nexus=room.structures.get(team+'_nexus')!;
    assert.equal(getStructureInvulnerable(room,outer),false);
    assert.equal(getStructureInvulnerable(room,inner),true);
    assert.equal(getStructureInvulnerable(room,top),true);
    assert.equal(getStructureInvulnerable(room,bottom),true);
    assert.equal(getStructureInvulnerable(room,nexus),true);
    assert.equal(applyDamage(room,p,inner,999,'true','aa'),0);
    outer.alive=false;
    assert.equal(getStructureInvulnerable(room,inner),false);
    inner.alive=false;
    const inhibitor=room.structures.get(team+'_inhibitor')!;
    assert.equal(getStructureInvulnerable(room,inhibitor),false);
    assert.equal(getStructureInvulnerable(room,top),true);
    inhibitor.alive=false;
    assert.equal(getStructureInvulnerable(room,top),false);
    assert.equal(getStructureInvulnerable(room,bottom),false);
    top.alive=false;assert.equal(getStructureInvulnerable(room,nexus),true);
    bottom.alive=false;assert.equal(getStructureInvulnerable(room,nexus),false);
  }
  const left=room.structures.get('blue_turret')!,right=room.structures.get('red_turret')!;
  assert.ok(right.x-left.x-left.range-right.range-56>=1300);
});

test('center-lane duel and last hits are not interrupted by either side tower',()=>{
  const room=new GameRoom(),a=player(room,'malphite'),b=player(room,'vi','red');
  a.x=WORLD_W/2-70;b.x=WORLD_W/2+70;a.y=b.y=LANE_Y;
  a.mp=b.mp=1000;assert.ok(executeCast(room,a,'E'));
  for(let i=0;i<600;i++)room.step(DT);
  assert.ok([...room.structures.values()].every(s=>s.targetId!==a.id&&s.targetId!==b.id));
  assert.ok(!room.projectiles.some(pr=>pr.kind==='turret_shot'&&(pr.targetId===a.id||pr.targetId===b.id)));
});

test('all skill ranges use the configured geometry',()=>{
  assert.equal(getSkillGeometry('vayne','Q')?.range,VAYNE_Q.dashDist);
  assert.equal(getSkillGeometry('vayne','E')?.range,VAYNE_E.range);
  assert.equal(getSkillGeometry('malphite','Q')?.range,MALPHITE_Q.range);
  assert.equal(getSkillGeometry('malphite','E')?.range,MALPHITE_E.radius);
  assert.equal(getSkillGeometry('malphite','R')?.range,MALPHITE_R.range);
  assert.equal(getSkillGeometry('vi','Q')?.range,VI_Q.maxDist);
  assert.equal(getSkillGeometry('vi','E')?.range,VI_E.coneLength);
  assert.equal(getSkillGeometry('vi','R')?.range,VI_R.range);
});

test('Vayne W clears previous target while Vi W keeps independent stacks and procs armor shred',async()=>{
  const {applyVayneWStack,applyViWStack}=await import('../src/combat.js');
  const room=new GameRoom(),v=player(room,'vayne'),vi=player(room,'vi'),a=player(room,'malphite','red'),b=player(room,'vayne','red');
  applyVayneWStack(room,v,a);applyVayneWStack(room,v,a);assert.equal(a.vayneWStacksBy.get(v.id),2);
  applyVayneWStack(room,v,b);assert.equal(a.vayneWStacksBy.has(v.id),false);
  applyVayneWStack(room,v,b);applyVayneWStack(room,v,b);assert.ok(room.effects.some(e=>e.kind==='vayne_w_proc'));
  applyViWStack(room,vi,a);applyViWStack(room,vi,b);applyViWStack(room,vi,a);applyViWStack(room,vi,a);
  assert.ok(a.armorShredRemaining>0);assert.equal(b.viWStacksBy.get(vi.id)?.count,1);
});

test('Rapier sweep ignores a destroyed tower only in the owning room',async()=>{
  const {sweepTerrain}=await import('../src/physics.js');
  const a=new GameRoom(),b=new GameRoom(),s=a.structures.get('blue_turret')!;
  const start=s.x-200,r=22;
  near(sweepTerrain(a,start,s.y,1,0,400,r),200-s.radius-r);
  s.alive=false;
  near(sweepTerrain(a,start,s.y,1,0,400,r),400);
  near(sweepTerrain(b,start,s.y,1,0,400,r),200-s.radius-r);
});

test('Rapier kinematic controller slides without leaving the bridge',()=>{
  const r=new GameRoom(),radius=22;
  {
    const p=walkToward(r,2200,BRIDGE_TOP+radius+.1,2600,BRIDGE_TOP-100,radius,90);
    assert.ok(p.x>2200);assert.ok(p.y>=BRIDGE_TOP+radius-.001);
  }
});

test('catalog text, combat geometry and basic attack are derived from one JSON',async()=>{
  const {getChampionCatalog,basicAttackOf,formatBalanceText}=await import('../src/champions.js');
  const catalog=getChampionCatalog();
  assert.ok(catalog.vayne.skills.Q.details.includes(String(VAYNE_Q.dashDist)));
  assert.equal(catalog.vayne.range,basicAttackOf('vayne').range);
  assert.equal(getSkillGeometry('vayne','E')?.knockbackDistance,VAYNE_E.knockbackDist);
  assert.equal(formatBalanceText('range {range} / {pct:ratio}',{range:99,ratio:.18}),'range 99 / 18%');
});

test('melee heroes must approach and broadcast windup, strike and recovery',()=>{
  for(const id of ['malphite','vi'] as const){
    const room=new GameRoom(),p=player(room,id),enemy=player(room,'vayne','red');
    p.x=3000;p.y=LANE_Y;enemy.x=p.x+125+enemy.radius;enemy.y=p.y;
    const phases=new Set<string>();
    p.ws.send=((raw:string)=>{
      const data=JSON.parse(raw);
      if(data.type==='snapshot'){
        const phase=data.players.find((x:{id:string})=>x.id===p.id)?.attackPhase;
        if(phase)phases.add(phase);
      }
    }) as typeof p.ws.send;
    const hp=enemy.hp;
    room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
    room.step(DT);
    assert.equal(p.anim,'walk');assert.equal(p.aaWindup,0);assert.equal(enemy.hp,hp);
    for(let n=0;n<40;n++)room.step(DT);
    assert.ok(enemy.hp<hp);assert.ok(Math.hypot(enemy.x-p.x,enemy.y-p.y)<=basicAttackOf(id).range+enemy.radius+.01);
    assert.deepEqual([...phases].slice(0,3),['windup','attack','recover']);
  }
});
test('larger minion hulls use config and melee minions attack only at close range',()=>{
  const room=new GameRoom(),p=player(room,'vi');p.x=3000;p.y=LANE_Y;
  for(let i=0;i<125;i++)room.step(DT);
  const a=[...room.minions.values()].find(m=>m.team==='blue'&&m.minionType==='melee')!;
  const b=[...room.minions.values()].find(m=>m.team==='red'&&m.minionType==='melee')!;
  assert.equal(a.radius,MINION_BALANCE.melee.radius);assert.equal(a.range,MINION_BALANCE.melee.range);
  assert.equal([...room.minions.values()].find(m=>m.minionType==='caster')!.radius,MINION_BALANCE.caster.radius);
  for(const m of [...room.minions.values()]){if(m!==a&&m!==b)room.minions.delete(m.id);}
  p.x=2600;a.x=3000;b.x=a.x+68+b.radius;a.y=b.y=LANE_Y;
  const hp=b.hp;room.step(DT);assert.equal(b.hp,hp);assert.equal(a.attackTimer,0);
  for(let i=0;i<15&&a.attackTimer===0;i++)room.step(DT);
  assert.ok(b.hp<hp);assert.ok(a.attackTimer>0);
});


test('Q/W/E attack-reset skills cancel only unfinished windup after a successful cast',()=>{
  for(const [id,skill] of [['vayne','Q'],['malphite','W'],['malphite','E'],['vi','E']] as const){
    const room=new GameRoom(),p=player(room,id),enemy=player(room,'vayne','red');
    p.x=3000;p.y=LANE_Y;enemy.x=3055;enemy.y=LANE_Y;
    p.ranks[skill]=1;
    room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
    room.step(DT);
    assert.ok(p.aaWindup>0);assert.ok(p.aaCooldown>0);
    const cooldown=p.aaCooldown,windup=p.aaWindup,mp=p.mp;
    const hp=enemy.hp;
    p.mp=0;
    assert.equal(executeCast(room,p,skill,p.x+100,p.y),false);
    assert.equal(p.aaCooldown,cooldown);assert.equal(p.aaWindup,windup);
    p.mp=mp;
    assert.ok(executeCast(room,p,skill,p.x+100,p.y));
    assert.equal(p.aaCooldown,0);assert.equal(p.aaWindup,0);assert.equal(p.aaWindupTargetId,null);
    assert.equal(p.aaEmpoweredSnapshot,false);
    const hpAfterCast=enemy.hp; // Malphite E deals its own immediate damage.
    assert.equal(p.aaResetReady,true);
    for(let i=0;i<25&&p.aaResetReady;i++)room.step(DT);
    assert.equal(p.aaResetReady,false,id+' did not spend reset');
    assert.equal(p.aaWindup,0,id+' reset must have zero windup');
    assert.ok(p.aaCooldown>0,id+' did not start normal cooldown after reset');
    for(let i=0;i<15&&enemy.hp>=hpAfterCast;i++)room.step(DT);
    assert.ok(enemy.hp < hpAfterCast,`${id} ${skill}: fresh attack failed`);
    assert.ok(enemy.hp<hp);
  }
});

test('Malphite W does not pause movement for even one tick',()=>{
  const room=new GameRoom(),p=player(room,'malphite');
  p.x=3000;p.y=LANE_Y;
  room.handleMessage(p.id,JSON.stringify({type:'move',x:3500,y:LANE_Y}));
  room.step(DT);
  const x=p.x,goal=p.moveTarget;
  assert.equal(p.anim,'walk');
  assert.ok(executeCast(room,p,'W'));assert.equal(p.anim,'walk');assert.deepEqual(p.moveTarget,goal);
  for(let i=0;i<8;i++){const before=p.x;room.step(DT);near(p.x-before,p.stats.ms*DT);}
  assert.ok(p.x>x);assert.ok(p.malphiteWActiveTimer>0);
});

test('Vayne AA-Q-AA bypasses the original cooldown and keeps a launched projectile',()=>{
  const room=new GameRoom(),p=player(room,'vayne'),enemy=player(room,'vi','red');
  p.x=3000;p.y=LANE_Y;enemy.x=3400;enemy.y=LANE_Y;
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
  for(let i=0;i<20&&!room.projectiles.some(x=>x.ownerId===p.id);i++)room.step(DT);
  const first=room.projectiles.find(x=>x.ownerId===p.id)!;
  assert.ok(first);assert.ok(p.aaCooldown>0);
  const previousCooldown=p.aaCooldown;
  assert.ok(executeCast(room,p,'Q',p.x+100,p.y));
  assert.ok(room.projectiles.includes(first));drain(room,p);
  assert.equal(p.attackTargetId,enemy.id);
  for(let i=0;i<12&&!room.projectiles.some(x=>x.ownerId===p.id&&x.empowered);i++)room.step(DT);
  assert.ok(room.projectiles.some(x=>x.ownerId===p.id&&x.empowered));assert.ok(previousCooldown>12*DT);
  assert.equal(p.vayneQEmpowered,false);assert.ok(p.cooldowns.Q>0);
});

test('Vayne Q does not chase an old target outside range or override a newer stop order',()=>{
  for(const stop of [false,true]){
    const room=new GameRoom(),p=player(room,'vayne'),enemy=player(room,'vi','red');
    p.x=3000;p.y=LANE_Y;enemy.x=p.x+p.stats.range+enemy.radius-1;enemy.y=LANE_Y;
    room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
    room.step(DT);
    assert.ok(executeCast(room,p,'Q',p.x+(stop?100:-100),p.y));
    if(stop)room.handleMessage(p.id,JSON.stringify({type:'stop'}));
    drain(room,p);assert.equal(p.attackTargetId,null);assert.equal(p.moveTarget,null);
  }
});

test('non-reset skill does not clear ordinary attack cooldown',()=>{
  const room=new GameRoom(),p=player(room,'malphite'),enemy=player(room,'vi','red');
  p.x=3000;p.y=LANE_Y;enemy.x=3055;enemy.y=LANE_Y;
  p.aaCooldown=.75;
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y,enemy.id));assert.equal(p.aaCooldown,.75);
});


test('last hits grant configured permanent stats only to the finishing hero',async()=>{
  const {applyDamage,computeStats}=await import('../src/combat.js');
  const room=new GameRoom(),p=player(room,'vayne'),ally=player(room,'vayne');
  p.x=ally.x=3000;p.y=ally.y=LANE_Y;
  for(let i=0;i<125;i++)room.step(DT);
  computeStats(p,room);computeStats(ally,room);
  const before={...p.stats};const m=[...room.minions.values()].find(m=>m.team==='red')!;
  p.hp=before.maxHp-100;
  applyDamage(room,p,m,10000,'physical','aa');
  assert.equal(p.cs,1);assert.equal(ally.cs,0);
  assert.equal(p.stats.maxHp,before.maxHp+FARM_GROWTH.maxHp);
  near(p.stats.ad,before.ad+FARM_GROWTH.bonusAd);
  near(p.stats.armor,before.armor+FARM_GROWTH.armor);
  near(p.stats.mr,before.mr+FARM_GROWTH.mr);
  near(p.stats.as,before.as+CHAMPIONS.vayne.as*FARM_GROWTH.attackSpeedPct);
  applyDamage(room,p,m,10000,'physical','aa');assert.equal(p.cs,1);
  const minionKiller=[...room.minions.values()].find(m=>m.team==='blue')!;
  const other=[...room.minions.values()].find(m=>m.team==='red')!;
  applyDamage(room,minionKiller,other,10000,'physical','minion');assert.equal(p.cs,1);
  p.cs=100;computeStats(p,room);near(p.stats.ad,before.ad+100*FARM_GROWTH.bonusAd);
  assert.equal(p.stats.maxHp,before.maxHp+100*FARM_GROWTH.maxHp);
  const grownHp=p.stats.maxHp;p.alive=false;p.hp=0;p.respawnTimer=.01;room.step(DT);
  assert.equal(p.cs,100);assert.equal(p.stats.maxHp,grownHp);assert.equal(p.alive,true);
});
