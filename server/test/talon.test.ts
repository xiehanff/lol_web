import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats,applyCC,applyDamage} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {DT,LANE_Y,BRIDGE_TOP} from '../src/constants.js';
import {talonKit} from '../src/talonSkills.js';
import {projectileEnds} from '../src/projectileTimeline.js';
import {abilitySnapshot,updateAbilityRuntime} from '../src/heroRuntime.js';
import {buildSkillState} from '../src/roomSnapshots.js';
import {instantArtCast} from '../src/instantArtCast.js';
import {getChampionCatalog,getSkillGeometry} from '../src/champions.js';
import config from '../src/config/talon.json' with {type:'json'};
import type {ChampionId} from '../src/champions.js';
import type {PlayerEntity} from '../src/types.js';

const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
function player(room:GameRoom,id:ChampionId,team:'blue'|'red',x:number,y=LANE_Y){
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const n=room.handleConnect(ws);room.handleMessage(n,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(n)!;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);p.hp=10000;p.mp=p.stats.maxMp;p.x=x;p.y=y;p.critProgress=0;
  return p;
}
function advance(room:GameRoom,seconds:number){for(let i=0;i<Math.ceil(seconds/DT);i++)room.step(DT);}
function until(room:GameRoom,fn:()=>boolean,seconds=3){for(let i=0;i<Math.ceil(seconds/DT);i++){if(fn())return;room.step(DT);}assert.ok(fn(),'timeout');}
function cmd(room:GameRoom,p:PlayerEntity,m:object){room.handleMessage(p.id,JSON.stringify(m));}
function near(a:number,b:number,eps=1e-5){assert.ok(Math.abs(a-b)<eps,`expected ${b}, got ${a}`);}
function awaitQFollow(room:GameRoom,p:PlayerEntity){
  const hit=p.heroState.talonQHitTick,untilTick=p.heroState.talonQRecoveryUntilTick;
  assert.equal(untilTick-hit,Math.ceil(Q.recoverySeconds/DT-1e-9));
  const damage=p.damageDealt;
  while(room.tick<untilTick-1){room.step(DT,false);assert.ok(p.aaWindup<=0);assert.equal(p.damageDealt,damage);}
  room.step(DT,false);assert.equal(room.tick,untilTick);assert.ok(p.aaWindup>0);assert.equal(p.damageDealt,damage);
  until(room,()=>p.damageDealt>damage);
  assert.ok(p.heroState.talonNormalHitTick>untilTick,'AA must retain its own ordinary windup');
}
function physical(t:PlayerEntity,amount:number){return amount*100/(100+t.stats.armor);}
function skillDamage(p:PlayerEntity,t:PlayerEntity,amount:number){return physical(t,amount*(1+p.stats.skillAmpPct));}

