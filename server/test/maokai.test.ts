import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {type ChampionId} from '../src/champions.js';
import {DT,BUSHES,BRIDGE_TOP,BRIDGE_BOTTOM,BRIDGE_LEFT,BRIDGE_RIGHT,LANE_Y} from '../src/constants.js';
import {applyCC,applyDamage,computeStats} from '../src/combat.js';
import {abilitySnapshot,addMagicShield,findZone,updateAbilityRuntime} from '../src/heroRuntime.js';
import {executeCast} from '../src/skills.js';
import type {PlayerEntity} from '../src/types.js';
import {hasSummonerMark} from '../src/summonerSpells.js';
import config from '../src/config/maokai.json' with {type:'json'};
const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
function player(room:GameRoom,id:ChampionId,team:'blue'|'red',x:number,y=780):PlayerEntity{
  const pid=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;assert.equal(p.championId,id);
  p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.x=x;p.y=y;computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return p;
}
function step(room:GameRoom,seconds:number){for(let i=0;i<Math.ceil(seconds/DT);i++)room.step(DT);}
test('Maokai passive heals on a real basic attack and successful nearby casts shorten cooldown',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000);
  const enemy=player(room,'vayne','red',3075);
  const far=player(room,'garen','blue',3800);
  p.hp-=300;const hp=p.hp;
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
  step(room,.4);
  assert.ok(p.hp>hp+P.baseHeal);
  assert.ok(p.heroState.sapCooldown>0);
  room.handleMessage(p.id,JSON.stringify({type:'move',x:p.x,y:p.y}));
  const previous=p.heroState.sapCooldown;
  assert.ok(executeCast(room,far,'W'));
  assert.equal(p.heroState.sapCooldown,previous);
  assert.ok(executeCast(room,enemy,'Q',3200,780));
  assert.equal(p.heroState.sapCooldown,previous-P.castReduction);
  assert.ok(executeCast(room,p,'Q',3300,780));
  assert.equal(p.heroState.sapCooldown,previous-2*P.castReduction);
});
test('Maokai Q strikes line plus rear close radius exactly once and knocks back nearby enemies',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000);
  const near=player(room,'vayne','red',3075),rear=player(room,'ashe','red',2930),far=player(room,'lux','red',3200),side=player(room,'vi','red',3200,950);
  assert.ok(executeCast(room,p,'Q',3300,780));
  assert.equal(near.knockback,null);assert.equal(far.slowRemaining,0);
  updateAbilityRuntime(room,Q.castSeconds/2);assert.equal(near.hp,near.stats.maxHp);
  updateAbilityRuntime(room,Q.castSeconds/2);
  assert.ok(near.knockback);assert.ok(rear.knockback);assert.equal(far.knockback,null);
  assert.ok(far.slowRemaining>0);assert.equal(side.slowRemaining,0);
  assert.equal(side.hp,side.stats.maxHp);assert.ok(near.hp<near.stats.maxHp);
});
test('Maokai W follows target, roots on arrival and rejects cast while rooted',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000);
  const enemy=player(room,'vayne','red',3250);
  p.rootRemaining=1;const mp=p.mp;
  assert.equal(executeCast(room,p,'W',enemy.x,enemy.y,enemy.id),false);assert.equal(p.mp,mp);
  p.rootRemaining=0;assert.ok(executeCast(room,p,'W',enemy.x,enemy.y,enemy.id));
  assert.ok(p.dash);assert.equal(enemy.rootRemaining,0);
  const hp=p.hp;assert.equal(applyDamage(room,enemy,p,100,'true','skill'),0);assert.equal(p.hp,hp);
  step(room,.6);
  assert.equal(applyDamage(room,enemy,p,10,'true','skill'),10);
  assert.ok(p.x>3150);assert.ok(enemy.rootRemaining>0);assert.ok(enemy.hp<enemy.stats.maxHp);
});
test('Maokai E flies then arms, triggers once and remains inert without target',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000);
  const enemy=player(room,'vayne','red',3250);
  assert.ok(executeCast(room,p,'E',3250,780));
  assert.ok(abilitySnapshot(room,'blue').projectiles.some(z=>z.visual==='maokai_e_flight'));
  step(room,.3);assert.equal(enemy.hp,enemy.stats.maxHp);
  step(room,.3);assert.ok(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='maokai_e_trap'));
  assert.equal(enemy.hp,enemy.stats.maxHp);
  step(room,.5);const hp=enemy.hp;
  assert.ok(hp<enemy.stats.maxHp);assert.ok(enemy.slowRemaining>0);
  assert.ok(!abilitySnapshot(room,'blue').zones.some(z=>z.visual==='maokai_e_trap'));
  step(room,.35);assert.ok(enemy.hp>=hp);
});
test('Maokai E grass trap is distinct and stronger, and owner death cancels delayed trap',()=>{
  const room=new GameRoom(),b=BUSHES[0],x=b.x+b.w/2,y=b.y+b.h/2;
  const p=player(room,'maokai','blue',x+220,y);
  const enemy=player(room,'vayne','red',x+500,y);
  assert.ok(executeCast(room,p,'E',x,y));step(room,.4);
  const zone=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='maokai_e_bush');
  assert.ok(zone);assert.equal(zone.duration,E.bushDuration);
  enemy.x=x;enemy.y=y;step(room,.65);
  assert.ok(enemy.stats.maxHp-enemy.hp>E.damage[0]*.8);
  p.cooldowns.E=0;assert.ok(executeCast(room,p,'E',x,y));applyDamage(room,enemy,p,100000,'true','skill');
  step(room,1);assert.ok(!abilitySnapshot(room,'blue').zones.some(z=>z.visual.startsWith('maokai_e')));
});
test('Maokai R multiple branches travel, root separated targets and do not double-hit overlap',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000);
  const near=player(room,'vayne','red',3200,780);
  const far=player(room,'ashe','red',3520,900);
  assert.ok(executeCast(room,p,'R',3800,780));
  const shots=abilitySnapshot(room,'blue').projectiles.filter(z=>z.visual==='maokai_r');
  assert.equal(shots.length,R.branchCount);
  step(room,.3);assert.equal(near.rootRemaining,0);
  step(room,.6);assert.ok(near.rootRemaining>0);assert.equal(far.rootRemaining,0);
  assert.ok(near.stats.maxHp-near.hp<R.damage[0]*1.5);
  step(room,1.2);assert.ok(far.rootRemaining>0);assert.ok(far.hp<far.stats.maxHp);
});

