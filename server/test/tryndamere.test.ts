import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import cfg from '../src/config/tryndamere.json' with {type:'json'};
import {GameRoom} from '../src/gameRoom.js';
import {applyCC,applyDamage,applyHeal,computeStats} from '../src/combat.js';
import {addShield} from '../src/heroRuntime.js';
import {executeCast} from '../src/skills.js';
import {spawnMinionWave} from '../src/roomWorld.js';
import {tryndamereKit} from '../src/tryndamereSkills.js';
import type {ChampionId} from '../src/champions.js';
import {DT,LANE_Y,BRIDGE_RIGHT,BLUE_FOUNTAIN} from '../src/constants.js';
const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=cfg.skills;
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function join(room:GameRoom,id:ChampionId,team:'blue'|'red'='blue'){
  const ws={readyState:1,send(){}} as unknown as WebSocket;
  const key=room.handleConnect(ws);
  room.handleMessage(key,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(key)!;
  assert.equal(p.championId,id);
  p.x=3000;p.y=LANE_Y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};
  computeStats(p,room);p.hp=p.stats.maxHp;
  if(id!=='tryndamere')p.mp=p.stats.maxMp;
  return p;
}
function step(room:GameRoom,n:number){for(let i=0;i<Math.ceil(n/DT);i++)room.step(DT);}

test('Tryndamere rage starts empty, actual landed AA/crit/minion kill grant rage; full rage scales crit and decays',()=>{
  const room=new GameRoom(),p=join(room,'tryndamere'),enemy=join(room,'garen','red');enemy.x+=55;
  near(p.mp,0);near(p.stats.maxMp,cfg.baseStats.mp);
  const baseCrit=p.stats.critChancePct;
  p.critProgress=0;
  room.firePlayerAutoAttack(p,enemy,false);
  near(p.mp,P.rageOnAttack);
  p.critProgress=1;p.cooldowns.E=5;
  room.firePlayerAutoAttack(p,enemy,false);
  near(p.mp,2*P.rageOnAttack+P.rageOnCrit);
  near(p.cooldowns.E,5-E.championCritRefund);
  spawnMinionWave(room);const m=[...room.minions.values()].find(t=>t.team==='red')!;
  const rage=p.mp;applyDamage(room,p,m,999999,'true','skill');
  near(p.mp,rage+P.rageOnKill);
  p.mp=cfg.baseStats.mp;computeStats(p,room);near(p.stats.critChancePct,baseCrit+P.critAtFullRage);
  tryndamereKit.tick!(room,p,P.decayDelay+1);near(p.mp,cfg.baseStats.mp-P.decayPerSecond);
});

test('Tryndamere resource does not regenerate as mana, fountain/healing give no rage, takedown gives only configured kill rage',()=>{
  const room=new GameRoom(),p=join(room,'tryndamere'),enemy=join(room,'garen','red');
  p.x=BLUE_FOUNTAIN.spawnX;p.y=BLUE_FOUNTAIN.spawnY;
  p.hp=p.stats.maxHp/2;p.mp=20;p.heroState.rageDelay=P.decayDelay;
  applyHeal(room,p,100);near(p.mp,20);
  step(room,.25);near(p.mp,20);
  p.x=3000;p.y=LANE_Y;step(room,.25);near(p.mp,20);
  enemy.x+=300;applyDamage(room,p,enemy,999999,'true','skill');
  near(p.mp,20+P.rageOnKill);
  p.mp=0;step(room,.25);near(p.mp,0);
});

test('Tryndamere Q scales missing health AD, spends all rage and heals',()=>{
  const room=new GameRoom(),p=join(room,'tryndamere');
  computeStats(p,room);const full=p.stats.ad;
  p.hp=p.stats.maxHp/2;computeStats(p,room);near(p.stats.ad,full+Q.missingHpAd[0]/2);
  p.mp=70;const before=p.hp;
  assert.ok(executeCast(room,p,'Q'));near(p.mp,0);near(p.hp-before,Q.healBase[0]+70*Q.healPerRage[0]);
});

test('Tryndamere W applies AD reduction in radius, slows foes regardless of facing, then expires',()=>{
  const room=new GameRoom(),p=join(room,'tryndamere'),away=join(room,'garen','red'),facing=join(room,'pantheon','red');
  const outside=join(room,'lux','red'),ally=join(room,'ashe','blue');
  outside.x=p.x+W.radius+outside.radius+10;ally.x=p.x+60;
  away.x+=100;away.facing=0;facing.x-=100;facing.facing=0;
  const a=away.stats.ad,b=facing.stats.ad;
  assert.ok(executeCast(room,p,'W'));computeStats(away,room);computeStats(facing,room);
  near(away.stats.ad,a-W.adReduction[0]);near(facing.stats.ad,b-W.adReduction[0]);
  near(away.slowPct,W.slowPct[0]);near(facing.slowPct,W.slowPct[0]);
  near(outside.slowPct,0);near(ally.slowPct,0);
  step(room,W.duration+DT);computeStats(away,room);near(away.stats.ad,a);near(away.slowPct,W.slowPct[0]);
  step(room,W.slowDuration-W.duration+DT);near(away.slowPct,0);near(facing.slowPct,0);
});

test('Tryndamere E sweeps actual travel once per target, rejects root, and stops at bridge bounds',()=>{
  const room=new GameRoom(),p=join(room,'tryndamere'),t=join(room,'garen','red');
  t.x+=90;const before=t.hp;p.rootRemaining=1;
  assert.equal(executeCast(room,p,'E',p.x+E.range,p.y),false);near(p.cooldowns.E,0);p.rootRemaining=0;
  const raw=E.damage[0]+p.stats.bonusAd*E.bonusAdRatio;
  assert.ok(executeCast(room,p,'E',p.x+E.range,p.y));
  // Use the authoritative dash updater directly to avoid nearby unit collision/regen.
  while(p.dash)room.step(DT);
  const damage=raw*(1+p.stats.skillAmpPct)*100/(100+t.stats.armor);
  // Normal passive HP regen may restore a fraction during the remaining dash.
  assert.ok(before-t.hp>damage*.9&&before-t.hp<=damage+1);
  p.cooldowns.E=0;p.x=BRIDGE_RIGHT-p.radius-20;p.y=LANE_Y;
  assert.ok(executeCast(room,p,'E',p.x+E.range,p.y));step(room,.5);
  assert.ok(p.x<=BRIDGE_RIGHT-p.radius+1e-6);
});

test('Tryndamere R is castable through stun, preserves HP floor after shields, expires, then death clears rage',()=>{
  const room=new GameRoom(),p=join(room,'tryndamere'),enemy=join(room,'garen','red');
  p.hp=15;assert.ok(applyCC(room,p,'stun',1,0,enemy.id));
  assert.ok(applyCC(room,p,'root',1,0,enemy.id));
  assert.ok(applyCC(room,p,'silence',1,0,enemy.id));
  assert.equal(executeCast(room,p,'Q'),false);
  assert.ok(executeCast(room,p,'R'));assert.ok(p.ccHardRemaining>0);
  near(p.mp,R.rageGain[0]);addShield(p,40,2);
  applyDamage(room,enemy,p,99999,'true','skill');near(p.hp,R.healthFloor);near(p.shields.length,0);assert.ok(p.alive);
  tryndamereKit.tick!(room,p,R.duration+DT);
  applyDamage(room,enemy,p,99999,'true','skill');assert.equal(p.alive,false);near(p.mp,0);
});
