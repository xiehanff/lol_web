import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats,triggerViPassiveShield} from '../src/combat.js';
import {getSkillGeometry,skillNumber,VI_P,VI_E,type ChampionId} from '../src/champions.js';
import {abilitySnapshot,updateAbilityRuntime,dashToTarget} from '../src/heroRuntime.js';
import {executeCast} from '../src/skills.js';
import {LANE_Y} from '../src/constants.js';
import type {SnapshotMessage} from '../src/protocol.js';
import akali from '../src/config/akali.json' with {type:'json'};
import {broadcastSnapshots} from '../src/roomSnapshots.js';
import {updateRelics} from '../src/roomWorld.js';
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function hero(room:GameRoom,id:ChampionId,team:'blue'|'red',x=3000){
  const pid=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;p.x=x;p.y=LANE_Y;p.level=6;
  p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  room.minions.clear();return p;
}
test('six fighters retain increased melee reach and skill damage, with latest hero-specific damage buffs',()=>{
  const cases=[
    ['vi',60,'Q','maxBaseDmg',90],['garen',64,'E','dmgPerTick',16],
    ['xinzhao',68,'W','thrustDmg',45],['leesin',63,'Q','damage',55],
    ['tryndamere',64,'E','damage',70],['pantheon',72,'Q','damage',65],
  ] as const;
  for(const [id,oldRange,key,param,oldDamage] of cases){
    const p=hero(new GameRoom(),id,'blue');
    near(p.stats.range,oldRange+5);near(skillNumber(id,key,param,0),oldDamage*1.12*(id==='pantheon'||id==='leesin'||id==='xinzhao'?1.15:1));
  }
});
test('ADC early base AD reduction remains; Lucian and Miss Fortune receive additional level AD',()=>{
  for(const [id,ad,perLevel] of [
    ['vayne',60,2.8],['ashe',58,3.05],['lucian',62,2.85],['missfortune',60,3.1],['jinx',59,3.2],
  ] as const){
    const room=new GameRoom(),p=hero(room,id,'blue');
    for(const level of [1,3,6,11,18]){
      p.level=level;computeStats(p,room);
      near(p.stats.baseAd,ad+perLevel*(level-1)-.5*(18-level)+((id==='lucian'?.2:id==='missfortune'?.25:0)*(level-1)));
    }
  }
});
test('tank dashes retain targeting but take visibly longer and finish at their configured landing position',()=>{
  for(const [id,key,speed,team] of [
    ['maokai','W',600,'red'],['leona','E',700,'red'],['braum','W',550,'blue'],
  ] as const){
    const room=new GameRoom(),p=hero(room,id,'blue'),target=hero(room,'lux',team,3250);
    assert.ok(executeCast(room,p,key,target.x,target.y,target.id));
    if(id==='leona')updateAbilityRuntime(room,1);
    assert.equal(p.dash?.speed,speed);assert.equal(p.dash?.targetId,target.id);
    room.step(.1);assert.ok(p.dash);assert.ok(p.x<target.x-p.radius-target.radius);
    for(let i=0;i<30&&p.dash;i++)room.step(.05);
    assert.equal(p.dash,null);
    if(id==='maokai')assert.ok(Math.abs(p.x-target.x-p.radius-target.radius-skillNumber(id,'W','behindGap',0))<=2);
    else assert.ok(Math.hypot(p.x-target.x,p.y-target.y)<=p.radius+target.radius+2);
  }
  const room=new GameRoom(),p=hero(room,'malphite','blue');
  assert.ok(executeCast(room,p,'R',3350,LANE_Y));assert.equal(p.dash?.speed,720);
});
test('Lux W range increases exactly 40%, shielding a new distant ally and still returning',()=>{
  const room=new GameRoom(),p=hero(room,'lux','blue'),ally=hero(room,'vi','blue',3495);
  assert.equal(getSkillGeometry('lux','W')?.range,532);
  assert.ok(executeCast(room,p,'W',3600,LANE_Y));
  const shot=abilitySnapshot(room,'blue').projectiles[0];
  const len=shot.launch!.distance!,speed=Math.hypot(shot.vx,shot.vy);
  near(Math.hypot(shot.x+shot.vx/speed*len-p.x,shot.y+shot.vy/speed*len-p.y),532);
  updateAbilityRuntime(room,.61);assert.ok(ally.shields.length>0);
  updateAbilityRuntime(room,.05); // finish outgoing leg
  updateAbilityRuntime(room,.52);assert.equal(ally.shields.length,2);assert.equal(p.shields.length,2);
});