test('Maokai two overlapping-lived E traps stay independent; triggering one removes only that trap',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000);
  const enemy=player(room,'vayne','red',3400,950);
  assert.ok(executeCast(room,p,'E',3000,780));p.cooldowns.E=0;
  assert.ok(executeCast(room,p,'E',3250,780));
  step(room,1);
  assert.equal(abilitySnapshot(room,'blue').zones.filter(z=>z.visual==='maokai_e_trap').length,2);
  enemy.x=3250;enemy.y=780;step(room,.1);
  const traps=abilitySnapshot(room,'blue').zones.filter(z=>z.visual==='maokai_e_trap');
  assert.equal(traps.length,1);assert.equal(traps[0].x,3000);
});


test('Maokai W becomes targetable immediately if its target dies mid-dash',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000),enemy=player(room,'vayne','red',3250);
  const killer=player(room,'lux','blue',3400);
  assert.ok(executeCast(room,p,'W',enemy.x,enemy.y,enemy.id));
  assert.equal(applyDamage(room,enemy,p,100,'true','skill'),0);
  applyDamage(room,killer,enemy,100000,'true','skill');
  step(room,DT);assert.equal(p.dash,null);
  assert.equal(applyDamage(room,enemy,p,10,'true','skill'),10);
});


test('Maokai R covers full 800-wide bridge when aiming along lane, including off-center casts from both teams',()=>{
  assert.equal(R.corridorRadius*2,BRIDGE_BOTTOM-BRIDGE_TOP);
  assert.equal(R.speed,226.8);assert.equal(R.range,1110);
  for(const [team,sign,y] of [['blue',1,BRIDGE_TOP+26],['red',-1,BRIDGE_BOTTOM-26]] as const){
    const room=new GameRoom(),p=player(room,'maokai',team,3000,y);
    const enemyTeam=team==='blue'?'red':'blue';
    const spacing=(BRIDGE_BOTTOM-BRIDGE_TOP-2*R.branchRadius)/(R.branchCount-1);
    assert.ok(spacing<=2*R.branchRadius);
    const targets=Array.from({length:R.branchCount},(_,i)=>{
      const target=player(room,'vayne',enemyTeam,p.x+sign*300,BRIDGE_TOP+R.branchRadius+i*spacing);
      if(i===0)target.y=BRIDGE_TOP+target.radius;
      if(i===R.branchCount-1)target.y=BRIDGE_BOTTOM-target.radius;
      return target;
    });
    // 5-degree cursor error still snaps to the bridge axis rather than opening a gap.
    assert.ok(executeCast(room,p,'R',p.x+sign*500,p.y+500*Math.tan(5*Math.PI/180)));
    let shots=abilitySnapshot(room,team).projectiles.filter(z=>z.visual==='maokai_r');
    assert.equal(shots.length,R.branchCount);
    const sortedY=shots.map(s=>s.y).sort((a,b)=>a-b);
    assert.ok(Math.abs(sortedY[0]-R.branchRadius-BRIDGE_TOP)<1e-6);
    assert.ok(Math.abs(sortedY.at(-1)!+R.branchRadius-BRIDGE_BOTTOM)<1e-6);
    assert.ok(shots.every(s=>Math.abs(s.vx-sign*R.speed)<1e-6&&Math.abs(s.vy)<1e-6&&s.x===p.x));
    updateAbilityRuntime(room,.25);
    shots=abilitySnapshot(room,team).projectiles.filter(z=>z.visual==='maokai_r');
    assert.ok(shots.every(s=>Math.abs(s.x-(p.x+sign*R.speed*.25))<1e-6));
    assert.ok(targets.every(t=>t.hp===t.stats.maxHp));
    updateAbilityRuntime(room,1.1);
    for(const t of targets){
      const expected=R.damage[0]*(1+p.stats.skillAmpPct)*100/(100+t.stats.mr);
      assert.ok(Math.abs(t.stats.maxHp-t.hp-expected)<1e-6,team+' target y='+t.y+' actual='+(t.stats.maxHp-t.hp)+' expected='+expected);
      assert.ok(t.rootRemaining>=R.rootMin);
    }
  }
});