test('catalog exposes classic target E, cone W, empower Q and radial R with no wall traversal',()=>{
  assert.equal(getChampionCatalog().talon.name,'泰隆');
  assert.equal(getSkillGeometry('talon','Q')?.kind,'empower');
  assert.equal(getSkillGeometry('talon','W')?.halfAngle,W.coneHalfAngleDeg*Math.PI/180);
  assert.equal(getSkillGeometry('talon','E')?.range,E.range);
  assert.equal(getSkillGeometry('talon','R')?.kind,'area');
});
test('Mercy adds precisely 10% AD to real controlled targets, not attack-speed slow alone',()=>{
  for(const type of ['none','slow','root','stun','knockup','silence','as_slow'] as const){
    const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3060);
    if(type!=='none')applyCC(room,t,type,1,.35,p.id);
    const hp=t.hp;
    room.firePlayerAutoAttack(p,t,false);
    near(hp-t.hp,physical(t,p.stats.ad*(type==='none'||type==='as_slow'?1:1+P.bonusAttackPct)));
  }
});
test('Q instant reset, separate damage and one ordinary attack and exactly three champion bleed ticks; minion gets no bleed',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3060);
  p.aaCooldown=.8;p.aaWindup=.1;p.aaWindupTargetId=t.id;
  cmd(room,p,{type:'cast',skill:'Q'});
  assert.equal(p.aaCooldown,0);assert.equal(p.aaWindup,0);assert.ok(buildSkillState(room,p,'Q').active);
  const damage=p.damageDealt;
  cmd(room,p,{type:'attack',targetId:t.id});room.step(DT,false);
  assert.equal(p.damageDealt-damage,Math.round(physical(t,Q.damage[0]+p.stats.bonusAd*Q.bonusAdRatio)));
  assert.equal(p.aaEmpoweredSnapshot,false);assert.equal(buildSkillState(room,p,'Q').active,undefined);
  awaitQFollow(room,p);cmd(room,p,{type:'stop'});
  const before=p.damageDealt;
  advance(room,Q.bleedDuration+.1);
  const tick=Math.round(skillDamage(p,t,(Q.bleedDamage[0]+p.stats.bonusAd*Q.bleedBonusAdRatio)/3));
  assert.equal(p.damageDealt-before,3*tick);
  room.firePlayerAutoAttack(p,t,false);assert.equal(p.aaEmpoweredSnapshot,false);
  const other=new GameRoom(),a=player(other,'talon','blue',3000);
  other.spawnMinionWave();
  const m=[...other.minions.values()].find(u=>u.team==='red')!;assert.ok(m);m.x=3060;m.y=LANE_Y;
  assert.ok(executeCast(other,a,'Q',m.x,m.y,m.id));cmd(other,a,{type:'stop'});
  const minionHp=m.hp;updateAbilityRuntime(other,Q.bleedDuration+.1);near(m.hp,minionHp);
});
test('Q during AA windup preserves ordinary hit, Q damage and follows only after recovery and normal windup',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3060);
  cmd(room,p,{type:'attack',targetId:t.id});until(room,()=>p.aaWindup>0);
  cmd(room,p,{type:'cast',skill:'Q'});assert.equal(p.aaEmpoweredSnapshot,false);
  const normal=Math.round(physical(t,p.stats.ad)),q=Math.round(physical(t,Q.damage[0]+p.stats.bonusAd*Q.bonusAdRatio));
  until(room,()=>p.damageDealt>0);
  assert.equal(p.damageDealt,normal+q);assert.equal(p.heroState.talonQ,0);
  assert.equal(p.heroState.talonQHitTick,room.tick);assert.equal(p.heroState.talonNormalHitTick,room.tick);
  awaitQFollow(room,p);assert.equal(p.damageDealt,2*normal+q);
});
test('E locks target, blinks behind exactly 20 body gap, silences and resets AA; mark amps only that victim',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),a=player(room,'vi','red',3070),b=player(room,'vi','red',3230);
  p.attackTargetId=a.id;p.aaCooldown=1;p.aaWindup=.1;p.aaWindupTargetId=a.id;
  cmd(room,p,{type:'cast',skill:'E',targetId:b.id,targetX:b.x,targetY:b.y});
  near(p.x-b.x,p.radius+b.radius+E.backGap);near(p.y,b.y);
  assert.equal(p.attackTargetId,b.id);assert.equal(p.aaCooldown,0);assert.equal(p.aaWindup,0);near(b.silenceRemaining,E.silenceDuration);
  const aHp=a.hp,bHp=b.hp;
  applyDamage(room,p,a,100,'physical','aa');applyDamage(room,p,b,100,'physical','aa');
  near(aHp-a.hp,physical(a,100));near(bHp-b.hp,physical(b,100*(1+E.damageAmpPct[0])));
  const rest=b.hp;applyDamage(room,p,b,100,'physical','skill');near(rest-b.hp,skillDamage(p,b,100*(1+E.damageAmpPct[0])));
  room.time+=E.ampDuration+.1;
  const expired=b.hp;applyDamage(room,p,b,100,'physical','aa');near(expired-b.hp,physical(b,100));
});
test('E control immunity prevents silence, still marks; root rejects without spending or reposition',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),b=player(room,'vi','red',3200);
  b.shields.push({source:'other',amount:500,remaining:3,blocksControl:true});
  assert.ok(executeCast(room,p,'E',b.x,b.y,b.id));assert.equal(b.silenceRemaining,0);
  assert.ok(talonKit.modifyOutgoingDamage!(room,p,b,100,'aa','physical')>100);
  p.cooldowns.E=0;applyCC(room,p,'root',1,0,b.id);
  const mp=p.mp,x=p.x;
  assert.equal(executeCast(room,p,'E',b.x,b.y,b.id),false);
  assert.equal(p.mp,mp);assert.equal(p.x,x);
});
test('E cannot land outside bridge or pass a solid structure; reject impossible target side',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000,BRIDGE_TOP+110),b=player(room,'vi','red',3000,BRIDGE_TOP+23);
  const origin={x:p.x,y:p.y};
  const accepted=executeCast(room,p,'E',b.x,b.y,b.id);
  if(accepted){assert.ok(p.y>=BRIDGE_TOP+p.radius);near(Math.hypot(p.x-b.x,p.y-b.y),p.radius+b.radius+E.backGap,.03);}
  else near(p.y,origin.y);
  const tower=[...room.structures.values()].find(t=>t.structureType==='turret'&&t.team==='red')!;
  p.x=tower.x-tower.radius-p.radius-10;p.y=tower.y;
  b.x=tower.x+tower.radius+b.radius+10;b.y=tower.y;
  p.cooldowns.E=0;p.mp=p.stats.maxMp;
  const x=p.x;assert.equal(executeCast(room,p,'E',b.x,b.y,b.id),false);near(p.x,x);
});
test('W real fan projectiles have distinct headings and body plane, one hit per phase, both slow',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3042);
  const hp=t.hp,damage=p.damageDealt;p.aaCooldown=10;
  assert.ok(executeCast(room,p,'W',3300,LANE_Y));
  let out=abilitySnapshot(room,'blue').projectiles.filter(x=>x.visual==='talon_w_out');
  assert.equal(out.length,W.bladeCount);assert.ok(out.every(x=>x.visualHeight===40));
  assert.equal(new Set(out.map(x=>x.launch?.facing)).size,W.bladeCount);
  advance(room,.18);
  assert.equal(p.damageDealt-damage,Math.round(skillDamage(p,t,W.outDamage[0]+p.stats.bonusAd*W.outBonusAdRatio)));
  assert.ok(t.slowRemaining>1.5);assert.ok(t.hp<hp);
  // Stop automatic chase without changing the authoritative blade paths.
  cmd(room,p,{type:'stop'});
  until(room,()=>abilitySnapshot(room,'blue').projectiles.filter(z=>z.visual==='talon_w_return').length===W.bladeCount);
  const back=abilitySnapshot(room,'blue').projectiles.filter(z=>z.visual==='talon_w_return');
  const ends=projectileEnds(room).filter(z=>z.visual==='talon_w_out');
  assert.equal(ends.length,W.bladeCount);assert.equal(back.length,W.bladeCount);
  for(const shot of back){
    const endpoint=ends.find(e=>e.id===shot.previousProjectileId)!;assert.ok(endpoint);
    assert.equal(shot.launch?.tick,endpoint.endedAtTick);
    near(shot.launch!.x,endpoint.x);near(shot.launch!.y,endpoint.y);
    assert.equal(shot.parkedBladeId,undefined);assert.equal(shot.visualHeight,40);
  }
  assert.equal(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='talon_w_blade'),false);
  advance(room,.6);
  assert.equal(p.damageDealt-damage,Math.round(skillDamage(p,t,W.outDamage[0]+p.stats.bonusAd*W.outBonusAdRatio))+Math.round(skillDamage(p,t,W.returnDamage[0]+p.stats.bonusAd*W.returnBonusAdRatio)));
  assert.ok(t.slowRemaining>0);
});
test('W return chases current caster rather than old release point and manual order is not overridden',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3180,LANE_Y+170);
  assert.ok(executeCast(room,p,'W',3300,LANE_Y));
  advance(room,.34);
  const before=t.hp;
  assert.equal(p.damageDealt,0);
  p.x=3000;p.y=LANE_Y+300;
  cmd(room,p,{type:'move',x:2800,y:p.y});
  advance(room,.9);
  assert.ok(t.hp<before,'return intersects opponent absent from the outgoing fan');
  assert.equal(p.attackTargetId,null);assert.ok(p.x<3000);
});
test('R ring stays invisible despite old AA or passive out hit, recast and return damage each exactly once',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3042);
  cmd(room,p,{type:'attack',targetId:t.id});
  const baseMs=p.stats.ms,damage=p.damageDealt;
  assert.ok(executeCast(room,p,'R'));
  assert.equal(p.attackTargetId,null);assert.ok(p.invisibleRemaining>0);
  near(p.stats.ms,baseMs*(1+R.moveSpeedPct));
  assert.equal(room.isEnemyVisibleToTeam(p,'red'),false);
  assert.equal(abilitySnapshot(room,'blue').projectiles.filter(x=>x.visual==='talon_r_out').length,R.bladeCount);
  assert.equal(executeCast(room,p,'R'),false);
  advance(room,.46);
  near(p.damageDealt-damage,Math.round(skillDamage(p,t,R.damage[0]+p.stats.bonusAd*R.bonusAdRatio)));
  assert.ok(p.invisibleRemaining>0);assert.equal(p.attackTargetId,null);
  assert.ok(abilitySnapshot(room,'blue').zones.filter(z=>z.visual==='talon_r_blade').every(z=>Number.isFinite(z.angle)&&z.visualHeight===40));
  assert.equal(buildSkillState(room,p,'R').cd,0);
  assert.ok(executeCast(room,p,'R'));assert.equal(p.invisibleRemaining,0);near(p.stats.ms,baseMs);
  cmd(room,p,{type:'stop'});advance(room,.55);
  near(p.damageDealt-damage,2*Math.round(skillDamage(p,t,R.damage[0]+p.stats.bonusAd*R.bonusAdRatio)));
  assert.equal(abilitySnapshot(room,'blue').projectiles.some(x=>x.visual.startsWith('talon_r')),false);
});
test('R early attack or new offensive cast recalls in-flight blades; failed spell does not',()=>{
  for(const reason of ['attack','Q','timeout'] as const){
    const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3055);
    assert.ok(executeCast(room,p,'R'));
    p.cooldowns.W=10;assert.equal(executeCast(room,p,'W',3300,LANE_Y),false);assert.ok(p.invisibleRemaining>0);
    if(reason==='attack'){cmd(room,p,{type:'attack',targetId:t.id});until(room,()=>p.invisibleRemaining===0);}
    if(reason==='Q'){assert.ok(executeCast(room,p,'Q'));assert.equal(p.invisibleRemaining,0);}
    if(reason==='timeout'){advance(room,R.duration+.03);assert.equal(p.invisibleRemaining,0);}
    advance(room,.9);
    assert.equal(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='talon_r_blade'),false);
    assert.equal(abilitySnapshot(room,'blue').projectiles.some(x=>x.visual.startsWith('talon_r')),false);
  }
});
test('death cancels active ring/parked blades and E mark; delayed follow never overrides newer stop',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3210);
  assert.ok(executeCast(room,p,'E',t.x,t.y,t.id));assert.ok(executeCast(room,p,'R'));
  advance(room,.45);
  cmd(room,p,{type:'stop'});assert.ok(executeCast(room,p,'R'));
  applyDamage(room,t,p,50000,'true','skill');assert.equal(p.alive,false);
  advance(room,.3);
  assert.equal(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='talon_r_blade'),false);
  assert.equal(abilitySnapshot(room,'blue').projectiles.some(x=>x.visual.startsWith('talon_r')),false);
  assert.equal(p.invisibleRemaining,0);assert.equal(p.attackTargetId,null);
  assert.equal(talonKit.modifyOutgoingDamage!(room,p,t,100,'aa','physical'),100);
});
test('Braum can intercept W and R outward blades before an ally along the same collision ray',()=>{
  for(const skill of ['W','R'] as const){
    const room=new GameRoom(),p=player(room,'talon','blue',3000),braum=player(room,'braum','red',3130),rear=player(room,'vi','red',3280);
    assert.ok(executeCast(room,braum,'E',2900,LANE_Y));const hp=rear.hp;
    assert.ok(executeCast(room,p,skill,3300,LANE_Y));
    updateAbilityRuntime(room,.5);
    near(rear.hp,hp);assert.ok(room.effects.some(e=>e.visual==='braum_e'));
    assert.equal(braum.heroState.braumEFirst,0);
  }
});
test('R invisible Talon remains vulnerable to area damage and cannot receive automatic AA follow during stealth',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),enemy=player(room,'vi','red',3100);
  assert.ok(executeCast(room,p,'R'));const hp=p.hp;
  const damage=applyDamage(room,enemy,p,100,'magic','skill');
  assert.ok(damage>0&&p.hp<hp);advance(room,.4);assert.ok(p.invisibleRemaining>0);assert.equal(p.attackTargetId,null);
});
test('old bleed cannot affect a player after death and reset, and old mark never boosts the new life',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),enemy=player(room,'vi','red',3160);
  assert.ok(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id));assert.ok(executeCast(room,p,'Q'));until(room,()=>p.heroState.talonQ===0);cmd(room,p,{type:'stop'});
  applyDamage(room,p,enemy,50000,'true','skill');assert.equal(enemy.alive,false);
  // GameRoom death replaces heroState; the same ID can later respawn.
  enemy.alive=true;enemy.hp=enemy.stats.maxHp;const hp=enemy.hp;
  updateAbilityRuntime(room,Q.bleedDuration+.1);near(enemy.hp,hp);
  near(talonKit.modifyOutgoingDamage!(room,p,enemy,100,'skill','physical'),100);
});
test('R successful offensive summoners recall without allowing invalid throws or wrong marks to consume stealth',()=>{
  for(const spell of ['snowball','exhaust'] as const){
    const room=new GameRoom(),p=player(room,'talon','blue',3000),enemy=player(room,'vi','red',3170);
    p.summoners=['flash',spell];
    assert.ok(executeCast(room,p,'R'));
    cmd(room,p,spell==='snowball'?{type:'cast_summoner',slot:'F',targetX:p.x,targetY:p.y}:{type:'cast_summoner',slot:'F',targetId:p.id});
    assert.ok(p.invisibleRemaining>0);assert.equal(p.summonerCooldowns.F,0);
    cmd(room,p,{type:'cast_summoner',slot:'F',targetX:enemy.x,targetY:enemy.y,targetId:enemy.id});
    assert.equal(p.invisibleRemaining,0);assert.ok(p.summonerCooldowns.F>0);
    if(spell==='snowball')until(room,()=>p.summonerTargets.F===enemy.id);
    else assert.ok(enemy.exhaust&&enemy.exhaust.remaining>0);
    advance(room,.8);assert.equal(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='talon_r_blade'),false);
  }
});
test('snowball mark reactivation after R recalls, while flash, ghost and barrier preserve stealth',()=>{
  {
    const room=new GameRoom(),p=player(room,'talon','blue',3000),enemy=player(room,'vi','red',3200);
    p.summoners=['flash','snowball'];
    cmd(room,p,{type:'cast_summoner',slot:'F',targetX:enemy.x,targetY:enemy.y});
    until(room,()=>p.summonerTargets.F===enemy.id);
    assert.ok(executeCast(room,p,'R'));
    cmd(room,p,{type:'cast_summoner',slot:'F',targetId:p.id});
    assert.ok(p.invisibleRemaining>0);
    cmd(room,p,{type:'cast_summoner',slot:'F',targetId:enemy.id});
    assert.equal(p.invisibleRemaining,0);assert.equal(p.dash?.targetId,enemy.id);
  }
  for(const spell of ['flash','ghost','barrier'] as const){
    const room=new GameRoom(),p=player(room,'talon','blue',3000);
    p.summoners=[spell,'snowball'];assert.ok(executeCast(room,p,'R'));
    cmd(room,p,{type:'cast_summoner',slot:'D',targetX:3200,targetY:LANE_Y});
    assert.ok(p.summonerCooldowns.D>0,spell);assert.ok(p.invisibleRemaining>0,spell);
    assert.ok(buildSkillState(room,p,'R').active,spell);
  }
});

