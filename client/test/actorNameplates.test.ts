import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nameplateKey} from '../src/actorNameplates.ts';
import type {SnapshotPlayer} from '../src/protocol';
test('nameplate cache key depends on visible identity, team and raster density, not combat state',()=>{
 const p={username:'A',championName:'蔚',team:'blue',hp:100} as SnapshotPlayer;
 assert.equal(nameplateKey(p,2),nameplateKey({...p,hp:1},2));
 assert.notEqual(nameplateKey(p,2),nameplateKey(p,1));
 assert.notEqual(nameplateKey(p,2),nameplateKey({...p,team:'red'},2));
 assert.notEqual(nameplateKey(p,2),nameplateKey({...p,username:'B'},2));
});
