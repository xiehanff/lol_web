import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import { GameRoom } from '../src/gameRoom.js';
import { applyCC, applyDamage, computeStats } from '../src/combat.js';
import { executeCast } from '../src/skillCasts.js';
import { firePlayerAutoAttack } from '../src/roomPlayers.js';
import { updateAbilityRuntime } from '../src/heroRuntime.js';
import { updateProjectiles } from '../src/roomWorld.js';
import { DT, LANE_Y } from '../src/constants.js';
import config from '../src/config/missfortune.json' with { type:'json' };
import { missfortuneKit as kit } from '../src/missfortuneSkills.js';
const {P,Q,W,E,R}=config.skills;
function player(room:GameRoom,team:'blue'|'red'='blue'){
  const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId:team==='blue'?'missfortune':'vayne',team}));
  const p=room.players.get(id)!;
  assert.equal(p.championId,team==='blue'?'missfortune':'vayne');
  p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.x=3000;p.y=LANE_Y;p.mp=1000;computeStats(p,room);
  return p;
}
function projectiles(room:GameRoom,seconds:number){
  for(let i=0;i<Math.ceil(seconds/DT);i++)updateProjectiles(room,DT);
}
const near=(a:number,b:number,tol=.001)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
test('MF true attacks switch target bonus once; repeated AA is normal damage',()=>{
  const room=new GameRoom(),p=player(room),a=player(room,'red'),b=player(room,'red');
  a.x+=90;b.x+=120;
  const hp=a.hp,bonus=p.stats.ad*(P.params.bonusAdRatio+(p.level-1)*P.params.bonusPerLevel);
  const base=p.stats.ad;
  firePlayerAutoAttack(room,p,a);projectiles(room,.3);
  near(a.hp,hp-(base+bonus)*100/(100+a.stats.armor));
  firePlayerAutoAttack(room,p,a);projectiles(room,.3);
  near(a.hp,hp-(2*base+bonus)*100/(100+a.stats.armor));
  firePlayerAutoAttack(room,p,b);projectiles(room,.3);
  const hp2=a.hp;firePlayerAutoAttack(room,p,a);projectiles(room,.3);
  near(a.hp,hp2-(base+bonus)*100/(100+a.stats.armor));
});
test('MF Q doubles up to enemy behind first target, not side or front',()=>{
  const room=new GameRoom(),p=player(room),a=player(room,'red'),b=player(room,'red'),off=player(room,'red');
  a.x+=125;b.x+=240;off.x+=75;off.y+=50;
  const hpA=a.hp,hpB=b.hp,hpOff=off.hp;
  assert.ok(executeCast(room,p,'Q',a.x,a.y,a.id));
  projectiles(room,1);
  assert.ok(a.hp<hpA&&b.hp<hpB);near(off.hp,hpOff);
  assert.equal(p.heroTarget,b.id);
});
test('MF W loses passive speed after enemy hit; active provides temporary speed and AS',()=>{
  const room=new GameRoom(),p=player(room),enemy=player(room,'red');
  computeStats(p,room);const passiveMs=p.stats.ms,baseAs=p.stats.as;
  applyDamage(room,enemy,p,10,'true','aa');computeStats(p,room);
  near(passiveMs,p.stats.ms*(1+W.params.passiveMovePct[0]));
  const baseMs=p.stats.ms;
  assert.ok(executeCast(room,p,'W'));near(p.stats.as,baseAs*(1+W.params.attackSpeedPct[0]));near(p.stats.ms,baseMs*(1+W.params.activeMovePct));
  kit.tick!(room,p,W.params.duration+.1);computeStats(p,room);
  near(p.stats.as,baseAs);near(p.stats.ms,baseMs);
  kit.tick!(room,p,W.params.passiveDelay);computeStats(p,room);near(p.stats.ms,passiveMs);
});
test('MF E creates timed damage and slow only inside zone',()=>{
  const room=new GameRoom(),p=player(room),target=player(room,'red'),off=player(room,'red');
  target.x+=200;off.x=target.x;off.y+=E.params.radius+off.radius+5;
  const hp=target.hp,offHp=off.hp;
  assert.ok(executeCast(room,p,'E',target.x,target.y));
  for(let i=0;i<Math.ceil(E.params.duration/DT);i++)updateAbilityRuntime(room,DT);
  const expected=E.params.damage[0]*(1+p.stats.skillAmpPct)*100/(100+target.stats.mr);
  near(target.hp,hp-expected);near(off.hp,offHp);
  near(target.slowPct,E.params.slowPct[0]);
});
test('MF R entire cone channel wave count; other spells blocked while channeling',()=>{
  const room=new GameRoom(),p=player(room),target=player(room,'red'),off=player(room,'red');
  target.x+=200;target.hp=5000;off.x-=100;
  const hp=target.hp,offHp=off.hp;
  assert.ok(executeCast(room,p,'R',p.x+R.params.range,p.y));
  assert.equal(executeCast(room,p,'W'),false);
  assert.equal(kit.canAttack!(p),false);
  for(let i=0;i<Math.ceil(R.params.duration/DT)+1;i++)kit.tick!(room,p,DT);
  const expected=p.stats.ad*R.params.damageAdRatio[0]*R.params.waves[0]*(1+p.stats.skillAmpPct)*100/(100+target.stats.armor);
  near(target.hp,hp-expected);near(off.hp,offHp);
  assert.equal(kit.canAttack!(p),true);
});
test('MF R hard CC and user movement each cancel the channel without refund',()=>{
  const room=new GameRoom(),p=player(room),target=player(room,'red');
  target.x+=200;target.hp=5000;
  assert.ok(executeCast(room,p,'R',target.x,target.y));
  kit.tick!(room,p,.4);
  const hp=target.hp;
  applyCC(room,p,'stun',1,0,target.id);
  kit.tick!(room,p,DT);
  assert.equal(kit.canAttack!(p),true);kit.tick!(room,p,3);near(target.hp,hp);
  p.ccHardRemaining=0;p.cooldowns.R=0;
  assert.ok(executeCast(room,p,'R',target.x,target.y));
  room.handleMessage(p.id,JSON.stringify({type:'move',x:p.x-100,y:p.y}));
  assert.equal(kit.canAttack!(p),true);kit.tick!(room,p,3);near(target.hp,hp);
  assert.ok(p.cooldowns.R>0);
});

test('MF Q lethal first shot multiplies bounce base damage, but not separate passive bonus',()=>{
  const room=new GameRoom(),p=player(room),a=player(room,'red'),b=player(room,'red');
  a.x+=120;b.x+=230;a.hp=1;
  const base=Q.params.damage[0]+p.stats.ad*Q.params.adRatio;
  const bonus=p.stats.ad*(P.params.bonusAdRatio+(p.level-1)*P.params.bonusPerLevel);
  const hp=b.hp;
  assert.ok(executeCast(room,p,'Q',a.x,a.y,a.id));
  // First hit may grant AD/growth before calculating passive on the second target.
  projectiles(room,1);
  assert.equal(a.alive,false);
  assert.ok(hp-b.hp> (base+bonus)*(1+p.stats.skillAmpPct)*100/(100+b.stats.armor));
  const currentBonus=p.stats.ad*(P.params.bonusAdRatio+(p.level-1)*P.params.bonusPerLevel);
  near(b.hp,hp-(base*Q.params.bounceKillMultiplier+currentBonus)*(1+p.stats.skillAmpPct)*100/(100+b.stats.armor));
});