test('Talon E art cue survives immediate AA windup, with no extra attack or movement lock',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),enemy=player(room,'vi','red',3200);
  p.aaCooldown=1;assert.ok(executeCast(room,p,'E',enemy.x,enemy.y,enemy.id));
  assert.equal(p.aaCooldown,0);assert.equal(instantArtCast(p,room.time)?.skill,'E');
  room.step(DT);
  assert.equal(p.anim,'attack');assert.ok(p.aaWindup>0);assert.ok(p.aaCooldown>0);
  assert.equal(instantArtCast(p,room.time)?.skill,'E');
  room.time+=.27;assert.equal(instantArtCast(p,room.time),undefined);
});
test('Talon W and R retain independent cast-art cue while releasing blades immediately',()=>{
  for(const key of ['W','R'] as const){
    const room=new GameRoom(),p=player(room,'talon','blue',3000);
    assert.ok(executeCast(room,p,key,3300,LANE_Y));
    assert.equal(instantArtCast(p,room.time)?.skill,key);
    assert.equal(abilitySnapshot(room,'blue').projectiles.filter(s=>s.visual==='talon_'+key.toLowerCase()+'_out').length,key==='W'?5:12);
  }
});

test('R parked blade identity survives enemy launch redaction and uniquely links each recall',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000);
  assert.ok(executeCast(room,p,'R',3300,LANE_Y));advance(room,.5);
  const parked=abilitySnapshot(room,'red').zones.filter(z=>z.visual==='talon_r_blade');
  assert.equal(parked.length,R.bladeCount);
  assert.ok(executeCast(room,p,'R'));
  const returns=abilitySnapshot(room,'red').projectiles.filter(s=>s.visual==='talon_r_return');
  assert.equal(returns.length,parked.length);
  assert.deepEqual(new Set(returns.map(s=>s.parkedBladeId)),new Set(parked.map(z=>z.id)));
  assert.ok(returns.every(s=>s.launch===undefined),'hidden launch metadata remains redacted');
});
test('early hidden R recall and W immediate return identify each public outward blade without revealing launch',()=>{
  for(const skill of ['W','R'] as const){
    const room=new GameRoom(),p=player(room,'talon','blue',3000);p.invisibleRemaining=2;
    assert.ok(executeCast(room,p,skill,3300,LANE_Y));advance(room,.08);
    const prefix='talon_'+skill.toLowerCase(),out=abilitySnapshot(room,'red').projectiles.filter(s=>s.visual===prefix+'_out');
    assert.ok(out.every(s=>s.launch===undefined));
    if(skill==='R')assert.ok(executeCast(room,p,'Q')); // forced recall before arrival
    until(room,()=>abilitySnapshot(room,'red').projectiles.filter(s=>s.visual===prefix+'_return').length===out.length);
    const returns=abilitySnapshot(room,'red').projectiles.filter(s=>s.visual===prefix+'_return');
    assert.deepEqual(new Set(returns.map(s=>s.previousProjectileId)),new Set(out.map(z=>z.id)));
    assert.ok(returns.every(s=>s.launch===undefined&&s.parkedBladeId===undefined));
  }
});