test('Maokai R adjacent branch overlap damages a target once and diagonal casts stay within bridge bounds',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000,LANE_Y);
  const spacing=(BRIDGE_BOTTOM-BRIDGE_TOP-2*R.branchRadius)/(R.branchCount-1);
  const middleY=BRIDGE_TOP+R.branchRadius+spacing/2;
  const target=player(room,'vayne','red',3300,middleY);
  assert.ok(executeCast(room,p,'R',3500,LANE_Y));
  updateAbilityRuntime(room,1.5);
  const expected=R.damage[0]*(1+p.stats.skillAmpPct)*100/(100+target.stats.mr);
  assert.ok(Math.abs(target.stats.maxHp-target.hp-expected)<1e-6);
  const diagonal=new GameRoom(),caster=player(diagonal,'maokai','blue',BRIDGE_LEFT+26,BRIDGE_TOP+26);
  assert.ok(executeCast(diagonal,caster,'R',caster.x+400,caster.y+400));
  const projectiles=()=>abilitySnapshot(diagonal,'blue').projectiles.filter(z=>z.visual==='maokai_r');
  const initial=projectiles();assert.ok(initial.length>0&&initial.length<R.branchCount);
  for(let i=0;i<Math.ceil(R.range/R.speed/DT)+2;i++){
    for(const s of projectiles()){
      assert.ok(Math.abs(Math.atan2(s.vy,s.vx)-Math.PI/4)<1e-6);
      assert.ok(s.x>=BRIDGE_LEFT+s.radius-1e-6&&s.x<=BRIDGE_RIGHT-s.radius+1e-6);
      assert.ok(s.y>=BRIDGE_TOP+s.radius-1e-6&&s.y<=BRIDGE_BOTTOM-s.radius+1e-6);
    }
    updateAbilityRuntime(diagonal,DT);
  }
  assert.equal(projectiles().length,0);
});

