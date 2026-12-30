import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage,computeStats} from '../src/combat.js';
import {executeCast,updatePlayerDash} from '../src/skills.js';
import {abilitySnapshot,updateAbilityRuntime} from '../src/heroRuntime.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {akaliKit} from '../src/akaliSkills.js';
import {DT,LANE_Y} from '../src/constants.js';
import type {ChampionId} from '../src/champions.js';
import config from '../src/config/akali.json' with {type:'json'};
const P=config.skills.P.params,Q=config.skills.Q.params,W=config.skills.W.params;
const E=config.skills.E.params,R=config.skills.R.params;
function player(room:GameRoom,championId:ChampionId,team:'blue'|'red',x:number,y=LANE_Y){
  const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;assert.equal(p.championId,championId);
  p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);
  p.hp=1000;p.mp=p.stats.maxMp;return p;
}
function drainDash(room:GameRoom,p:ReturnType<typeof player>){for(let i=0;i<90&&p.dash;i++)updatePlayerDash(room,p,DT);assert.equal(p.dash,null);}
function near(a:number,b:number){assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);}

test('Akali Q edge slows and creates a 215-radius ring to exit; far E1 arms passive immediately',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3170);
  const off=player(room,'vayne','red',3000,LANE_Y+160);
  assert.equal(P.ringRadius,215);
  assert.equal(p.stats.maxMp,config.baseStats.mp);p.level=18;computeStats(p,room);assert.equal(p.stats.maxMp,config.baseStats.mp);
  assert.ok(executeCast(room,p,'Q',3200,LANE_Y));assert.equal(p.mp,p.stats.maxMp-Q.mana[0]);
  assert.ok(target.hp<1000);assert.equal(off.hp,1000);assert.equal(target.slowPct,Q.slowPct);
  assert.equal(akaliKit.passive!(p).active,false);
  const ringZone=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='akali_ring')!;
  assert.ok(ringZone);near(ringZone.x,target.x);near(ringZone.radius,P.ringRadius);
  // Stepping just past the 215-radius edge immediately empowers and updates range.
  p.x=target.x-P.ringRadius-1;akaliKit.tick!(room,p,DT);
  assert.equal(akaliKit.passive!(p).active,true);
  assert.equal(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='akali_ring'),false);
  assert.ok(room.effects.some(e=>e.visual==='akali_p_ready'));
  assert.equal(p.stats.range,config.basicAttack.range+P.bonusRange);
  const raw=P.damage+(p.level-1)*P.damagePerLevel+p.stats.bonusAd*P.bonusAdRatio;
  near(akaliKit.passive!(p).bonusDamage!,raw);
  target.stats.armor=0;target.stats.mr=0;const hp=target.hp;p.stats.critChancePct=0;
  room.firePlayerAutoAttack(p,target,false);
  near(hp-target.hp,p.stats.ad+raw);
  assert.ok(room.effects.some(e=>e.visual==='akali_p_hit'));
  assert.equal(akaliKit.passive!(p).active,false);assert.equal(p.stats.range,config.basicAttack.range);
  // A ranged E1 hit already outside 215 arms passive immediately without spawning a ring.
  p.x=2800;target.x=3170;target.hp=1000;
  assert.ok(executeCast(room,p,'E',target.x,target.y));drainDash(room,p);updateAbilityRuntime(room,1);
  assert.equal(akaliKit.passive!(p).active,true);
  assert.equal(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='akali_ring'),false);
  assert.equal(p.stats.range,config.basicAttack.range+P.bonusRange);
});
test('Akali close Q marks target centre; walking out and returning really empowers the next AA',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3060);
  target.hp=target.stats.maxHp;
  assert.ok(executeCast(room,p,'Q',target.x,target.y));
  const mark=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='akali_ring')!;
  assert.ok(mark);near(mark.x,target.x);near(mark.y,target.y);
  assert.equal(akaliKit.passive!(p).stacks,1);
  const originalSpeed=p.stats.ms;
  room.handleMessage(p.id,JSON.stringify({type:'move',x:2700,y:p.y}));
  for(let i=0;i<60&&!akaliKit.passive!(p).active;i++)room.step(DT,false);
  assert.ok(akaliKit.passive!(p).active);assert.equal(p.stats.range,config.basicAttack.range+P.bonusRange);
  assert.ok(p.stats.ms>originalSpeed);assert.ok(Math.hypot(p.x-mark.x,p.y-mark.y)>=P.ringRadius);
  assert.ok(!abilitySnapshot(room,'blue').zones.some(z=>z.visual==='akali_ring'));
  const hp=target.hp;
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:target.id}));
  for(let i=0;i<90&&!room.effects.some(e=>e.visual==='akali_p_hit');i++)room.step(DT,false);
  assert.ok(room.effects.some(e=>e.visual==='akali_p_hit'));assert.ok(room.effects.some(e=>e.text?.startsWith('潜龙印 +')));
  assert.ok(target.hp<hp);assert.equal(akaliKit.passive!(p).active,false);assert.equal(p.stats.range,config.basicAttack.range);
});
test('Akali move-speed outside cue applies on outward move or chase; no stack after expiry or minion hit',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3060);
  const farEnemy=player(room,'ashe','red',2600);
  assert.ok(executeCast(room,p,'Q',target.x,target.y));
  const initial=p.stats.ms;
  p.moveTarget={x:2700,y:p.y};computeStats(p,room);near(p.stats.ms,initial*(1+P.moveSpeedPct));
  p.moveTarget={x:3060,y:p.y};computeStats(p,room);near(p.stats.ms,initial);
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:farEnemy.id}));
  room.step(DT,false);near(p.stats.ms,initial*(1+P.moveSpeedPct));
  p.attackTargetId=null;p.moveTarget=null;
  akaliKit.tick!(room,p,P.ringDuration+.01);assert.equal(akaliKit.passive!(p).stacks,0);
  assert.ok(!abilitySnapshot(room,'blue').zones.some(z=>z.visual==='akali_ring'));
  target.x=3800;farEnemy.x=3800;p.cooldowns.Q=0;p.mp=p.stats.maxMp;
  spawnMinionWave(room);const minion=[...room.minions.values()].find(m=>m.team==='red')!;
  minion.x=p.x+90;minion.y=p.y;const hp=minion.hp;
  assert.ok(executeCast(room,p,'Q',minion.x,minion.y));assert.ok(minion.hp<hp);
  assert.equal(akaliKit.passive!(p).stacks,0);
});
test('Akali W grants energy, hides only in smoke, attack and ability reveal briefly, untargeted damage remains',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000),enemy=player(room,'vayne','red',3050);
  p.mp=60;assert.ok(executeCast(room,p,'W'));
  assert.equal(p.mp,Math.min(p.stats.maxMp,60+W.energyRestore));assert.equal(room.isEnemyVisibleToTeam(p,'red'),false);
  assert.ok(abilitySnapshot(room,'red').zones.some(z=>z.visual==='akali_smoke'));
  room.handleMessage(enemy.id,JSON.stringify({type:'attack',targetId:p.id}));assert.equal(enemy.attackTargetId,null);
  assert.ok(applyDamage(room,enemy,p,25,'true','skill')>0);
  room.firePlayerAutoAttack(p,enemy,false);assert.equal(room.isEnemyVisibleToTeam(p,'red'),true);
  akaliKit.tick!(room,p,W.revealDuration-.01);assert.equal(room.isEnemyVisibleToTeam(p,'red'),true);
  akaliKit.tick!(room,p,.02);assert.equal(room.isEnemyVisibleToTeam(p,'red'),false);
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y));assert.equal(room.isEnemyVisibleToTeam(p,'red'),true);
  akaliKit.tick!(room,p,W.revealDuration+.01);assert.equal(room.isEnemyVisibleToTeam(p,'red'),false);
  p.x+=W.radius+1;akaliKit.tick!(room,p,.01);assert.equal(room.isEnemyVisibleToTeam(p,'red'),true);
});
test('Akali W cannot hide from enemy tower true sight; expiry clears stealth',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000);
  const turret=room.structures.get('red_turret')!;p.x=turret.x-turret.radius-p.radius-20;p.y=turret.y;
  assert.ok(executeCast(room,p,'W'));assert.equal(p.invisibleRemaining,0);
  p.x=3000;p.cooldowns.W=0;assert.ok(executeCast(room,p,'W'));assert.ok(p.invisibleRemaining>0);
  akaliKit.tick!(room,p,W.duration[0]+.01);assert.equal(p.invisibleRemaining,0);
});
test('Akali E backflips, marks first collision only, recast follows the mark and expires',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3210);
  const behind=player(room,'vi','red',3290);target.hp=1000;
  assert.ok(executeCast(room,p,'E',3400,LANE_Y));drainDash(room,p);near(p.x,3000-E.backflipRange);
  updateAbilityRuntime(room,1);assert.equal(p.heroTarget,target.id);assert.ok(target.hp<1000);assert.equal(behind.hp,1000);
  assert.equal(akaliKit.skillState!(p,'E').markedCast?.targetId,target.id);
  const hp=target.hp;assert.ok(executeCast(room,p,'E',0,0,behind.id));drainDash(room,p);
  assert.equal(p.heroTarget,undefined);assert.ok(target.hp<hp);assert.ok(p.x>3000);
  assert.equal(executeCast(room,p,'E',3400,LANE_Y),false);
});
test('Akali R1 targets champions, recast delay enforced; R2 actual sweep scales by missing health',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3210);
  assert.equal(executeCast(room,p,'R',target.x,target.y),false);
  assert.ok(executeCast(room,p,'R',target.x,target.y,target.id));drainDash(room,p);
  assert.ok(target.hp<1000);assert.equal(executeCast(room,p,'R',p.x+R.recastRange,p.y),false);
  akaliKit.tick!(room,p,R.recastDelay+.01);
  target.x=p.x+70;target.stats.mr=0;target.hp=target.stats.maxHp;
  const low=player(room,'vi','red',p.x+170);low.stats.mr=0;low.hp=low.stats.maxHp*.3;
  const hiHp=target.hp,lowHp=low.hp;
  assert.ok(executeCast(room,p,'R',p.x+R.recastRange,p.y));drainDash(room,p);
  assert.ok(hiHp-target.hp>0);assert.ok(lowHp-low.hp>hiHp-target.hp);
  assert.equal(akaliKit.skillState!(p,'R').active,undefined);
});