test('Vi receives stronger passive shield with faster level-scaled recharge and increased E ratios',()=>{
  const room=new GameRoom(),p=hero(room,'vi','blue');
  for(const level of [1,6,11,18]){
    p.level=level;computeStats(p,room);p.viPassiveCd=0;
    triggerViPassiveShield(room,p);
    const shields=p.shields.filter(s=>s.source==='vi_p');
    assert.equal(shields.length,1);assert.equal(shields[0].amount,Math.round(p.stats.maxHp*.15));
    near(p.viPassiveCd,11-5*(level-1)/17);near(p.viPassiveCd,VI_P.getCd(level));
  }
  assert.deepEqual(VI_E.bonusDmg,[0,18.75,37.5,56.25,75]);near(VI_E.totalAdRatio,.26);
});

test('enemy slow durations retain role tuning without increasing cadence, knockup or self-slow',()=>{
  for(const [id,k,param,newDuration] of [
    ['akali','Q','slowDuration',1.85],['ashe','R','splashSlowDuration',3],
    ['braum','Q','slowDuration',2.3],['braum','R','slowDuration',1.4],
    ['jinx','W','slowDuration',3],['leesin','E','slowDuration',2.5],
    ['leona','R','slowDuration',3],['lux','E','slowRefreshSeconds',1.2],
    ['malphite','Q','duration',4],['malphite','E','duration',4],
    ['maokai','Q','slowDuration',2.1],['maokai','E','slowDuration',2.8],
    ['missfortune','E','slowDuration',1.35],['morgana','W','slowDuration',1.6],
    ['morgana','R','slowDuration',1.3],['pantheon','R','slowDuration',2.25],
    ['swain','W','slowDuration',2.5],['swain','R','burstSlowDuration',2.25],
    ['syndra','W','slowDuration',2.25],['tryndamere','W','slowDuration',4],
    ['xinzhao','W','slowDuration',2.25],['xinzhao','E','slowDuration',2],
  ] as const)near(skillNumber(id,k,param,0),newDuration);
  near(skillNumber('morgana','W','slowRefreshSeconds',0),.3);
  near(skillNumber('braum','R','slowRefreshInterval',0),.25);
  near(skillNumber('blitzcrank','W','slowDuration',0),1.25);
  near(skillNumber('tryndamere','W','duration',0),3);
});

test('Tryndamere healing and Garen Q enhancement are applied at every rank; Lux trades damage for protection',()=>{
  for(let i=0;i<5;i++){
    near(skillNumber('tryndamere','Q','healBase',i),[30,40,50,60,70][i]*1.35);
    near(skillNumber('tryndamere','Q','healPerRage',i),[.55,.7,.85,1,1.15][i]*1.35);
    near(skillNumber('garen','Q','bonusDmg',i),[40.32,63.17,86.02,108.86,131.71][i]);
    near(skillNumber('lux','Q','damage',i),[75,115,155,195,235][i]*.88);
    near(skillNumber('lux','E','damage',i),[70,115,160,205,250][i]*.88);
    near(skillNumber('lux','W','shield',i),[55,80,105,130,155][i]*1.2);
  }
  near(skillNumber('garen','Q','adRatio',0),.54);
  near(skillNumber('garen','Q','silenceDuration',0),2);
});

test('only Tryndamere E point dash publishes spin; targeted snowball-style dash does not',()=>{
  const room=new GameRoom(),messages:SnapshotMessage[]=[];
  const id=room.handleConnect({readyState:1,send(raw:string){const m=decodeTestFrame(this,raw);if(m.type==='snapshot')messages.push(m);}} as unknown as WebSocket);
  room.handleMessage(id,JSON.stringify({type:'join',username:'tryndamere',championId:'tryndamere',team:'blue'}));
  const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;p.ranks.E=1;
  const target=hero(room,'lux','red',3220);
  assert.ok(executeCast(room,p,'E',3250,LANE_Y));
  broadcastSnapshots(room);assert.equal(messages.at(-1)?.players.find(p=>p.id===id)?.tryndESpin,true);
  p.dash=null;dashToTarget(room,p,target,1250,()=>{});
  room.tick++;broadcastSnapshots(room);assert.equal(messages.at(-1)?.players.find(p=>p.id===id)?.tryndESpin,undefined);
});

test('relic pickup and area heal are 30% lower, mana recovery and 80s cooldown stay unchanged',()=>{
  const room=new GameRoom(),a=hero(room,'lux','blue'),b=hero(room,'lux','red');
  const r=room.relics[0];r.available=true;
  a.x=r.x;a.y=r.y;b.x=r.x+70;b.y=r.y;
  for(const p of [a,b]){p.hp=p.stats.maxHp*.25;p.mp=0;}
  const before=a.hp;
  updateRelics(room,.05);
  near(a.hp-before,a.stats.maxHp*.056);near(a.mp,a.stats.maxMp*.1);
  near(b.mp,0);
  const after=a.hp,beforeB=b.hp;
  updateRelics(room,r.healTimer);
  near(a.hp-after,a.stats.maxHp*.084+(a.stats.maxHp-after)*.098);
  near(b.hp-beforeB,b.stats.maxHp*.084+(b.stats.maxHp-beforeB)*.098);
  near(a.mp,a.stats.maxMp*.26);near(b.mp,b.stats.maxMp*.16);
  near(r.respawnTimer,80);
});

