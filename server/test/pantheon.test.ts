import ahri from '../src/config/ahri.json' with {type:'json'};
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import cfg from '../src/config/pantheon.json' with {type:'json'};
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage,computeStats} from '../src/combat.js';
import {abilitySnapshot,updateAbilityRuntime} from '../src/heroRuntime.js';
import {executeCast} from '../src/skills.js';
import {isPantheonQCharging,pantheonKit} from '../src/pantheonSkills.js';
import type {PlayerEntity} from '../src/types.js';
import {getSkillGeometry,type ChampionId} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=cfg.skills;
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function join(room:GameRoom,id:ChampionId,team:'blue'|'red'='blue'){
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const key=room.handleConnect(ws);
  room.handleMessage(key,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(key)!;assert.equal(p.championId,id);
  p.x=3000;p.y=LANE_Y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};
  computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return p;
}
function step(room:GameRoom,n:number){for(let i=0;i<Math.ceil(n/DT);i++)room.step(DT);}

test('Pantheon P gains one stack per normal AA/cast, consumes five only on successful empowered Q',()=>{
  const room=new GameRoom(),p=join(room,'pantheon'),t=join(room,'tryndamere','red');t.x+=70;
  p.critProgress=0;
  room.firePlayerAutoAttack(p,t,false);assert.equal(pantheonKit.passive!(p).stacks,1);
  assert.ok(executeCast(room,p,'Q',p.x+100,p.y));assert.equal(pantheonKit.passive!(p).stacks,2);
  for(let i=2;i<P.maxStacks;i++)room.firePlayerAutoAttack(p,t,false);
  assert.equal(pantheonKit.passive!(p).active,true);
  assert.equal(executeCast(room,p,'Q',p.x+100,p.y),false);assert.equal(pantheonKit.passive!(p).stacks,P.maxStacks);
  p.cooldowns.Q=0;
  const hp=t.hp;assert.ok(executeCast(room,p,'Q',p.x+100,p.y));
  assert.equal(pantheonKit.passive!(p).stacks,0);
  const expected=(Q.damage[0]+Q.empoweredBonus[0]+p.stats.bonusAd*(Q.bonusAdRatio+Q.empoweredRatio))*(1+p.stats.skillAmpPct)*100/(100+t.stats.armor);
  near(hp-t.hp,expected);
});

function qPacket(room:GameRoom,p:PlayerEntity,type:'cast_start'|'cast_aim'|'cast_release',tx?:number,ty?:number):void{
  room.handleMessage(p.id,JSON.stringify({type,skill:'Q',targetX:tx,targetY:ty}));
}
function damageQ(p:PlayerEntity,target:PlayerEntity,empowered=false):number{
  return (Q.damage[0]+p.stats.bonusAd*Q.bonusAdRatio+(empowered?Q.empoweredBonus[0]+p.stats.bonusAd*Q.empoweredRatio:0))*
    (1+p.stats.skillAmpPct)*100/(100+target.stats.armor);
}

test('Pantheon Q tap via actual WS start/release is immediate short thrust, spends once only; duplicate start/release cannot double cast',()=>{
  const room=new GameRoom(),p=join(room,'pantheon'),nearby=join(room,'garen','red'),far=join(room,'garen','red');
  nearby.x+=100;far.x+=Q.range+far.radius+Q.corridorRadius+5;
  const hp=nearby.hp,farHp=far.hp,mp=p.mp;
  p.heroState.mortalWill=P.maxStacks;
  qPacket(room,p,'cast_start',p.x+100,p.y);
  assert.ok(isPantheonQCharging(p));near(p.mp,mp);near(p.cooldowns.Q,0);near(nearby.hp,hp);
  assert.equal(pantheonKit.passive!(p).stacks,P.maxStacks);
  qPacket(room,p,'cast_start',p.x,p.y+100);
  near(room.buildSkillState(p,'Q').aimAngle!,0);
  qPacket(room,p,'cast_release',p.x+100,p.y);
  assert.equal(isPantheonQCharging(p),false);near(p.mp,mp-Q.mana);near(p.cooldowns.Q,Q.cd[0]);
  near(hp-nearby.hp,damageQ(p,nearby,true));near(far.hp,farHp);assert.equal(pantheonKit.passive!(p).stacks,0);
  assert.ok(!abilitySnapshot(room,p.team).projectiles.some(q=>q.visual==='pantheon_q_throw'));
  const after=nearby.hp;qPacket(room,p,'cast_release',p.x+100,p.y);
  near(nearby.hp,after);near(p.mp,mp-Q.mana);near(p.cooldowns.Q,Q.cd[0]);
});

