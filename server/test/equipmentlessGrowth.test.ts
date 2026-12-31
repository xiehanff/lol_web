import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats,applyDamage} from '../src/combat.js';
import {cooldownSeconds} from '../src/growthStats.js';
import {DT,LANE_Y} from '../src/constants.js';
import {basicAttackOf,COMBAT_TUNING,GROWTH_CAPS,type ChampionId} from '../src/champions.js';

function player(room:GameRoom,id:ChampionId,team:'blue'|'red',level:number,x:number){
  const ws={readyState:1,send(){}} as unknown as WebSocket,pid=room.handleConnect(ws);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid)!;
  p.level=level;p.ranks=level===6?{Q:3,W:1,E:1,R:1}:level===11?{Q:5,W:3,E:1,R:2}:level===16?{Q:5,W:5,E:3,R:3}:{Q:5,W:5,E:5,R:3};
  p.x=x;p.y=LANE_Y;p.mp=id==='tryndamere'?0:p.stats.maxMp;
  computeStats(p,room);p.hp=p.stats.maxHp;
  return p;
}
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const carryIds=['vayne','jinx','masteryi','tryndamere','lucian'] as const;
test('no-item carries retain early identity and gain a sustained late cadence',()=>{
  const endpoints={vayne:.658*(1+.0815*17),jinx:.64*(1+.081*17),masteryi:.68*(1+.079*17),tryndamere:.66*(1+.048*17),lucian:.804*(1+.059*17)};
  for(const id of carryIds){
    const speeds=[],hits=[];
    for(const level of [6,11,16,18]){
      const room=new GameRoom(),p=player(room,id,'blue',level,3000),target=player(room,'maokai','red',level,3000+(basicAttackOf(id).range>200?200:50));
      room.nextWaveTime=Infinity;room.minions.clear();room.structures.clear();room.relics=[];
      target.hp=50000;target.stats.maxHp=50000;
      speeds.push(p.stats.as);
      let count=0;
      const launch=room.firePlayerAutoAttack.bind(room);
      room.firePlayerAutoAttack=(attacker,victim,critical)=>{if(attacker.id===p.id)count++;launch(attacker,victim,critical);};
      room.handleMessage(p.id,JSON.stringify({type:'attack',targetId:target.id}));
      for(let i=0;i<300;i++)room.step(DT);
      hits.push(count);
      assert.ok(p.stats.as<=COMBAT_TUNING.maxAttackSpeed);
    }
    near(speeds[3],endpoints[id]);
    assert.ok(speeds.every((v,i)=>i===0||v>speeds[i-1]),id+' monotonic');
    assert.ok(hits[3]>hits[0]&&hits[3]>=hits[1],id+' real attack cadence');
  }
});
test('caster late power affects actual damage and cooldown while contribution still matters',()=>{
  const targets={ahri:{haste:1.75,amp:.0175},syndra:{haste:1.6,amp:.019},veigar:{haste:1.75,amp:.016}} as const;
  for(const id of Object.keys(targets) as (keyof typeof targets)[]){
    const room=new GameRoom(),p=player(room,id,'blue',18,3000),t=player(room,'braum','red',18,3300);
    room.nextWaveTime=Infinity;
    const expect=targets[id];
    near(p.stats.abilityHaste,expect.haste*17);near(p.stats.skillAmpPct,expect.amp*17);
    near(cooldownSeconds(p,10),10/(1+expect.haste*17/100));
    t.hp=t.stats.maxHp;
    const hp=t.hp;
    const dmg=applyDamage(room,p,t,100,'magic','skill');
    near(dmg,100*(1+expect.amp*17)*100/(100+t.stats.mr));near(hp-t.hp,dmg);
    p.kills=1;p.deaths=9;p.assists=2;p.cs=60;computeStats(p,room);const behind={...p.stats};
    p.kills=9;p.deaths=1;p.assists=5;p.turretKills=2;p.turretAssists=1;p.cs=120;computeStats(p,room);
    assert.ok(p.stats.skillAmpPct>behind.skillAmpPct&&p.stats.abilityHaste>behind.abilityHaste&&p.stats.maxHp>behind.maxHp);
  }
});
test('9-1 outperforms 1-9 at the same level even without items and caps still hold',()=>{
  for(const id of carryIds){
    const room=new GameRoom(),p=player(room,id,'blue',18,3000);
    p.kills=1;p.deaths=9;p.assists=2;p.cs=60;computeStats(p,room);
    const dps=()=>p.stats.as*p.stats.ad*(1+p.stats.critChancePct*(GROWTH_CAPS.critDamageMultiplier-1));
    const behind=dps();
    p.kills=9;p.deaths=1;p.assists=5;p.turretKills=2;p.turretAssists=1;p.cs=120;computeStats(p,room);
    assert.ok(dps()>behind*1.35,id+' advantage must not vanish');
    if(id==='vayne')assert.ok(dps()>behind*1.6);
    p.kills=10000;computeStats(p,room);
    assert.equal(p.stats.as,COMBAT_TUNING.maxAttackSpeed);
    assert.ok(p.stats.critChancePct<=GROWTH_CAPS.maxCritChancePct);
  }
});
