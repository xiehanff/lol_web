import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage,computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {masteryiKit} from '../src/masteryiSkills.js';
import {DT,LANE_Y} from '../src/constants.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import type {ChampionId} from '../src/champions.js';
import config from '../src/config/masteryi.json' with {type:'json'};
const P=config.skills.P.params,Q=config.skills.Q.params,W=config.skills.W.params;
const E=config.skills.E.params,R=config.skills.R.params;
function player(room:GameRoom,championId:ChampionId,team:'blue'|'red',x:number,y=LANE_Y){
  const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;assert.equal(p.championId,championId);
  p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);
  p.hp=1000;p.mp=1000;p.stats.critChancePct=0;return p;
}
function near(a:number,b:number){assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);}

test('Yi passive fourth real AA doubles without extra crit; E true damage and Q refund proc per strike',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3070);
  enemy.stats.armor=0;enemy.hp=10000;assert.ok(executeCast(room,p,'E'));p.cooldowns.Q=10;
  const ad=p.stats.ad,trueDmg=E.trueDamage[0]+p.stats.bonusAd*E.bonusAdRatio;
  for(let i=0;i<P.attackCount-1;i++)room.firePlayerAutoAttack(p,enemy,false);
  assert.equal(masteryiKit.passive!(p).active,true);
  room.firePlayerAutoAttack(p,enemy,false);assert.equal(masteryiKit.passive!(p).stacks,0);
  near(10000-enemy.hp,P.attackCount*ad+(P.attackCount+1)*trueDmg+ad*P.secondDamageRatio);
  near(p.cooldowns.Q,10-(P.attackCount+1)*Q.attackRefund);
  room.firePlayerAutoAttack(p,enemy,false);masteryiKit.tick!(room,p,P.duration+.01);assert.equal(masteryiKit.passive!(p).stacks,0);
});
test('Yi Q enters actual untargetability and order lock; finite four strikes, repeat reduced, returns safely',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3180);
  enemy.stats.armor=0;enemy.hp=10000;
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y,enemy.id));assert.ok(masteryiKit.untargetable!(p));
  const hp=p.hp;assert.equal(applyDamage(room,enemy,p,200,'true','skill'),0);assert.equal(p.hp,hp);
  assert.equal(applyCC(room,p,'stun',1),false);
  room.handleMessage(p.id,JSON.stringify({type:'move',x:2900,y:LANE_Y}));assert.equal(p.moveTarget,null);
  assert.equal(executeCast(room,p,'E'),false);
  masteryiKit.tick!(room,p,Q.duration+.01);assert.equal(masteryiKit.untargetable!(p),false);
  const expected=(Q.damage[0]+p.stats.ad*Q.adRatio)*(1+p.stats.skillAmpPct)*(1+Q.repeatDamageRatio*(Q.hitCount-1));
  near(10000-enemy.hp,expected);near(p.x,enemy.x-enemy.radius-p.radius);
  assert.ok(applyDamage(room,enemy,p,20,'true','skill')>0);
});
test('Yi Q chooses distinct nearby targets; distant target cannot carry Yi across map',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000),primary=player(room,'vayne','red',3160);
  const nearby=player(room,'vi','red',3230,LANE_Y+55);
  const outside=player(room,'vayne','red',3750);
  assert.ok(executeCast(room,p,'Q',primary.x,primary.y,primary.id));primary.x=4100;
  masteryiKit.tick!(room,p,Q.duration+.01);assert.equal(p.x,3000);assert.ok(nearby.hp<1000);assert.equal(outside.hp,1000);
});
test('Yi W is stationary, resets AA, heals and mitigates physical not true, valid orders interrupt',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3100);
  p.stats.armor=0;p.hp=500;p.aaCooldown=1;
  assert.ok(executeCast(room,p,'W'));assert.equal(p.aaCooldown,0);assert.equal(masteryiKit.canMove!(p),false);
  near(applyDamage(room,enemy,p,100,'physical','aa'),100*(1-W.damageReduction[0]));
  near(applyDamage(room,enemy,p,100,'true','aa'),100);
  const hp=p.hp;masteryiKit.tick!(room,p,1);assert.ok(p.hp>hp);
  room.handleMessage(p.id,JSON.stringify({type:'move',x:2800,y:LANE_Y}));assert.equal(masteryiKit.canMove!(p),true);
  assert.equal(p.moveTarget?.x,2800);assert.equal(masteryiKit.skillState!(p,'W').active,false);
});
test('Yi W hard control and recast cancel; R removes slows and rejects new slows but not stun',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3100);
  assert.ok(executeCast(room,p,'W'));applyCC(room,p,'stun',1,0,enemy.id);masteryiKit.tick!(room,p,DT);assert.equal(masteryiKit.canMove!(p),true);
  p.ccHardRemaining=0;p.cooldowns.W=0;assert.ok(executeCast(room,p,'W'));assert.ok(executeCast(room,p,'W'));assert.equal(masteryiKit.canMove!(p),true);
  const baseMs=p.stats.ms,baseAs=p.stats.as;
  applyCC(room,p,'slow',2,.4,enemy.id);applyCC(room,p,'as_slow',2,.5,enemy.id);
  assert.ok(executeCast(room,p,'R'));assert.equal(p.slowRemaining,0);assert.equal(p.asSlowRemaining,0);
  assert.equal(applyCC(room,p,'slow',2,.5,enemy.id),false);assert.equal(applyCC(room,p,'as_slow',2,.5,enemy.id),false);assert.equal(applyCC(room,p,'stun',1,0,enemy.id),true);
  computeStats(p,room);assert.ok(p.stats.ms>baseMs);assert.ok(p.stats.as>baseAs);
});
test('Yi actual champion takedown refunds basic cooldowns and caps active R extension',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3100);
  assert.ok(executeCast(room,p,'R'));p.heroState.yiR=R.maxRemaining-1;
  p.cooldowns.Q=10;p.cooldowns.W=20;p.cooldowns.E=30;
  applyDamage(room,p,enemy,10000,'true','skill');assert.equal(enemy.alive,false);
  near(p.cooldowns.Q,10*(1-R.takedownRefundPct));near(p.cooldowns.W,20*(1-R.takedownRefundPct));near(p.cooldowns.E,30*(1-R.takedownRefundPct));
  assert.equal(p.heroState.yiR,R.maxRemaining);assert.equal(p.kills,1);
});