test('Akali valid Q resets AA cooldown, preserves passive, and AA-Q-AA follows through actual player updates',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3060);
  target.hp=target.stats.maxHp;room.minions.clear();
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:target.id}));
  const initialHp=target.hp;
  for(let i=0;i<20&&target.hp>=initialHp;i++)room.step(DT);
  assert.ok(target.hp<initialHp);assert.ok(p.aaCooldown>Q.castSeconds+.2);
  room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'Q',targetX:target.x,targetY:target.y}));
  assert.equal(p.aaCooldown,0);assert.equal(p.aaWindup,0);assert.equal(p.anim,'cast');
  const hpAfterQ=target.hp;assert.ok(hpAfterQ<initialHp);
  for(let i=0;i<20&&target.hp>=hpAfterQ;i++)room.step(DT);
  assert.ok(target.hp<hpAfterQ);assert.ok(p.aaCooldown>0);
  const cd=p.aaCooldown;room.step(DT);near(p.aaCooldown,cd-DT);
  assert.equal(akaliKit.passive!(p).stacks,1);
});

test('Akali Q reset only follows valid cast and does not consume empowered P',()=>{
  for(const reason of ['success','cooldown','energy','stun','silence'] as const){
    const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3070);
    if(reason==='cooldown')p.cooldowns.Q=1;
    if(reason==='energy')p.mp=0;
    if(reason==='stun')p.ccHardRemaining=1;
    if(reason==='silence')p.silenceRemaining=1;
    p.aaCooldown=1;p.aaWindup=.1;p.aaWindupTargetId=target.id;p.heroState.akaliP=P.empowerDuration;
    const ok=executeCast(room,p,'Q',target.x,target.y);
    assert.equal(ok,reason==='success');assert.equal(p.aaCooldown,ok?0:1);
    assert.equal(p.aaWindup,ok?0:.1);assert.equal(akaliKit.passive!(p).active,true);
  }
});