test('Maokai AA-Q-AA resets cooldown once and rejected Q leaves ordinary attack timer unchanged',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000),enemy=player(room,'vayne','red',3055);
  const firstHp=enemy.hp;
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
  step(room,.3);
  assert.ok(enemy.hp<firstHp);assert.ok(p.aaCooldown>.7);
  const oldCd=p.aaCooldown;p.cooldowns.Q=1;
  assert.equal(executeCast(room,p,'Q',enemy.x,enemy.y),false);
  assert.equal(p.aaCooldown,oldCd);
  p.cooldowns.Q=0;const mp=p.mp;p.mp=0;
  assert.equal(executeCast(room,p,'Q',enemy.x,enemy.y),false);assert.equal(p.aaCooldown,oldCd);p.mp=mp;
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y));
  assert.equal(p.aaCooldown,oldCd);
  const afterQ=enemy.hp;
  updateAbilityRuntime(room,Q.castSeconds/2);assert.equal(p.aaCooldown,oldCd);
  updateAbilityRuntime(room,Q.castSeconds/2);assert.equal(p.aaCooldown,0);
  // Wait for knockback, cast recovery, approach and ordinary windup.
  step(room,.85);
  assert.ok(enemy.hp<afterQ);assert.ok(p.aaCooldown>0);
});


test('Maokai R travels 50% farther at 10% lower speed with the same full bridge width',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000,LANE_Y);
  const far=player(room,'vayne','red',4000,LANE_Y);
  const beyond=player(room,'ashe','red',p.x+R.range+90,LANE_Y+180);
  const hp=far.hp,other=beyond.hp;
  assert.ok(executeCast(room,p,'R',4500,LANE_Y));
  const geometry=room.buildSkillState(p,'R').geometry!;
  assert.equal(geometry.range,1110);assert.equal(geometry.corridorRadius,400);
  updateAbilityRuntime(room,3.6);assert.equal(far.hp,hp);assert.equal(beyond.hp,other);
  const shot=abilitySnapshot(room,'blue').projectiles.find(s=>s.visual==='maokai_r')!;
  assert.ok(shot&&Math.abs(shot.vx-226.8)<1e-6);
  updateAbilityRuntime(room,1.4);
  assert.ok(far.hp<hp&&far.rootRemaining>0);
  assert.equal(beyond.hp,other);
});
test('Maokai R vines continue traveling and rooting after Maokai dies',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000,LANE_Y);
  const killer=player(room,'vayne','red',3060,LANE_Y+180);
  const target=player(room,'ashe','red',3800,LANE_Y);
  const hp=target.hp;
  assert.ok(executeCast(room,p,'R',4200,LANE_Y));
  updateAbilityRuntime(room,.5);
  applyDamage(room,killer,p,p.hp+500,'true','skill');
  assert.equal(p.alive,false);
  updateAbilityRuntime(room,3.5);
  assert.ok(target.hp<hp&&target.rootRemaining>0);
});

