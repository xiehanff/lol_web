import test from 'node:test';
import assert from 'node:assert/strict';
import {getWorldStructureFrame} from '../src/worldUnitArt.ts';

test('world structures map to isolated team and ruin frames at unchanged visual footprints',()=>{
  assert.deepEqual(getWorldStructureFrame('turret','blue',true),{col:0,row:0,size:144,foot:24});
  assert.deepEqual(getWorldStructureFrame('turret','red',true),{col:0,row:1,size:144,foot:24});
  assert.deepEqual(getWorldStructureFrame('nexus','blue',true),{col:1,row:0,size:144,foot:30});
  assert.deepEqual(getWorldStructureFrame('nexus','red',true),{col:1,row:1,size:144,foot:30});
  assert.equal(getWorldStructureFrame('turret','red',false).row,0);
  assert.equal(getWorldStructureFrame('nexus','red',false).row,1);
  // Never display red fragments in a destroyed blue nexus.
  const blueRuin=getWorldStructureFrame('nexus','blue',false);
  assert.equal(blueRuin.row,0);assert.equal(blueRuin.col,2);
});

test('small inhibitor uses separate blue/red standing and rubble frames',()=>{
  assert.deepEqual(getWorldStructureFrame('inhibitor','blue',true),{col:1,row:0,size:104,foot:24});
  assert.deepEqual(getWorldStructureFrame('inhibitor','red',true),{col:1,row:1,size:104,foot:24});
  assert.deepEqual(getWorldStructureFrame('inhibitor','blue',false),{col:2,row:0,size:104,foot:24});
  assert.deepEqual(getWorldStructureFrame('inhibitor','red',false),{col:2,row:1,size:104,foot:24});
});
