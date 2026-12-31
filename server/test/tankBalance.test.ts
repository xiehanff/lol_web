import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {CHAMPIONS,FARM_GROWTH,growthOf,type ChampionId} from '../src/champions.js';
import {growthPoints} from '../src/growthStats.js';

const tanks={
  braum:{base:737,perLevel:147,perPoint:34,lateHp:55,lateArmor:2.5,lateMr:3},
  leona:{base:715,perLevel:143,perPoint:33,lateHp:52,lateArmor:2.5,lateMr:2.8},
  maokai:{base:726,perLevel:141,perPoint:33,lateHp:55,lateArmor:2,lateMr:3},
  blitzcrank:{base:715,perLevel:145,perPoint:33,lateHp:45,lateArmor:2,lateMr:2.5},
  malphite:{base:708,perLevel:145,perPoint:36,lateHp:50,lateArmor:2,lateMr:3},
} as const;
const tankIds=Object.keys(tanks) as (keyof typeof tanks)[];
const levels=[3,6,11,12,18] as const;
const lateLevels=(lv:number)=>Math.max(0,lv-11);

function player(id:ChampionId){
  const room=new GameRoom(),ws={readyState:1,send(){}} as unknown as WebSocket,pid=room.handleConnect(ws);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team:'blue'}));
  const p=room.players.get(pid)!;
  assert.equal(p.championId,id);
  p.ranks={Q:0,W:0,E:0,R:0};
  return {room,p};
}

test('tanks gain ~10% base and linear HP; after level 11 have role-specific HP and dual resistance growth',()=>{
  for(const id of tankIds){
    const expected=tanks[id],{room,p}=player(id);
    assert.equal(CHAMPIONS[id].hp,expected.base);
    assert.equal(CHAMPIONS[id].hpPerLv,expected.perLevel);
    assert.equal(growthOf(id).perKill.maxHp,expected.perPoint);
    for(let level=1;level<=18;level++){
      p.level=level;computeStats(p,room);
      assert.equal(p.stats.maxHp,expected.base+expected.perLevel*(level-1)+expected.lateHp*lateLevels(level),id+' at level '+level);
      assert.equal(p.stats.armor,CHAMPIONS[id].armor+CHAMPIONS[id].armorPerLv*(level-1)+expected.lateArmor*lateLevels(level));
      assert.equal(p.stats.mr,CHAMPIONS[id].mr+CHAMPIONS[id].mrPerLv*(level-1)+expected.lateMr*lateLevels(level));
    }
  }
});

test('equal-level tanks have a distinct health advantage over the strongest fighter HP curve',()=>{
  const fighter=player('garen');
  for(const id of tankIds){
    const {room,p}=player(id);
    for(const level of levels){
      p.level=level;fighter.p.level=level;computeStats(p,room);computeStats(fighter.p,fighter.room);
      const minimumLead=level===3?90:level===6?175:level<=12?300:800;
      assert.ok(p.stats.maxHp-fighter.p.stats.maxHp>=minimumLead,id+' at level '+level);
    }
  }
});

test('weighted participation and farming still add only their existing health rewards',()=>{
  const awards=[
    {points:0,kills:0,assists:0,turretKills:0,turretAssists:0},
    {points:5,kills:0,assists:10,turretKills:0,turretAssists:0},
    {points:10,kills:4,assists:6,turretKills:3,turretAssists:2},
    {points:20,kills:8,assists:12,turretKills:6,turretAssists:4},
  ];
  for(const id of tankIds){
    const expected=tanks[id],{room,p}=player(id);
    p.cs=20;p.cannonCs=3;
    for(const level of levels){
      p.level=level;
      for(const {points,...counters} of awards){
        Object.assign(p,counters);
        assert.ok(Math.abs(growthPoints(p)-points)<1e-9);
        computeStats(p,room);
        const base=expected.base+expected.perLevel*(level-1)+expected.lateHp*lateLevels(level);
        const farm=(20+2*3)*FARM_GROWTH.maxHp;
        assert.equal(p.stats.maxHp,Math.round(base+farm+points*expected.perPoint),id+' at level '+level+' / '+points+' points');
      }
    }
  }
});
