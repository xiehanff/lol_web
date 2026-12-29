import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getMapConfig, LANE_Y, RELIC_PICKUP_RADIUS} from '../src/constants.js';

test('narrow bridge preserves longitudinal layout and has mirrored, reachable cover',()=>{
  const m=getMapConfig();
  assert.equal(m.worldW,7200);
  assert.equal(m.bridgeBottom-m.bridgeTop,800);
  assert.equal(m.bushes.length,8);
  assert.equal(new Set(m.bushes.map(b=>b.id)).size,m.bushes.length);
  for(const b of m.bushes){
    assert.ok(b.x>=m.bridgeLeft&&b.x+b.w<=m.bridgeRight);
    assert.ok(b.y>=m.bridgeTop&&b.y+b.h<=m.bridgeBottom);
    assert.ok(b.y+b.h<LANE_Y-180||b.y>LANE_Y+180);
    assert.ok(m.bushes.some(r=>r.x===m.worldW-b.x-b.w&&r.y===b.y&&r.w===b.w&&r.h===b.h));
  }
  for(const r of m.relics){
    assert.ok(r.y-RELIC_PICKUP_RADIUS>=m.bridgeTop&&r.y+RELIC_PICKUP_RADIUS<=m.bridgeBottom);
    assert.ok(!m.bushes.some(b=>r.x>=b.x&&r.x<=b.x+b.w&&r.y>=b.y&&r.y<=b.y+b.h));
  }
  assert.equal(m.structures.filter(s=>s.kind==='turret').length,8);
  assert.equal(m.structures.filter(s=>s.kind==='inhibitor').length,2);
  for(const s of m.structures)assert.ok(s.y-s.radius>=m.bridgeTop&&s.y+s.radius<=m.bridgeBottom);
});
