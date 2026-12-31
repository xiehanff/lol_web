import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyDamage,computeStats} from '../src/combat.js';
import {executeCast,updatePlayerDash} from '../src/skills.js';
import {spawnMinionWave,updateProjectiles} from '../src/roomWorld.js';
import {VAYNE_Q,VAYNE_R,COMBAT_TUNING,type ChampionId} from '../src/champions.js';
import {DT,LANE_Y} from '../src/constants.js';
import lucian from '../src/config/lucian.json' with {type:'json'};

const E=lucian.skills.E.params;
const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
function player(room:GameRoom,id:ChampionId,team:'blue'|'red',x=3000,points=0,cs=0){
  const ws={readyState:1,send(){}} as unknown as WebSocket,pid=room.handleConnect(ws);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;
  assert.equal(p.championId,id);
  p.level=18;p.ranks={Q:5,W:5,E:5,R:3};p.x=x;p.y=LANE_Y;p.kills=points;p.cs=cs;
  computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return p;
}
function duel(id:'vayne'|'lucian',points=0,cs=0){
  const room=new GameRoom(),p=player(room,id,'blue',3000,points,cs),target=player(room,'maokai','red',3250,points,cs);
  room.nextWaveTime=Infinity;room.minions.clear();room.relics=[];room.structures.clear();
  return {room,p,target};
}
function drainDash(room:GameRoom,p:ReturnType<typeof player>){
  for(let i=0;i<90&&p.dash;i++)updatePlayerDash(room,p,DT);
  assert.equal(p.dash,null);
}