test('Akali E +50% both cast and marked recast distance, actual width/ranges valid; backflip unchanged',()=>{
  near(E.range,345*1.5);near(E.recastRange,620*1.5);assert.equal(E.backflipRange,110);
  for(const hit of [true,false]){
    const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3470);
    if(!hit)target.x=p.x+E.range+target.radius+E.corridorRadius+1;
    const hp=target.hp;
    room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'E',targetX:3800,targetY:LANE_Y}));
    assert.equal(room.buildSkillState(p,'E').geometry?.range,E.range);
    drainDash(room,p);near(p.x,3000-E.backflipRange);
    updateAbilityRuntime(room,1);assert.equal(target.hp<hp,hit);
    if(hit){
      assert.deepEqual(room.buildSkillState(p,'E').markedCast,{targetId:target.id,range:E.recastRange});
      assert.equal(room.buildSkillState(p,'E').geometry?.range,E.recastRange);
      target.x=p.x+E.recastRange+target.radius+1;
      assert.equal(executeCast(room,p,'E',target.x,target.y,target.id),false);assert.equal(p.dash,null);
      target.x=p.x+850;const hp2=target.hp;
      room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'E',targetX:target.x,targetY:target.y,targetId:target.id}));
      assert.ok(p.dash);drainDash(room,p);assert.ok(target.hp<hp2);near(p.x,target.x-target.radius-p.radius);
    }else assert.equal(p.heroTarget,undefined);
  }
});