test('Maokai Q no longer deals instant damage: movement can dodge the line and a hard interrupt cancels impact',()=>{
  for(const mode of ['dodge','interrupt'] as const){
    const room=new GameRoom(),p=player(room,'maokai','blue',3000),enemy=player(room,'vayne','red',3200);
    assert.ok(executeCast(room,p,'Q',3300,780));
    updateAbilityRuntime(room,.1);assert.equal(enemy.hp,enemy.stats.maxHp);
    if(mode==='dodge')enemy.y+=160;
    else {p.ccHardRemaining=1;p.ccHardType='stun';}
    updateAbilityRuntime(room,Q.castSeconds);
    assert.equal(enemy.hp,enemy.stats.maxHp);assert.equal(enemy.slowRemaining,0);
  }
});

test('Maokai Q timer stays server-only and short silence cancels its cast lock immediately',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000),enemy=player(room,'vayne','red',3200);
  assert.ok(executeCast(room,p,'Q',3300,780));
  assert.ok(findZone(room,p,'maokai_q_windup'));
  assert.equal(p.anim,'cast');assert.equal(p.castSkill,'Q');
  for(const team of ['blue','red'] as const)assert.ok(!abilitySnapshot(room,team).zones.some(z=>z.visual==='maokai_q_windup'));
  assert.equal(executeCast(room,p,'E',3000,780),false);
  updateAbilityRuntime(room,.1);
  p.silenceRemaining=.2;
  updateAbilityRuntime(room,.1);
  assert.equal(findZone(room,p,'maokai_q_windup'),undefined);
  assert.equal(p.anim,'idle');assert.equal(p.animTimer,0);assert.equal(p.castSkill,undefined);
  p.silenceRemaining=0;
  assert.ok(executeCast(room,p,'E',2800,780));
  updateAbilityRuntime(room,Q.castSeconds);
  assert.equal(enemy.hp,enemy.stats.maxHp);
  assert.equal(enemy.slowRemaining,0);
});


test('Maokai Q blocks Flash and snowball reactivation until the actual impact',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000),enemy=player(room,'vayne','red',3200);
  assert.deepEqual(p.summoners,['flash','snowball']);
  room.handleMessage(p.id,JSON.stringify({type:'cast_summoner',slot:'F',targetX:enemy.x,targetY:enemy.y}));
  updateAbilityRuntime(room,.5);assert.ok(hasSummonerMark(p,enemy.id));
  const x=p.x,y=p.y,cd=p.summonerCooldowns.F;p.aaCooldown=1;
  assert.ok(executeCast(room,p,'Q',3300,780));
  room.handleMessage(p.id,JSON.stringify({type:'cast_summoner',slot:'D',targetX:3500,targetY:y}));
  room.handleMessage(p.id,JSON.stringify({type:'cast_summoner',slot:'F',targetId:enemy.id}));
  assert.deepEqual([p.x,p.y,p.dash,p.summonerCooldowns.D,p.summonerCooldowns.F,p.aaCooldown],[x,y,null,0,cd,1]);
  assert.ok(hasSummonerMark(p,enemy.id));
  updateAbilityRuntime(room,Q.castSeconds);assert.equal(p.aaCooldown,0);
  room.handleMessage(p.id,JSON.stringify({type:'cast_summoner',slot:'F',targetId:enemy.id}));
  assert.ok(p.dash);assert.equal(hasSummonerMark(p,enemy.id),false);
});

test('Maokai Q effective sub-tick hard control and silence cancel without granting AA reset',()=>{
  for(const type of ['stun','knockup','knockback','silence'] as const){
    const room=new GameRoom(),p=player(room,'maokai','blue',3000),enemy=player(room,'vayne','red',3200);
    p.aaCooldown=1.4;assert.ok(executeCast(room,p,'Q',3300,780));
    const hp=enemy.hp;assert.equal(applyCC(room,p,type,DT/10,0,enemy.id),true);
    assert.equal(findZone(room,p,'maokai_q_windup'),undefined,type);
    assert.equal(p.aaCooldown,1.4);assert.equal(p.animTimer,0);
    updateAbilityRuntime(room,Q.castSeconds);assert.equal(enemy.hp,hp,type);
    assert.equal(p.aaCooldown,1.4);
  }
});