test('Vayne bare and farmed late AS plus R actually alter the attack scheduler and W three-hit cadence',()=>{
  for(const [points,cs] of [[0,0],[10,100]]){
    const runs=[false,true].map(useR=>{
      const {room,p,target}=duel('vayne',points,cs);
      const base=p.stats.as;
      let hits=0,procs=0;
      const fire=room.firePlayerAutoAttack.bind(room),emit=room.emitEffect.bind(room);
      room.firePlayerAutoAttack=(owner,victim,flag)=>{if(owner.id===p.id)hits++;fire(owner,victim,flag);};
      room.emitEffect=event=>{if(event.kind==='vayne_w_proc')procs++;emit(event);};
      if(useR){assert.ok(executeCast(room,p,'R'));computeStats(p,room);near(p.stats.as,Math.min(COMBAT_TUNING.maxAttackSpeed,base*(1+VAYNE_R.attackSpeedBonusPct[2])));}
      room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:target.id}));
      const hp=target.hp;
      for(let i=0;i<180;i++)room.step(DT);
      assert.ok(hits>=8,'late marksman needs a real sustained firing cadence');
      assert.ok(procs>=2,'the real projectile hit path must trigger the silver-bolt cycle');
      assert.ok(target.alive,'stationary equal-growth tank remains survivable over a six-second AA-only window');
      return{base,hits,procs,damage:hp-target.hp};
    });
    near(runs[0].base,.658*(1+.0815*17+points*.05+cs*.001));
    assert.ok(runs[1].hits>runs[0].hits&&runs[1].procs>=runs[0].procs);
    assert.ok(runs[1].damage>runs[0].damage);
  }
});
test('Vayne R attack speed all ranks, expiry and 2.5 hard cap',()=>{
  const {room,p}=duel('vayne');
  const base=p.stats.as;
  near(base,.658*(1+.0815*17));
  for(let rank=1;rank<=3;rank++){
    p.ranks.R=rank;p.cooldowns.R=0;p.mp=p.stats.maxMp;
    assert.ok(executeCast(room,p,'R'));
    computeStats(p,room);near(p.stats.as,base*(1+VAYNE_R.attackSpeedBonusPct[rank-1]));
    p.vayneRRemaining=DT/2;room.step(DT);near(p.stats.as,base);
  }
  p.kills=1000;p.vayneRRemaining=1;computeStats(p,room);near(p.stats.as,2.5);
});
test('Vayne Q champion impact refund occurs after launch and clamps at zero',()=>{
  const {room,p,target}=duel('vayne');
  p.cooldowns.Q=1.5;
  room.firePlayerAutoAttack(p,target,false);
  near(p.cooldowns.Q,1.5); // no refund until impact
  updateProjectiles(room,1);near(p.cooldowns.Q,1.5-VAYNE_Q.championHitRefund);
  p.cooldowns.Q=.1;
  room.firePlayerAutoAttack(p,target,false);updateProjectiles(room,1);near(p.cooldowns.Q,0);
});
test('Vayne old pre-Q missile cannot spend an unconsumed Q; empowered AA starts then reduces CD on impact',()=>{
  const {room,p,target}=duel('vayne');
  room.firePlayerAutoAttack(p,target,false);
  assert.ok(executeCast(room,p,'Q',p.x+90,p.y));
  assert.equal(p.vayneQWaitingCd,true);
  updateProjectiles(room,1);
  assert.equal(p.vayneQWaitingCd,true);near(p.cooldowns.Q,0);
  drainDash(room,p);
  room.firePlayerAutoAttack(p,target,false);
  assert.equal(p.vayneQWaitingCd,false);
  const started=p.cooldowns.Q;
  assert.ok(started>0);
  updateProjectiles(room,1);near(p.cooldowns.Q,started-VAYNE_Q.championHitRefund);
});
test('Lucian ordinary AA against a hero reduces E only at actual impact; passive dual shot uses only its old per-shot refund',()=>{
  const {room,p,target}=duel('lucian');
  p.cooldowns.E=5;
  room.firePlayerAutoAttack(p,target,false);near(p.cooldowns.E,5);
  updateProjectiles(room,1);near(p.cooldowns.E,5-E.basicChampionHitRefund);
  p.cooldowns.E=0;
  assert.ok(executeCast(room,p,'E',p.x+75,p.y));drainDash(room,p);
  const start=p.cooldowns.E;
  room.firePlayerAutoAttack(p,target,false);near(p.cooldowns.E,start);
  updateProjectiles(room,1);near(p.cooldowns.E,start-2*E.passiveChampionHitRefund);
});
test('only enemy hero impacts refund cooldowns; minions, structures, missed shots and previous lives do not',()=>{
  for(const id of ['vayne','lucian'] as const){
    const skill=id==='vayne'?'Q':'E';
    for(const reason of ['minion','tower','deadTarget','blind','oldLife'] as const){
      const room=new GameRoom(),p=player(room,id,'blue'),target=player(room,'maokai','red',3250);
      let victim:Parameters<GameRoom['firePlayerAutoAttack']>[1]=target;
      if(reason==='minion'){
        spawnMinionWave(room);victim=[...room.minions.values()].find(m=>m.team==='red')!;victim.x=p.x+200;victim.y=p.y;
      }else if(reason==='tower'){
        victim=room.structures.get('red_turret')!;p.x=victim.x-200;p.y=victim.y;
      }
      p.cooldowns[skill]=5;
      if(reason==='blind')p.blindRemaining=1;
      room.firePlayerAutoAttack(p,victim,false);
      near(p.cooldowns[skill],5);
      if(reason==='deadTarget')target.alive=false;
      if(reason==='oldLife'){
        applyDamage(room,target,p,100000,'true','skill');
        p.respawnTimer=DT;room.step(DT);assert.equal(p.alive,true);
        p.cooldowns[skill]=5;
      }
      updateProjectiles(room,1);near(p.cooldowns[skill],5);
    }
  }
});
test('Lucian passive shots hit a minion without either champion refund path',()=>{
  const {room,p}=duel('lucian');
  spawnMinionWave(room);const m=[...room.minions.values()].find(m=>m.team==='red'&&m.minionType==='melee')!;
  m.x=p.x+210;m.y=p.y;
  assert.ok(executeCast(room,p,'E',p.x+75,p.y));drainDash(room,p);
  const before=p.cooldowns.E;
  room.firePlayerAutoAttack(p,m,false);updateProjectiles(room,1);
  near(p.cooldowns.E,before);
  assert.ok(m.hp<m.maxHp);
});

test('Vayne level 18 has a useful floor but a 9-1 lead earns stronger AA and R than 1-9',()=>{
  const low=duel('vayne',1,60),high=duel('vayne',9,120);
  low.p.deaths=9;low.p.assists=2;
  high.p.deaths=1;high.p.assists=5;high.p.turretKills=2;high.p.turretAssists=1;
  computeStats(low.p,low.room);computeStats(high.p,high.room);
  near(low.p.stats.as,.658*(1+.0815*17+2*.05+60*.001));
  near(high.p.stats.as,.658*(1+.0815*17+13.4*.05+120*.001));
  assert.ok(low.p.stats.as>=1.6&&low.p.stats.as<1.7);
  assert.ok(high.p.stats.as>2);
  const dps=(p:typeof low.p)=>p.stats.as*p.stats.ad*(1+.75*p.stats.critChancePct);
  assert.ok(dps(high.p)>dps(low.p)*1.6,'a strong lead must remain meaningful at equal level');
  for(const {room,p} of [low,high]){assert.ok(executeCast(room,p,'R'));computeStats(p,room);}
  assert.ok(low.p.stats.as<2.1);near(high.p.stats.as,2.5);
});
