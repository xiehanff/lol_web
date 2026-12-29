import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextVersion,validateVersion,addRelease} from '../game-version.mjs';
const initial='# 更新日志\n\n## [1.0.4] - 2026-12-29\n\n- 旧补丁\n';
test('major releases clear patches; patches preserve major',()=>{
 assert.equal(nextVersion('1.0.4','patch'),'1.0.5');
 assert.equal(nextVersion('1.0.4','major'),'2.0.0');
 assert.throws(()=>nextVersion('1.1.0','patch'));
 assert.throws(()=>nextVersion('1.0.0','minor'));
});
test('new entry retains previous entries and validates single source of truth',()=>{
 const next=addRelease(initial,'2.0.0',['新增英雄','更新玩法'],'2026-12-30');
 assert.match(next,/## \[2\.0\.0\] - 2026-12-30\n\n- 新增英雄\n- 更新玩法/);
 assert.ok(next.includes('## [1.0.4] - 2026-12-29'));
 validateVersion('2.0.0',next);
 assert.throws(()=>validateVersion('1.0.4',next));
 assert.throws(()=>addRelease(initial,'1.0.5',[]));
 assert.throws(()=>addRelease(initial,'1.0.5',['  ']));
 assert.throws(()=>addRelease(initial,'1.0.5',['一\n二']));
});