test('Pantheon Q charge publishes interpolated range and aim, permits movement and locks AA/other casts, and only damages on actual thrown impact',()=>{
  const room=new GameRoom(),p=join(room,'pantheon'),nearby=join(room,'garen','red'),far=join(room,'garen','red'),outside=join(room,'garen','red');
  nearby.x+=110;far.x+=Q.maxRange+far.radius+Q.corridorRadius-.01;outside.x+=Q.maxRange+outside.radius+Q.corridorRadius+.01;
  const x=p.x,hp=nearby.hp,farHp=far.hp,outHp=outside.hp,mp=p.mp;
  near(Q.maxRange,ahri.skills.Q.params.range);near(Q.range,185);
  qPacket(room,p,'cast_start',p.x,p.y+100);
  room.handleMessage(p.id,JSON.stringify({type:'move',x:p.x+40,y:p.y}));step(room,.1);
  assert.ok(p.x>x,'held Q must permit movement');
  const moved=p.x-x;far.x+=moved;outside.x+=moved;
  near(nearby.hp,hp);room.firePlayerAutoAttack(p,nearby,false);near(nearby.hp,hp);
  assert.equal(executeCast(room,p,'W',nearby.x,nearby.y,nearby.id),false);near(p.cooldowns.W,0);
  pantheonKit.tick!(room,p,(Q.chargeSeconds+Q.tapThreshold)/2-.1);
  const half=room.buildSkillState(p,'Q');near(half.chargeRatio!,.5);near(half.geometry!.range,(Q.range+Q.maxRange)/2);
  qPacket(room,p,'cast_aim',p.x+100,p.y);near(room.buildSkillState(p,'Q').aimAngle!,0);
  pantheonKit.tick!(room,p,Q.chargeSeconds);
  near(room.buildSkillState(p,'Q').geometry!.range,Q.maxRange);near(room.buildSkillState(p,'Q').chargeRatio!,1);
  near(p.mp,mp);near(nearby.hp,hp);near(far.hp,farHp);
  // Missing coordinates are not accepted as a release by the network entry.
  qPacket(room,p,'cast_release');assert.ok(isPantheonQCharging(p));
  qPacket(room,p,'cast_release',p.x+100,p.y);
  near(p.mp,mp-Q.mana);near(p.cooldowns.Q,Q.cd[0]);assert.equal(pantheonKit.passive!(p).stacks,1);
  const shot=abilitySnapshot(room,p.team).projectiles.find(q=>q.visual==='pantheon_q_throw')!;
  near(Math.hypot(shot.vx,shot.vy),Q.projectileSpeed);near(shot.radius,Q.corridorRadius);near(nearby.hp,hp);near(far.hp,farHp);
  const speed=Math.hypot(shot.vx,shot.vy),dx=shot.vx/speed,dy=shot.vy/speed;
  for(const [target,offset] of [[far,-.01],[outside,.01]] as const){const d=shot.launch!.distance!+target.radius+Q.corridorRadius+offset;target.x=shot.x+dx*d;target.y=shot.y+dy*d;}
  updateAbilityRuntime(room,1);near(hp-nearby.hp,damageQ(p,nearby));near(farHp-far.hp,damageQ(p,far));near(outside.hp,outHp);
});

test('Pantheon Q interruption and death cancel an unspent charge; late release cannot fire a fresh tap',()=>{
  for(const die of [false,true]){
    const room=new GameRoom(),p=join(room,'pantheon'),enemy=join(room,'garen','red');enemy.x+=100;
    const hp=enemy.hp,mp=p.mp;p.heroState.mortalWill=P.maxStacks;
    qPacket(room,p,'cast_start',enemy.x,enemy.y);
    pantheonKit.tick!(room,p,Q.chargeSeconds);
    if(die)applyDamage(room,enemy,p,99999,'true','skill');
    else{applyCC(room,p,'stun',1,0,enemy.id);step(room,DT);}
    assert.equal(isPantheonQCharging(p),false);near(p.mp,mp);near(p.cooldowns.Q,0);
    assert.equal(pantheonKit.passive!(p).stacks,die?0:P.maxStacks);
    p.ccHardRemaining=0;p.ccHardType=null;
    const postInterruptHp=enemy.hp;
    if(!die)near(postInterruptHp,hp);
    qPacket(room,p,'cast_release',enemy.x,enemy.y);near(enemy.hp,postInterruptHp);near(p.cooldowns.Q,0);
    assert.ok(!abilitySnapshot(room,p.team).projectiles.some(q=>q.visual==='pantheon_q_throw'));
  }
});

