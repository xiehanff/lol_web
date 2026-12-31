import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {CHAMPIONS,COMBAT_TUNING,FARM_GROWTH,GROWTH_WEIGHTS,basicAttackOf,growthOf,levelAttackSpeedBonus} from '../src/champions.js';
import type {ChampionId} from '../src/champions.js';

const marksmen=['vayne','ashe','lucian','missfortune','jinx'] as const;
const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);

function player(room:GameRoom,id:ChampionId){
  const ws={readyState:1,send(){}} as unknown as WebSocket,pid=room.handleConnect(ws);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team:'blue'}));
  const p=room.players.get(pid)!;
  assert.equal(p.championId,id);
  p.ranks={Q:0,W:0,E:0,R:0};return p;
}

test('all five ADC retain monotonic 1–18 base curves and the enhanced attack-speed endpoint',()=>{
  const endpoints={vayne:.658*(1+.0815*17),ashe:.658*(1+.07*17),lucian:.804*(1+.059*17),missfortune:.64*(1+.068*17),jinx:.64*(1+.081*17)};
  for(const id of marksmen){
    const room=new GameRoom(),p=player(room,id);
    const def=CHAMPIONS[id],aa=basicAttackOf(id);
    let previous=p.stats;
    for(let level=1;level<=18;level++){
      p.level=level;computeStats(p,room);
      near(p.stats.ad,def.ad+def.adPerLv*(level-1));
      near(p.stats.as,aa.as*(1+levelAttackSpeedBonus(id,level)));
      assert.equal(p.stats.maxHp,Math.round(def.hp+def.hpPerLv*(level-1)));
      if(level>1){
        assert.ok(p.stats.ad>previous.ad&&p.stats.as>previous.as&&p.stats.maxHp>previous.maxHp&&p.stats.armor>previous.armor&&p.stats.mr>previous.mr);
      }
      previous=p.stats;
    }
    near(p.stats.as,endpoints[id]);
    assert.equal(aa.asGrowthExponent,{vayne:1.30,ashe:1.15,lucian:1.25,missfortune:1.15,jinx:1.4}[id]);
  }
});

test('ADC mixed participation and farm stack once, respect the cap and do not alter attack range',()=>{
  for(const id of marksmen){
    const room=new GameRoom(),p=player(room,id),def=CHAMPIONS[id],g=growthOf(id).perKill;
    p.level=18;p.kills=8;p.assists=10;p.turretKills=2;p.turretAssists=1;p.cs=80;p.cannonCs=0;
    const points=8*GROWTH_WEIGHTS.kill+10*GROWTH_WEIGHTS.assist+2*GROWTH_WEIGHTS.turretKill+GROWTH_WEIGHTS.turretAssist;
    computeStats(p,room);
    near(p.stats.ad,def.ad+def.adPerLv*17+points*g.bonusAd+80*FARM_GROWTH.bonusAd);
    near(p.stats.as,basicAttackOf(id).as*(1+levelAttackSpeedBonus(id,18)+points*g.attackSpeedPct+80*FARM_GROWTH.attackSpeedPct));
    near(p.stats.armor,def.armor+def.armorPerLv*17+points*g.armor+80*FARM_GROWTH.armor);
    near(p.stats.range,basicAttackOf(id).range);
    const once={...p.stats};computeStats(p,room);assert.deepEqual(p.stats,once);
    p.kills=1000;computeStats(p,room);
    near(p.stats.as,COMBAT_TUNING.maxAttackSpeed);
  }
});

test('five marksmen and Akali lose only 10% rounded base HP, keeping their level growth',()=>{
  for(const [id,old,growth] of [
    ['vayne',550,90],['ashe',600,92],['lucian',575,91],
    ['missfortune',615,94],['jinx',590,94],['akali',585,94],
  ] as const){
    const room=new GameRoom(),p=player(room,id),base=Math.round(old*.9);
    assert.equal(CHAMPIONS[id].hp,base);assert.equal(CHAMPIONS[id].hpPerLv,growth);
    for(const level of [1,3,6,11,16,18]){
      p.level=level;computeStats(p,room);
      assert.equal(p.stats.maxHp,base+growth*(level-1),id+' level '+level);
    }
  }
});