test('Leona W grants 25% more armor and magic resistance at all five ranks',()=>{
  for(let i=0;i<5;i++){
    const room=new GameRoom(),p=hero(room,'leona','blue');
    p.ranks.W=i+1;const {armor,mr}=p.stats;
    assert.ok(executeCast(room,p,'W'));
    near(p.stats.armor-armor,[20,25,30,35,40][i]*1.25);
    near(p.stats.mr-mr,[20,25,30,35,40][i]*1.25);
  }
});

test('Lucian R increases base and scaling damage per bullet by 15% without changing fire rate or range',()=>{
  for(let rank=0;rank<3;rank++){
    near(skillNumber('lucian','R','damage',rank),[18,24,30][rank]*1.15);
    near(skillNumber('lucian','R','bulletCount',rank),[16,20,24][rank]);
  }
  near(skillNumber('lucian','R','adRatio',0),.18*1.15);
  near(skillNumber('lucian','R','range',0),650);
  near(skillNumber('lucian','R','speed',0),1550);
});

test('Pantheon Q and Akali passive/R1 retain +15%; Akali R2 receives another +20%',()=>{
  for(let i=0;i<5;i++){
    near(skillNumber('pantheon','Q','damage',i),[72.8,100.8,128.8,156.8,184.8][i]*1.15);
    near(skillNumber('pantheon','Q','empoweredBonus',i),[35,48,61,74,87][i]*1.15);
  }
  near(skillNumber('pantheon','Q','bonusAdRatio',0),.952*1.15);
  near(skillNumber('pantheon','Q','empoweredRatio',0),.5*1.15);
  near(skillNumber('pantheon','W','stunDuration',0),1.4);
  near(akali.skills.P.params.damage,32*1.15);
  near(akali.skills.P.params.damagePerLevel,3.5*1.15);
  near(akali.skills.P.params.bonusAdRatio,.4*1.15);
  for(let i=0;i<3;i++){
    near(skillNumber('akali','R','damage',i),[90,150,210][i]*1.15);
    near(skillNumber('akali','R','recastDamage',i),[90,140,190][i]*1.15*1.2);
  }
  near(skillNumber('akali','R','bonusAdRatio',0),.575);
  near(skillNumber('akali','R','recastBonusAdRatio',0),.575*1.2);
  near(skillNumber('akali','R','missingHpMaxBonus',0),1.5);
});

test('Lee Sin Q two-stage base/bonus AD damage +15% and W shield +25%, missing health scaling unchanged',()=>{
  for(let i=0;i<5;i++){
    near(skillNumber('leesin','Q','damage',i),[61.6,89.6,117.6,145.6,173.6][i]*1.15);
    near(skillNumber('leesin','Q','recastDamage',i),[61.6,84,106.4,128.8,151.2][i]*1.15);
    near(skillNumber('leesin','W','shield',i),[60,82,104,126,148][i]*1.25);
  }
  near(skillNumber('leesin','Q','bonusAdRatio',0),.616*1.15);
  near(skillNumber('leesin','Q','recastBonusAdRatio',0),.45*1.15);
  near(skillNumber('leesin','Q','missingHpRatio',0),.08);
});

test('Xin Zhao Q and W damage +15% and 5% level AS growth, preserving base and attack count',()=>{
  for(let i=0;i<5;i++){
    near(skillNumber('xinzhao','Q','bonusDmg',i),[16.8,28,39.2,50.4,61.6][i]*1.15);
    near(skillNumber('xinzhao','W','slashDmg',i),[28,39.2,50.4,61.6,72.8][i]*1.15);
    near(skillNumber('xinzhao','W','thrustDmg',i),[50.4,78.4,106.4,134.4,162.4][i]*1.15);
  }
  near(skillNumber('xinzhao','Q','bonusAdRatio',0),.224*1.15);
  near(skillNumber('xinzhao','W','slashAdRatio',0),.28*1.15);
  near(skillNumber('xinzhao','W','thrustAdRatio',0),.56*1.15);
  near(skillNumber('xinzhao','Q','attackCount',0),3);
  const room=new GameRoom(),p=hero(room,'xinzhao','blue');
  for(const level of [1,3,6,11,18]){
    p.level=level;computeStats(p,room);near(p.stats.as,.65*(1+.05*(level-1)));
  }
});