test('Pantheon Q max hold auto-releases once; late explicit release does not launch again and dead caster invalidates traveling spear',()=>{
  const room=new GameRoom(),p=join(room,'pantheon'),enemy=join(room,'garen','red');enemy.x+=Q.maxRange;
  const hp=enemy.hp,mp=p.mp;
  qPacket(room,p,'cast_start',enemy.x,enemy.y);
  pantheonKit.tick!(room,p,Q.maxHoldSeconds+.1);
  assert.equal(isPantheonQCharging(p),false);near(p.mp,mp-Q.mana);near(p.cooldowns.Q,Q.cd[0]);
  assert.equal(abilitySnapshot(room,p.team).projectiles.filter(q=>q.visual==='pantheon_q_throw').length,1);
  qPacket(room,p,'cast_release',enemy.x,enemy.y);
  assert.equal(abilitySnapshot(room,p.team).projectiles.filter(q=>q.visual==='pantheon_q_throw').length,1);
  near(enemy.hp,hp);applyDamage(room,enemy,p,99999,'true','skill');
  const postKillHp=enemy.hp;updateAbilityRuntime(room,1);near(enemy.hp,postKillHp);
});

test('Pantheon W targets enemy, queues travel, stuns on landing and empowered triple attack restores three stacks',()=>{
  const room=new GameRoom(),p=join(room,'pantheon'),t=join(room,'garen','red');t.x+=120;
  p.heroState.mortalWill=P.maxStacks;p.rootRemaining=1;
  assert.equal(executeCast(room,p,'W',t.x,t.y,t.id),false);assert.equal(p.cooldowns.W,0);p.rootRemaining=0;
  assert.ok(executeCast(room,p,'W',t.x,t.y,t.id));assert.equal(pantheonKit.passive!(p).stacks,0);
  assert.ok(p.dash);while(p.dash)room.step(DT);
  assert.ok(t.ccHardRemaining>0);assert.ok(pantheonKit.skillState!(p,'W').active);
  p.critProgress=0;const hp=t.hp;
  room.firePlayerAutoAttack(p,t,false);
  assert.equal(pantheonKit.passive!(p).stacks,W.strikeCount);assert.equal(pantheonKit.skillState!(p,'W').active,false);
  near(hp-t.hp,p.stats.ad*W.strikeAdRatio*W.strikeCount*100/(100+t.stats.armor));
});

test('Pantheon E blocks frontal attacks, not rear/tower damage; permits movement and blocks AA; empowered slam grants haste',()=>{
  const room=new GameRoom(),p=join(room,'pantheon'),front=join(room,'garen','red'),back=join(room,'tryndamere','red');
  front.x+=90;back.x-=90;
  p.heroState.mortalWill=P.maxStacks;
  assert.ok(executeCast(room,p,'E',p.x+100,p.y));assert.equal(pantheonKit.passive!(p).stacks,0);
  const hp=p.hp;
  near(applyDamage(room,front,p,100,'true','skill'),0);near(p.hp,hp);
  applyDamage(room,back,p,100,'true','skill');near(p.hp,hp-100);
  const tower=room.structures.get('red_turret')!;
  applyDamage(room,tower,p,20,'true','turret');near(p.hp,hp-120);
  const before=front.hp;room.firePlayerAutoAttack(p,front,false);near(front.hp,before);
  assert.equal(executeCast(room,p,'E',p.x+100,p.y),false);
  const x=p.x;room.handleMessage(p.id,JSON.stringify({type:'move',x:p.x+40,y:p.y}));step(room,.3);assert.ok(p.x>x);
  step(room,E.recastAfter);assert.ok(executeCast(room,p,'E'));assert.ok(front.hp<before);
  assert.ok(pantheonKit.canAttack!(p));const speed=p.stats.ms;computeStats(p,room);assert.ok(p.stats.ms>speed);
});

test('Pantheon R exposes telegraph before landing, cancels on control, and succeeds with full stacks',()=>{
  const room=new GameRoom(),p=join(room,'pantheon'),enemy=join(room,'garen','red');enemy.x+=600;
  const start=p.x,end=enemy.x,hp=enemy.hp;
  assert.ok(executeCast(room,p,'R',end,p.y));near(p.x,start);
  assert.ok(abilitySnapshot(room,'red').zones.some(z=>z.visual==='pantheon_r'));
  step(room,.25);near(p.x,start);near(enemy.hp,hp);
  assert.ok(applyCC(room,p,'stun',1,0,enemy.id));step(room,.15);
  near(p.x,start);assert.ok(!abilitySnapshot(room,'red').zones.some(z=>z.visual==='pantheon_r'));
  assert.equal(pantheonKit.skillState!(p,'R').active,false);
  p.ccHardRemaining=0;p.ccHardType=null;p.cooldowns.R=0;p.mp=p.stats.maxMp;
  assert.ok(executeCast(room,p,'R',end,p.y));step(room,R.windup+DT);
  assert.ok(Math.abs(p.x-end)<p.radius+enemy.radius+5);
  assert.ok(enemy.hp<hp);assert.equal(pantheonKit.passive!(p).stacks,P.maxStacks);
  assert.ok(!abilitySnapshot(room,'red').zones.some(z=>z.visual==='pantheon_r'));
});