test('Yi passive stacks survive last-hitting successive minions and the ready strike is preserved if its first hit kills',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3070);
  room.minions.clear();spawnMinionWave(room);
  const minions=[...room.minions.values()].filter(m=>m.team==='red');
  assert.ok(minions.length>=P.attackCount);
  for(let i=0;i<P.attackCount;i++){
    const m=minions[i];m.x=3050;m.y=LANE_Y;m.hp=1;m.armor=0;
    p.stats.critChancePct=0;
    room.firePlayerAutoAttack(p,m,false);
    assert.equal(m.alive,false);assert.equal(p.cs,i+1);
    assert.equal(masteryiKit.passive!(p).stacks,Math.min(i+1,P.attackCount-1));
  }
  assert.equal(masteryiKit.passive!(p).active,true);
  p.cooldowns.Q=10;
  room.firePlayerAutoAttack(p,minions[P.attackCount-1],false); // No damage on corpse.
  assert.equal(masteryiKit.passive!(p).stacks,P.attackCount-1);assert.equal(p.cooldowns.Q,10);
  enemy.stats.armor=0;enemy.hp=10000;p.stats.critChancePct=0;
  const ad=p.stats.ad;
  room.firePlayerAutoAttack(p,enemy,false);
  near(10000-enemy.hp,ad*(1+P.secondDamageRatio));
  near(p.cooldowns.Q,10-2*Q.attackRefund);assert.equal(masteryiKit.passive!(p).stacks,0);
});
test('Yi keeps passive ready when a lethal primary or E bonus kills an enemy champion',()=>{
  for(const lethalPart of ['primary','trueDamage'] as const){
    const room=new GameRoom(),p=player(room,'masteryi','blue',3000),victim=player(room,'vayne','red',3070);
    const next=player(room,'vi','red',3060,LANE_Y+40);
    victim.stats.armor=0;victim.hp=10000;
    for(let i=0;i<P.attackCount-1;i++)room.firePlayerAutoAttack(p,victim,false);
    p.cooldowns.Q=10;
    if(lethalPart==='trueDamage'){
      assert.ok(executeCast(room,p,'E'));
      victim.hp=p.stats.ad+E.trueDamage[0]*.5;
    }else victim.hp=1;
    room.firePlayerAutoAttack(p,victim,false);
    assert.equal(victim.alive,false);assert.equal(p.kills,1);assert.equal(masteryiKit.passive!(p).active,true);
    // Takedown refunds Q, but the unlanded second strike cannot refund again.
    near(p.cooldowns.Q,10*(1-R.takedownRefundPct)-Q.attackRefund+(lethalPart==='trueDamage'?Q.attackRefund*R.takedownRefundPct:0));
    next.hp=10000;next.stats.armor=0;p.stats.critChancePct=0;
    const ad=p.stats.ad,trueDamage=lethalPart==='trueDamage'?E.trueDamage[0]+p.stats.bonusAd*E.bonusAdRatio:0;
    room.firePlayerAutoAttack(p,next,false);
    near(10000-next.hp,ad*(1+P.secondDamageRatio)+2*trueDamage);
    assert.equal(masteryiKit.passive!(p).stacks,0);assert.equal(p.kills,1);
  }
});
test('Yi P counts only successful primary AA, expires after timeout and clears on own death',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3070);
  p.blindRemaining=1;room.firePlayerAutoAttack(p,enemy,false);assert.equal(masteryiKit.passive!(p).stacks,0);
  p.blindRemaining=0;room.firePlayerAutoAttack(p,enemy,false);assert.equal(masteryiKit.passive!(p).stacks,1);
  masteryiKit.tick!(room,p,P.duration+.01);assert.equal(masteryiKit.passive!(p).stacks,0);
  room.firePlayerAutoAttack(p,enemy,false);assert.equal(masteryiKit.passive!(p).stacks,1);
  applyDamage(room,enemy,p,100000,'true','skill');assert.equal(p.alive,false);assert.equal(masteryiKit.passive!(p).stacks,0);
});
test('Yi baseline level attack speed grows smoothly to at least 1.5 before R, kills or farm',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000);
  p.kills=0;p.assists=0;p.cs=0;p.cannonCs=0;p.turretKills=0;p.turretAssists=0;
  let last=0;
  for(let lv=1;lv<=18;lv++){
    p.level=lv;computeStats(p,room);const expected=config.basicAttack.as*(1+config.basicAttack.asPerLvPct*17*Math.pow((lv-1)/17,config.basicAttack.asGrowthExponent));
    near(p.stats.as,expected);assert.ok(p.stats.as>last);last=p.stats.as;
  }
  assert.ok(last>=1.5);assert.ok(last<1.6);
});

