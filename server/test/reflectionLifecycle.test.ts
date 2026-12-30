import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyDamage,computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {addZone,abilitySnapshot,detonateZone,launchLine,updateAbilityRuntime} from '../src/heroRuntime.js';
import {updateMinions} from '../src/roomWorld.js';
import {DT,LANE_Y} from '../src/constants.js';
import type {ChampionId} from '../src/champions.js';

function player(room:GameRoom,championId:ChampionId,team:'blue'|'red',x:number){
  const ws={readyState:1,send(){}} as unknown as WebSocket,id=room.handleConnect(ws);
  room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team}));
  const p=room.players.get(id)!;p.x=x;p.y=LANE_Y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};
  computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;return p;
}
const shield=(room:GameRoom,p:ReturnType<typeof player>)=>{
  assert.ok(executeCast(room,p,'E',p.x,p.y,p.id));assert.ok(p.shields.some(s=>s.reflect?.ratio===1));
};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
function spawn(room:GameRoom,p:ReturnType<typeof player>){
  // Actual R cast while enemies are far outside its impact radius.
  assert.ok(executeCast(room,p,'R',p.x+150,p.y));
  const m=[...room.minions.values()].find(m=>m.summon?.ownerId===p.id)!;assert.ok(m);
  p.x=m.x-700;p.y=LANE_Y;
  return m;
}

test('reflected Tibbers melee damage goes to the actual summon, owner retains damage credit',()=>{
  const room=new GameRoom(),caster=player(room,'annie','blue',2900),defender=player(room,'annie','red',4500);
  const m=spawn(room,caster);defender.x=m.x+30;defender.y=m.y;shield(room,defender);
  const hp=m.hp,ownerHp=caster.hp,ownerDamage=caster.damageDealt,shieldHp=defender.shields.reduce((a,s)=>a+s.amount,0),defenderHp=defender.hp;
  m.summon!.auraTimer=0;m.aaCooldown=0;
  updateMinions(room,DT);
  const actual=shieldHp-defender.shields.reduce((a,s)=>a+s.amount,0)+defenderHp-defender.hp;
  assert.ok(actual>0);near(hp-m.hp,actual);near(caster.hp,ownerHp);
  assert.ok(caster.damageDealt>ownerDamage);assert.equal(defender.recentDamagers.has(caster.id),true);assert.equal(defender.recentDamagers.has(m.id),false);
  assert.equal(defender.cs,0);assert.equal(defender.kills,0);
});

test('aura reflection can kill the attacking summon mid-tick; no further target or melee damage from the corpse',()=>{
  const room=new GameRoom(),caster=player(room,'annie','blue',2900),first=player(room,'annie','red',4500),second=player(room,'garen','red',4600);
  const m=spawn(room,caster);first.x=m.x+70;second.x=m.x+100;first.y=second.y=m.y;shield(room,first);
  m.hp=1;m.summon!.auraTimer=10;m.aaCooldown=0;
  const hp=second.hp,ownerHp=caster.hp,firstShield=first.shields[0].amount;
  updateMinions(room,DT);
  assert.equal(m.alive,false);assert.equal(room.minions.has(m.id),false);near(second.hp,hp);near(caster.hp,ownerHp);
  assert.ok(first.shields.length===0||first.shields[0].amount<firstShield);
  assert.equal(second.recentDamagers.has(caster.id),false);assert.equal(first.recentDamagers.has(caster.id),true);
  assert.equal(first.cs,0);assert.equal(first.kills,0);
});

test('Tibbers remains an actual reflecting attacker and credited killer when its owner is dead',()=>{
  const room=new GameRoom(),caster=player(room,'annie','blue',2900),defender=player(room,'annie','red',4500);
  const m=spawn(room,caster);applyDamage(room,null,caster,1e6,'true','environment');assert.equal(caster.alive,false);
  defender.x=m.x+35;defender.y=m.y;shield(room,defender);m.aaCooldown=0;
  const before=m.hp;updateMinions(room,DT);assert.ok(m.hp<before);assert.equal(caster.hp,0);
  assert.equal(defender.recentDamagers.has(caster.id),true);
  defender.shields=[];defender.hp=1;m.aaCooldown=0;
  updateMinions(room,DT);
  assert.equal(defender.alive,false);assert.equal(caster.kills,1);assert.equal(caster.hp,0);
});