test('Pantheon Q manual or timed release preserves a newer movement order despite hitting an enemy',()=>{
  for(const timed of [false,true]){
    const room=new GameRoom(),p=join(room,'pantheon'),enemy=join(room,'garen','red');enemy.x+=100;
    const hp=enemy.hp,retreat=p.x-400;
    qPacket(room,p,'cast_start',enemy.x,enemy.y);
    room.handleMessage(p.id,JSON.stringify({type:'move',x:retreat,y:p.y}));
    if(timed)pantheonKit.tick!(room,p,Q.maxHoldSeconds+.02);
    else qPacket(room,p,'cast_release',enemy.x,enemy.y);
    step(room,.35);assert.ok(enemy.hp<hp);
    assert.equal(p.attackTargetId,null);assert.equal(p.moveTarget?.x,retreat);
  }
});

test('Pantheon R doubled range clamps a remote landing and countdown tracks actual landing',()=>{
  const room=new GameRoom(),p=join(room,'pantheon');
  p.x=2100;p.y=420;
  assert.equal(R.range,2200);assert.equal(getSkillGeometry('pantheon','R')?.range,R.range);
  const start=p.x;
  assert.ok(executeCast(room,p,'R',5600,p.y));
  const zone=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='pantheon_r')!;
  near(zone.x,start+R.range);near(zone.y,p.y);
  const full=pantheonKit.skillState!(p,'R');assert.ok(full.active);near(full.activeTimer!,R.windup);near(full.activeDuration!,R.windup);
  step(room,.5);
  near(p.x,start);const mid=pantheonKit.skillState!(p,'R');
  assert.ok(mid.active);assert.ok(mid.activeTimer!>0&&mid.activeTimer!<full.activeTimer!);
  step(room,R.windup);
  near(p.x,start+R.range);assert.equal(pantheonKit.skillState!(p,'R').active,false);
});
test('Pantheon R terrain projection cannot extend the advertised cast range',()=>{
  const room=new GameRoom(),p=join(room,'pantheon');
  p.x=2100;p.y=LANE_Y;
  assert.ok(executeCast(room,p,'R',4301,LANE_Y));
  const zone=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='pantheon_r')!;
  assert.ok(Math.hypot(zone.x-p.x,zone.y-p.y)<=R.range+1e-6);
});
test('Pantheon R leaps over intermediate live turrets and pulls back only at the destination structure',()=>{
  const room=new GameRoom(),p=join(room,'pantheon');
  const outer=room.structures.get('red_turret')!;
  p.x=outer.x-300;p.y=LANE_Y;
  const inner=room.structures.get('red_inner_turret')!;
  assert.ok(outer.alive&&inner.alive);
  assert.ok(executeCast(room,p,'R',inner.x-10,LANE_Y));
  const zone=abilitySnapshot(room,'blue').zones.find(z=>z.visual==='pantheon_r')!;
  assert.ok(zone.x>outer.x+outer.radius,'must leap over the intermediate outer turret');
  near(zone.x,inner.x-inner.radius-p.radius);
  assert.ok(Math.hypot(zone.x-p.x,zone.y-p.y)<=R.range+1e-6);
});

test('Pantheon Q moving past a fixed cursor keeps pre-aim, manual release and timeout release aligned',()=>{
  for(const timed of [false,true]){
    const room=new GameRoom(),p=join(room,'pantheon');
    const aimX=p.x+100,aimY=p.y;
    qPacket(room,p,'cast_start',aimX,aimY);
    room.handleMessage(p.id,JSON.stringify({type:'move',x:p.x+400,y:p.y}));
    step(room,1);
    assert.ok(p.x>aimX+50,'expected Pantheon to walk past the fixed cursor');
    const angle=room.buildSkillState(p,'Q').aimAngle!;
    assert.ok(Math.cos(angle)<-0.99,'advertised pre-aim must flip left once past cursor');
    if(timed){while(isPantheonQCharging(p))room.step(DT);}
    else qPacket(room,p,'cast_release',aimX,aimY);
    const shot=abilitySnapshot(room,p.team).projectiles.find(q=>q.visual==='pantheon_q_throw')!;
    assert.ok(shot&&shot.vx<0,'released spear must match flipped pre-aim direction');
  }
});