test('Yi AA-Q-AA resets once, cannot attack during Alpha Strike, preserves P and resumes through skill follow',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3070);
  enemy.hp=enemy.stats.maxHp;
  room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:enemy.id}));
  // Run the actual player scheduler and normal windup to the first primary hit.
  for(let i=0;i<20&&masteryiKit.passive!(p).stacks===0;i++)room.step(DT);
  assert.equal(masteryiKit.passive!(p).stacks,1);
  const initialCd=p.aaCooldown;
  assert.ok(initialCd>Q.duration+.15);
  room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'Q',targetX:enemy.x,targetY:enemy.y,targetId:enemy.id}));
  assert.equal(masteryiKit.untargetable!(p),true);assert.equal(p.aaCooldown,0);assert.equal(p.aaWindup,0);
  room.firePlayerAutoAttack(p,enemy,false);
  assert.equal(masteryiKit.passive!(p).stacks,1);
  for(let i=0;i<Math.floor(Q.duration/DT)-1;i++){
    room.step(DT);assert.equal(masteryiKit.untargetable!(p),true);
    assert.equal(p.aaCooldown,0);assert.equal(p.aaWindup,0);assert.equal(masteryiKit.passive!(p).stacks,1);
  }
  for(let i=0;i<12&&masteryiKit.passive!(p).stacks===1;i++)room.step(DT);
  assert.equal(masteryiKit.untargetable!(p),false);
  assert.equal(masteryiKit.passive!(p).stacks,2);assert.equal(p.attackTargetId,enemy.id);
  assert.ok(p.aaCooldown>0);
  // No completion-time or stale callback resets after the new attack.
  const nextCd=p.aaCooldown;room.step(DT);near(p.aaCooldown,nextCd-DT);
});
test('Yi Q success cancels unfinished windup and rejected Q never resets ordinary attack cooldown',()=>{
  for(const reason of ['valid','cooldown','mana','missing','range','root','channel'] as const){
    const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3070);
    if(reason==='cooldown')p.cooldowns.Q=2;
    if(reason==='mana')p.mp=0;
    if(reason==='range')enemy.x+=Q.range+100;
    if(reason==='root')p.rootRemaining=1;
    if(reason==='channel')assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y,enemy.id));
    p.aaCooldown=1.25;p.aaWindup=.1;p.aaWindupTargetId=enemy.id;
    p.heroState.yiP=2;p.heroState.yiPRemaining=P.duration;
    const ok=executeCast(room,p,'Q',enemy.x,enemy.y,reason==='missing'?undefined:enemy.id);
    assert.equal(ok,reason==='valid');assert.equal(masteryiKit.passive!(p).stacks,2);
    if(ok){assert.equal(p.aaCooldown,0);assert.equal(p.aaWindup,0);assert.equal(p.aaWindupTargetId,null);}
    else assert.equal(p.aaCooldown,1.25);
  }
});
test('Yi Q reset completion does not force an older follow after a new stop order',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue',3000),enemy=player(room,'vayne','red',3070);
  room.firePlayerAutoAttack(p,enemy,false);p.aaCooldown=1.2;
  assert.ok(executeCast(room,p,'Q',enemy.x,enemy.y,enemy.id));
  masteryiKit.tick!(room,p,Q.duration+.01);
  assert.equal(p.aaCooldown,0);assert.equal(masteryiKit.untargetable!(p),false);
  room.handleMessage(p.id,JSON.stringify({type:'stop'}));
  for(let i=0;i<10;i++)room.step(DT);
  assert.equal(p.attackTargetId,null);assert.equal(p.aaCooldown,0);assert.equal(masteryiKit.passive!(p).stacks,1);
});