test('Maokai Q zero-duration or shield-blocked control does not cancel committed impact',()=>{
  for(const mode of ['zero','shield'] as const){
    const room=new GameRoom(),p=player(room,'maokai','blue',3000),enemy=player(room,'vayne','red',3200);
    p.aaCooldown=1;assert.ok(executeCast(room,p,'Q',3300,780));
    if(mode==='shield')addMagicShield(p,100,1,p.id,true);
    assert.equal(applyCC(room,p,'silence',mode==='shield'?DT/10:0,0,enemy.id),false);
    assert.ok(findZone(room,p,'maokai_q_windup'));assert.equal(p.aaCooldown,1);
    updateAbilityRuntime(room,Q.castSeconds);
    assert.ok(enemy.hp<enemy.stats.maxHp);assert.equal(p.aaCooldown,0);
  }
});

test('three armed Maokai saplings at one point each deal full damage to the same champion',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000),enemy=player(room,'vayne','red',3400);
  for(let i=0;i<3;i++){p.cooldowns.E=0;assert.ok(executeCast(room,p,'E',3100,780));updateAbilityRuntime(room,.8);}
  assert.equal(abilitySnapshot(room,'blue').zones.filter(z=>z.visual==='maokai_e_trap').length,3);
  enemy.x=3100;
  const hp=enemy.hp,expected=E.damage[0]*(1+p.stats.skillAmpPct)*100/(100+enemy.stats.mr);
  updateAbilityRuntime(room,DT);
  assert.ok(Math.abs(hp-enemy.hp-expected*3)<1e-6,'damage='+ (hp-enemy.hp));
  assert.equal(abilitySnapshot(room,'blue').zones.filter(z=>z.visual==='maokai_e_trap').length,0);
});

test('Maokai W lands behind enemies from either side, enabling Q toward allies',()=>{
  for(const sign of [1,-1]){
    const room=new GameRoom(),p=player(room,'maokai',sign===1?'blue':'red',3000),enemy=player(room,'vayne',sign===1?'red':'blue',3000+sign*220);
    const startX=p.x,enemyX=enemy.x;
    assert.ok(executeCast(room,p,'W',enemy.x,enemy.y,enemy.id));
    step(room,.6);
    assert.equal(p.dash,null);assert.ok(enemy.rootRemaining>0);
    assert.ok((p.x-enemy.x)*sign>=p.radius+enemy.radius+W.behindGap-2);
    assert.ok(executeCast(room,p,'Q',startX,p.y));
    updateAbilityRuntime(room,Q.castSeconds);
    assert.ok(enemy.knockback);assert.ok(enemy.knockback.dirX*sign<-.99);
    step(room,.3);assert.ok((enemy.x-enemyX)*sign<0);
  }
});
test('Maokai W reaches contact at bridge edge without moving outside the bridge',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000,BRIDGE_TOP+220);
  const enemy=player(room,'vayne','red',3000,BRIDGE_TOP+22);
  assert.ok(executeCast(room,p,'W',enemy.x,enemy.y,enemy.id));
  step(room,.8);
  assert.equal(p.dash,null);assert.ok(p.y>=BRIDGE_TOP+p.radius-1e-6);
  assert.ok(enemy.rootRemaining>0);
});

test('Maokai W tracks a moving enemy and retains the configured rear gap',()=>{
  const room=new GameRoom(),p=player(room,'maokai','blue',3000),enemy=player(room,'vayne','red',3200);
  assert.ok(executeCast(room,p,'W',enemy.x,enemy.y,enemy.id));
  step(room,.15);enemy.x+=65;enemy.y+=35;
  step(room,.6);
  assert.equal(p.dash,null);assert.ok(enemy.rootRemaining>0);
  assert.ok(p.x-enemy.x>=p.radius+enemy.radius+W.behindGap-2);
  assert.ok(Math.abs(p.y-enemy.y)<2);
});