test('Akali E1 increased 20% and E2 receives another 20% at all ranks and actual magic damage agrees',()=>{
  const first=[40,60,80,100,120],second=[75,110,145,180,215];
  near(E.bonusAdRatio,.35*1.2);near(E.recastBonusAdRatio,.65*1.2*1.2);
  for(let rank=1;rank<=5;rank++){
    near(E.damage[rank-1],first[rank-1]*1.2);near(E.recastDamage[rank-1],second[rank-1]*1.2*1.2);
    const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3470);
    p.level=18;p.ranks.E=rank;p.kills=3;computeStats(p,room);target.stats.mr=0;target.hp=10000;
    const amount1=(first[rank-1]+p.stats.bonusAd*.35)*1.2*(1+p.stats.skillAmpPct);
    const amount2=(second[rank-1]+p.stats.bonusAd*.65)*1.2*1.2*(1+p.stats.skillAmpPct);
    assert.ok(executeCast(room,p,'E',3800,LANE_Y));drainDash(room,p);updateAbilityRuntime(room,1);
    near(10000-target.hp,amount1);
    assert.ok(executeCast(room,p,'E',target.x,target.y,target.id));drainDash(room,p);
    near(10000-target.hp,amount1+amount2);
  }
});

test('Akali R1 accepts expanded target range and physically crosses locked hero, passing other colliders without damage',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3280);
  const other=player(room,'vi','red',3110);room.minions.clear();
  near(R.range,250*1.1);near(R.recastRange,290*1.1);
  const oldRange=250+target.radius;assert.ok(target.x-p.x>oldRange);
  assert.equal(room.buildSkillState(p,'R').geometry?.range,R.range);
  room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'R',castPhase:'akali_r1',targetId:target.id,targetX:target.x,targetY:target.y}));
  assert.ok(p.dash);assert.equal(p.dash?.targetId,undefined);
  const hp=target.hp;
  drainDash(room,p);near(p.x,target.x+target.radius+p.radius+R.passThroughMargin);
  assert.ok(target.hp<hp);assert.equal(other.hp,1000);
  const expected=(R.damage[0]+p.stats.bonusAd*R.bonusAdRatio)*100/(100+target.stats.armor)*(1+p.stats.skillAmpPct);
  near(hp-target.hp,expected);
});

test('Akali R1 deals real contact damage once, misses an evasive target, and crosses exact overlap safely',()=>{
  for(const variant of ['move-away','move-after-contact','overlap'] as const){
    const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',variant==='overlap'?3000:3220);
    p.facing=0;
    assert.ok(executeCast(room,p,'R',target.x,target.y,target.id));
    if(variant==='move-away'){
      target.y+=150;drainDash(room,p);assert.equal(target.hp,1000);
    }else if(variant==='move-after-contact'){
      for(let i=0;i<90&&p.dash&&target.hp===1000;i++)updatePlayerDash(room,p,DT);
      assert.ok(target.hp<1000&&p.dash!==null);const hp=target.hp;
      target.y+=190;drainDash(room,p);assert.equal(target.hp,hp);
    }else{
      drainDash(room,p);near(p.x,3000+p.radius+target.radius+R.passThroughMargin);assert.ok(target.hp<1000);
    }
  }
});

test('Akali R1 terrain clips actual movement, cannot hit locked hero behind solid enemy tower',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'vayne','red',3220);
  const tower=room.structures.get('red_turret')!;
  p.x=tower.x-tower.radius-p.radius-8;p.y=tower.y;
  target.x=tower.x+tower.radius+target.radius+8;target.y=tower.y;
  assert.ok(Math.hypot(target.x-p.x,target.y-p.y)<=R.range+target.radius);
  assert.ok(executeCast(room,p,'R',target.x,target.y,target.id));drainDash(room,p);
  near(p.x,tower.x-tower.radius-p.radius);assert.equal(target.hp,1000);
  // Casting beyond the new locked-target range never consumes R1.
  p.cooldowns.R=0;p.heroState.akaliR=0;p.x=3000;p.y=LANE_Y;
  target.x=p.x+R.range+target.radius+1;target.y=p.y;
  assert.equal(executeCast(room,p,'R',target.x,target.y,target.id),false);assert.equal(p.cooldowns.R,0);
});