test('real AA→Q→AA preserves independent Q damage, configured recovery and ordinary windup',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3060);
  const normal=Math.round(physical(t,p.stats.ad)),q=Math.round(physical(t,Q.damage[0]+p.stats.bonusAd*Q.bonusAdRatio));
  cmd(room,p,{type:'attack',targetId:t.id});until(room,()=>p.damageDealt>0);
  assert.equal(p.damageDealt,normal);assert.ok(p.aaCooldown>.8);
  cmd(room,p,{type:'cast',skill:'Q'});
  assert.equal(p.aaCooldown,0);assert.equal(p.attackTargetId,t.id);
  assert.equal(p.damageDealt,normal+q);
  awaitQFollow(room,p);
  assert.equal(p.damageDealt,2*normal+q);
  assert.ok(p.aaCooldown>0);
  const damage=p.damageDealt;advance(room,.25);assert.equal(p.damageDealt,damage,'Q grants only one reset');
});
test('Q pressed during final windup ticks retains ordinary AA then Q recovery before the next AA',()=>{
  for(const remaining of [DT,2*DT]){
    const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3060);
    const normal=Math.round(physical(t,p.stats.ad)),q=Math.round(physical(t,Q.damage[0]+p.stats.bonusAd*Q.bonusAdRatio));
    cmd(room,p,{type:'attack',targetId:t.id});until(room,()=>p.aaWindup>0&&p.aaWindup<=remaining+1e-6);
    assert.equal(p.damageDealt,0);cmd(room,p,{type:'cast',skill:'Q'});
    assert.ok(p.aaWindup>0);assert.equal(p.aaCooldown,0);
    until(room,()=>p.damageDealt>0);assert.equal(p.damageDealt,normal+q);
    awaitQFollow(room,p);assert.equal(p.damageDealt,2*normal+q);
  }
});
test('Q without target, stop, move, or an escaping target never attacks phantom target or consumes an uncompleted swing',()=>{
  for(const input of ['none','stop','move','escape'] as const){
    const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3060);
    if(input!=='none'){
      cmd(room,p,{type:'attack',targetId:t.id});
      until(room,()=>p.aaWindup>0&&p.aaWindup<=2*DT);
    }
    cmd(room,p,{type:'cast',skill:'Q'});
    if(input==='stop')cmd(room,p,{type:'stop'});
    else if(input==='move')cmd(room,p,{type:'move',x:2700,y:LANE_Y});
    else if(input==='escape')t.x=3650;
    advance(room,.3);assert.equal(p.damageDealt,0,input);assert.ok(p.heroState.talonQ>0,input);
  }
});
test('E→ordinary AA→Q immediate follow hits the locked enemy without clicking a second time',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),a=player(room,'vi','red',3060),b=player(room,'vi','red',3200);
  cmd(room,p,{type:'attack',targetId:a.id});until(room,()=>p.damageDealt>0);
  cmd(room,p,{type:'cast',skill:'E',targetId:b.id,targetX:b.x,targetY:b.y});
  assert.equal(p.attackTargetId,b.id);const hp=b.hp,afterA=a.hp;
  until(room,()=>b.hp<hp);const first=room.tick,afterB=b.hp;
  cmd(room,p,{type:'cast',skill:'Q'});until(room,()=>p.heroState.talonQ===0);
  assert.ok(room.tick-first<=3);assert.ok(b.hp<afterB);assert.ok(a.hp>=afterA);
});
test('blood only accompanies real health damage; Q ready and slash are independent and E causes no blood',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3060);
  assert.ok(executeCast(room,p,'Q'));
  assert.ok(room.effects.some(e=>e.visual==='talon_q_ready'&&e.x===p.x&&e.y===p.y));
  assert.equal(room.effects.filter(e=>e.visual==='talon_blood').length,0);
  cmd(room,p,{type:'attack',targetId:t.id});room.step(DT,false);cmd(room,p,{type:'stop'});
  const hit=room.effects.find(e=>e.visual==='talon_q')!;
  assert.ok(hit);near(hit.angle!,0);near(hit.x2!,p.x);near(hit.y2!,p.y);
  assert.equal(room.effects.filter(e=>e.visual==='talon_blood').length,1);
  updateAbilityRuntime(room,Q.bleedDuration+.01);
  const blood=room.effects.filter(e=>e.visual==='talon_blood');
  assert.equal(blood.length,4);assert.ok(blood.slice(1).every(e=>e.radius<blood[0].radius));
  const other=new GameRoom(),a=player(other,'talon','blue',3000),shielded=player(other,'vi','red',3060);
  shielded.shields.push({source:'other',amount:10000,remaining:8});
  assert.ok(executeCast(other,a,'E',shielded.x,shielded.y,shielded.id));
  assert.equal(other.effects.some(e=>e.visual==='talon_blood'),false);
  assert.ok(executeCast(other,a,'Q'));until(other,()=>a.heroState.talonQ===0);cmd(other,a,{type:'stop'});
  updateAbilityRuntime(other,Q.bleedDuration+.01);
  assert.equal(other.effects.some(e=>e.visual==='talon_blood'),false);
});
test('W and R blood count matches health-damaging stages, not knife count or blocked miss',()=>{
  for(const skill of ['W','R'] as const){
    const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3042);
    p.aaCooldown=10;assert.ok(executeCast(room,p,skill,3300,LANE_Y));
    for(let i=0;i<15;i++)room.step(DT,false);
    const out=room.effects.filter(e=>e.visual==='talon_blood');assert.equal(out.length,1,skill);
    if(skill==='R')assert.ok(executeCast(room,p,'R'));
    cmd(room,p,{type:'stop'});for(let i=0;i<15;i++)room.step(DT,false);
    assert.equal(room.effects.filter(e=>e.visual==='talon_blood').length,2,skill);
    const safe=new GameRoom(),q=player(safe,'talon','blue',3000),shielded=player(safe,'vi','red',3042);
    shielded.shields.push({source:'other',amount:10000,remaining:10});q.aaCooldown=10;
    assert.ok(executeCast(safe,q,skill,3300,LANE_Y));
    for(let i=0;i<15;i++)safe.step(DT,false);
    if(skill==='R')assert.ok(executeCast(safe,q,'R'));
    for(let i=0;i<15;i++)safe.step(DT,false);
    assert.equal(safe.effects.some(e=>e.visual==='talon_blood'),false,skill);
  }
});

test('instant Q still applies the original bleed when its initial hit is shielded',()=>{
  const room=new GameRoom(),p=player(room,'talon','blue',3000),t=player(room,'vi','red',3060);
  t.shields.push({source:'other',amount:10000,remaining:8});const hp=t.hp;
  assert.ok(executeCast(room,p,'Q',t.x,t.y,t.id));assert.equal(t.hp,hp);
  assert.equal(room.effects.filter(e=>e.visual==='talon_blood').length,0);
  t.shields=[];updateAbilityRuntime(room,Q.bleedInterval+.01);
  assert.ok(t.hp<hp);assert.equal(room.effects.filter(e=>e.visual==='talon_blood').length,1);
});
