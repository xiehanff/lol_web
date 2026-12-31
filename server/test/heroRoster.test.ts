import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {applyCC, computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {DT,LANE_Y} from '../src/constants.js';
import {CHAMPIONS, getChampionCatalog, getSkillGeometry} from '../src/champions.js';

test('all twenty-seven heroes are registered, new ranged AA shorter than tower range',()=>{
 const catalog=getChampionCatalog();
 assert.equal(Object.keys(catalog).length,27);
 for(const id of Object.keys(catalog))assert.equal(Object.keys(catalog[id].skills).length,5);
 assert.equal(CHAMPIONS.vayne.range,340);assert.equal(CHAMPIONS.ashe.range,355);
 assert.equal(getSkillGeometry('lux','Q')?.kind,'line');
 assert.equal(getSkillGeometry('annie','W')?.kind,'cone');
 assert.equal(catalog.talon.name,'泰隆');assert.deepEqual(Object.keys(catalog.talon.skills),['P','Q','W','E','R']);
 assert.equal(getSkillGeometry('talon','Q')?.kind,'empower');assert.equal(getSkillGeometry('talon','W')?.kind,'cone');
 assert.equal(getSkillGeometry('talon','E')?.kind,'target');assert.equal(getSkillGeometry('talon','R')?.kind,'area');
});
test('root allows normal spells and attacks but blocks movement; silence allows movement',()=>{
 const room=new GameRoom(),ws={readyState:1,send(){}} as unknown as WebSocket;
 const id=room.handleConnect(ws);
 room.handleMessage(id,JSON.stringify({type:'join',username:'lux',championId:'lux',team:'blue'}));
 const p=room.players.get(id)!;p.x=3000;p.y=LANE_Y;computeStats(p,room);p.mp=p.stats.maxMp;
 applyCC(room,p,'root',1);
 room.handleMessage(id,JSON.stringify({type:'move',x:3200,y:LANE_Y}));room.step(DT);
 assert.equal(p.x,3000);assert.ok(executeCast(room,p,'W',3200,LANE_Y));
 p.rootRemaining=0;p.animTimer=0;applyCC(room,p,'silence',1);
 assert.equal(executeCast(room,p,'E',3200,LANE_Y),false);
 room.step(DT);assert.ok(p.x>3000);
});
