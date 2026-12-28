import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyDamage,computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {DT,LANE_Y} from '../src/constants.js';
import type {ChampionId} from '../src/champions.js';
import vi from '../src/config/vi.json' with {type:'json'};
import yi from '../src/config/masteryi.json' with {type:'json'};
import akali from '../src/config/akali.json' with {type:'json'};
import trynd from '../src/config/tryndamere.json' with {type:'json'};
import {tryndamereKit} from '../src/tryndamereSkills.js';
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function player(room:GameRoom,championId:ChampionId,team:'blue'|'red',x=3000){
  const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;assert.equal(p.championId,championId);
  p.x=x;p.y=LANE_Y;p.level=18;p.ranks={Q:5,W:5,E:5,R:3};p.kills=10;p.cs=100;
  computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;room.minions.clear();return p;
}

test('Vi W proc preserves user +20% base AS but refunds shield by 3s instead of 4s',()=>{
  const room=new GameRoom(),p=player(room,'vi','blue'),target=player(room,'garen','red',3060);
  near(vi.basicAttack.as,.644*1.2);assert.equal(vi.skills.W.params.passiveCdRefund,3);
  p.viPassiveCd=8;target.hp=10000;
  for(let i=0;i<vi.skills.W.params.stackCount;i++)room.firePlayerAutoAttack(p,target,false);
  near(p.viPassiveCd,5);assert.equal(p.shields.length,0);
});

test('Yi continuous cap-AS duel cannot reduce Q to sub-four-second cooldown with no takedown',()=>{
  const room=new GameRoom(),p=player(room,'masteryi','blue'),target=player(room,'garen','red',3070);
  target.trainingDummy={ownerId:p.id,x:target.x,y:target.y};target.hp=1000000;target.stats.maxHp=1000000;
  assert.equal(yi.skills.Q.params.attackRefund,.75);assert.equal(yi.skills.R.params.takedownRefundPct,.6);
  assert.ok(executeCast(room,p,'R'));assert.ok(executeCast(room,p,'Q',target.x,target.y,target.id));
  const start=room.time;
  for(let i=0;i<600&&p.cooldowns.Q>0;i++)room.step(DT);
  assert.equal(p.stats.as,2.5);assert.equal(p.cooldowns.Q,0);assert.ok(room.time-start>=4&&room.time-start<4.6);
  assert.equal(p.kills,10);
});

test('Akali skill amp is slightly reduced only per participation point, recent E/R user tuning preserved',()=>{
  const room=new GameRoom(),p=player(room,'akali','blue');
  near(akali.growth.perLevel.skillAmpPct,.012);near(akali.growth.perKill.skillAmpPct,.017);
  near(p.stats.skillAmpPct,.012*17+.017*10);
  near(akali.skills.E.params.range,517.5);near(akali.skills.E.params.recastRange,930);
  near(akali.skills.R.params.range,275);near(akali.skills.R.params.recastRange,319);
});

test('Tryndamere max-rage Q after R lethal floor heals fixed amount, cannot recover full or extend R',()=>{
  const room=new GameRoom(),p=player(room,'tryndamere','blue'),enemy=player(room,'garen','red',3060);
  p.mp=0;assert.ok(executeCast(room,p,'R'));
  applyDamage(room,enemy,p,1e6,'true','skill');assert.equal(p.hp,1);assert.equal(p.alive,true);
  p.mp=trynd.baseStats.mp;assert.ok(executeCast(room,p,'Q'));
  near(p.hp,1+trynd.skills.Q.params.healBase[4]+trynd.baseStats.mp*trynd.skills.Q.params.healPerRage[4]);
  assert.ok(p.hp/p.stats.maxHp<.07);assert.equal(p.mp,0);
  tryndamereKit.tick!(room,p,trynd.skills.R.params.duration+.01);assert.equal(tryndamereKit.minHealth!(p),0);
  applyDamage(room,enemy,p,1e6,'true','skill');assert.equal(p.alive,false);
});