test('owner-bound line aborts subsequent same-tick hits/travel/end after lethal reflect; ordinary fired line still resolves',()=>{
  for(const cancelWhenOwnerReset of [true,false]){
    const room=new GameRoom(),caster=player(room,'lux','blue',3000),first=player(room,'annie','red',3080),second=player(room,'garen','red',3120);
    shield(room,first);caster.hp=1;const hits:string[]=[];let travel=0,end=0;
    launchLine(room,caster,{tx:3300,ty:LANE_Y,range:300,radius:14,speed:3000,visual:'fixture',maxHits:2,cancelWhenOwnerReset,
      onHit:t=>{hits.push(t.id);applyDamage(room,caster,t,120,'true','skill');},onTravel:()=>{travel++;},onEnd:()=>{end++;}});
    const hp=second.hp;updateAbilityRuntime(room,.12);
    assert.equal(caster.alive,false);
    assert.deepEqual(hits,cancelWhenOwnerReset?[first.id]:[first.id,second.id]);
    if(cancelWhenOwnerReset){near(second.hp,hp);assert.equal(travel,0);assert.equal(end,0);}
    else{near(second.hp,hp-120);assert.equal(travel,1);assert.equal(end,1);}
    assert.equal(abilitySnapshot(room,'blue').projectiles.length,0);
  }
});

test('actual Lux Q remains a committed ordinary projectile even after caster dies to first target reflection',()=>{
  const room=new GameRoom(),caster=player(room,'lux','blue',3000),first=player(room,'annie','red',3080),second=player(room,'garen','red',3120);
  shield(room,first);caster.hp=1;assert.ok(executeCast(room,caster,'Q',3300,LANE_Y));const hp=second.hp;
  updateAbilityRuntime(room,.2);
  assert.equal(caster.alive,false);assert.ok(second.hp<hp);assert.ok(second.rootRemaining>0);assert.equal(caster.heroMarks.size,0);
});

test('owner-bound zone cannot run expiration or manual detonation after reset within tick',()=>{
  for(const flag of [true,false]){
    const room=new GameRoom(),caster=player(room,'lux','blue',3000),defender=player(room,'annie','red',3070);shield(room,defender);caster.hp=1;
    let end=0;addZone(room,caster,{x:caster.x,y:caster.y,radius:60,duration:DT,visual:'fixture-zone',cancelWhenOwnerReset:flag,onTick:()=>applyDamage(room,caster,defender,100,'true','skill'),onEnd:()=>{end++;}});
    updateAbilityRuntime(room,DT);assert.equal(caster.alive,false);assert.equal(end,flag?0:1);
    assert.equal(abilitySnapshot(room,'blue').zones.length,0);
  }
  const room=new GameRoom(),caster=player(room,'lux','blue',3000);let end=0;
  addZone(room,caster,{x:caster.x,y:caster.y,radius:60,duration:10,visual:'old',cancelWhenOwnerReset:true,onEnd:()=>{end++;}});
  applyDamage(room,null,caster,1e6,'true','environment');assert.equal(detonateZone(room,caster,'old'),false);assert.equal(end,0);
});

test('melee attacker killed by reflect does not regain an animation timer after death',()=>{
  const room=new GameRoom(),attacker=player(room,'garen','blue',3000),defender=player(room,'annie','red',3060);
  shield(room,defender);attacker.hp=1;room.handleMessage(attacker.id,JSON.stringify({type:'attack',targetId:defender.id}));
  for(let i=0;i<20&&attacker.alive;i++)room.step(DT);
  assert.equal(attacker.alive,false);assert.equal(attacker.anim,'dead');assert.equal(attacker.animTimer,0);assert.equal(attacker.aaCooldown,0);
});

test('Lee Sin committed E damages both targets but cannot write fresh marks or recast state into dead life',()=>{
  const room=new GameRoom(),caster=player(room,'leesin','blue',3000),first=player(room,'annie','red',3050),second=player(room,'garen','red',3090);
  shield(room,first);caster.hp=1;const hp=second.hp;
  assert.ok(executeCast(room,caster,'E',caster.x,caster.y));assert.equal(caster.alive,false);
  assert.ok(second.hp<hp);assert.equal(caster.heroMarks.size,0);assert.equal(caster.heroState.leeERemaining??0,0);
});

test('Morgana initial R reflection death does not leave a new mark, continuing chain or extra target hit',()=>{
  const room=new GameRoom(),caster=player(room,'morgana','blue',3000),first=player(room,'annie','red',3050),second=player(room,'garen','red',3090);
  shield(room,first);caster.hp=1;const hp=second.hp;
  assert.ok(executeCast(room,caster,'R'));assert.equal(caster.alive,false);near(second.hp,hp);
  assert.equal(caster.heroMarks.size,0);assert.equal(caster.heroState.morganaR??0,0);
  assert.ok(!abilitySnapshot(room,'blue').zones.some(z=>z.visual==='morgana_r'));
});
