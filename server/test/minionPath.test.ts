import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GameRoom} from '../src/gameRoom.js';
import {DT} from '../src/constants.js';
import {spawnMinionWave,updateMinions} from '../src/roomWorld.js';

test('melee minions reach the enemy outer tower and attack rather than orbiting its collider',()=>{
  for(const team of ['blue','red'] as const){
    for(const offset of [0,50,-50]){
      const room=new GameRoom();spawnMinionWave(room);
      const m=[...room.minions.values()].find(m=>m.team===team&&m.minionType==='melee')!;
      room.minions.clear();room.minions.set(m.id,m);
      const tower=room.structures.get(team==='blue'?'red_turret':'blue_turret')!;
      m.x=tower.x+(team==='blue'?-140:140);m.y=tower.y+offset;
      const hp=tower.hp;
      for(let i=0;i<150;i++)updateMinions(room,DT);
      assert.ok(tower.hp<hp,'minion '+team+'/'+offset+' never attacked tower, d='+Math.hypot(m.x-tower.x,m.y-tower.y));
      assert.ok(Math.hypot(m.x-tower.x,m.y-tower.y)<=m.range+tower.radius+.1);
      assert.ok(Math.hypot(m.x-tower.x,m.y-tower.y)>=m.radius+tower.radius-.1);
    }
  }
});
test('melee minions still route around their own outer tower',()=>{
  for(const team of ['blue','red'] as const){
    const room=new GameRoom();spawnMinionWave(room);
    const m=[...room.minions.values()].find(m=>m.team===team&&m.minionType==='melee')!;
    room.minions.clear();room.minions.set(m.id,m);
    const tower=room.structures.get(team+'_turret')!;
    const dir=team==='blue'?1:-1;m.x=tower.x-dir*140;m.y=tower.y;
    for(let i=0;i<150;i++)updateMinions(room,DT);
    assert.ok(dir*(m.x-tower.x)>250);
  }
});