function primeR2(room:GameRoom,p:ReturnType<typeof player>,target:ReturnType<typeof player>){
  assert.ok(executeCast(room,p,'R',target.x,target.y,target.id));drainDash(room,p);
  akaliKit.tick!(room,p,R.recastDelay+.01);
  p.x=3000;p.y=LANE_Y;target.x=2700;target.y=LANE_Y;
}

test('Akali R2 requires direction only, crosses multiple targets at actual contact, moving targets cannot erase or duplicate damage',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue',3000),initial=player(room,'vayne','red',3200);
  const a=player(room,'vi','red',3090),b=player(room,'malphite','red',3220);
  primeR2(room,p,initial);room.minions.clear();
  assert.equal(room.buildSkillState(p,'R').geometry?.kind,'dash');
  near(room.buildSkillState(p,'R').geometry!.range,R.recastRange);
  room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'R',castPhase:'akali_r2',targetX:3900,targetY:LANE_Y}));
  assert.ok(p.dash);assert.equal(p.dash?.targetId,undefined);
  for(let i=0;i<90&&p.dash&&a.hp===1000;i++)updatePlayerDash(room,p,DT);
  assert.ok(a.hp<1000&&p.dash!==null);const aHp=a.hp;
  a.y+=170;updatePlayerDash(room,p,DT);a.x=p.x+65;a.y=p.y;
  drainDash(room,p);near(p.x,3000+R.recastRange);
  assert.equal(a.hp,aHp);assert.ok(b.hp<1000);
  assert.equal(executeCast(room,p,'R',3900,LANE_Y),false);
});

test('Akali R2 only damages reached path when interrupted or terrain blocked',()=>{
  for(const variant of ['interrupted','terrain'] as const){
    const room=new GameRoom(),p=player(room,'akali','blue',3000),initial=player(room,'vayne','red',3200);
    const a=player(room,'vi','red',3080),b=player(room,'malphite','red',3240);
    primeR2(room,p,initial);
    if(variant==='interrupted'){
      assert.ok(executeCast(room,p,'R',3900,LANE_Y));
      for(let i=0;i<90&&p.dash&&a.hp===1000;i++)updatePlayerDash(room,p,DT);
      assert.ok(a.hp<1000&&p.dash!==null);const hp=a.hp;
      applyCC(room,p,'root',1);drainDash(room,p);
      assert.equal(a.hp,hp);assert.equal(b.hp,1000);assert.ok(p.x<3000+R.recastRange);
    }else{
      const tower=room.structures.get('red_turret')!;
      p.x=tower.x-tower.radius-p.radius-100;p.y=tower.y;
      a.x=p.x+35;a.y=p.y;b.x=tower.x+tower.radius+b.radius+4;b.y=p.y;
      assert.ok(executeCast(room,p,'R',tower.x+400,p.y));drainDash(room,p);
      near(p.x,tower.x-tower.radius-p.radius);assert.ok(a.hp<1000);assert.equal(b.hp,1000);
    }
  }
});

test('Akali R1/R2 geometric contact consumes the one hit even when Pantheon directional block prevents damage',()=>{
  for(const phase of ['R1','R2'] as const){
    const room=new GameRoom(),p=player(room,'akali','blue',3000),target=player(room,'pantheon','red',3220);
    if(phase==='R2'){
      const initial=player(room,'vayne','red',3200);primeR2(room,p,initial);target.x=3130;
    }
    assert.ok(executeCast(room,target,'E',target.x-100,target.y));
    assert.ok(executeCast(room,p,'R',phase==='R1'?target.x:3900,target.y,phase==='R1'?target.id:undefined));
    drainDash(room,p);assert.equal(target.hp,1000);assert.ok(p.x>target.x);
  }
});

test('Akali R2 deals increased base and bonus AD damage at each rank, with unchanged missing HP scaling',()=>{
 for(let rank=1;rank<=3;rank++){
  const room=new GameRoom(),p=player(room,'akali','blue',3000),initial=player(room,'vayne','red',3200);
  p.level=18;p.ranks.R=rank;p.kills=3;computeStats(p,room);
  primeR2(room,p,initial);room.minions.clear();
  const full=player(room,'vi','red',3090),low=player(room,'vi','red',3220);
  for(const t of [full,low]){t.stats.maxHp=10000;t.stats.mr=0;t.shields=[];}
  full.hp=10000;low.hp=3000;
  const expected=([90,140,190][rank-1]+p.stats.bonusAd*.5)*1.15*1.2*(1+p.stats.skillAmpPct);
  assert.ok(executeCast(room,p,'R',3900,LANE_Y));drainDash(room,p);
  near(10000-full.hp,expected);near(3000-low.hp,expected*2.5);
 }
});
