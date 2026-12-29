import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {DT,LANE_Y} from '../src/constants.js';
import {VAYNE_R,type ChampionId} from '../src/champions.js';
import {summonerSnapshot} from '../src/summonerSpells.js';
import garen from '../src/config/garen.json' with {type:'json'};

function join(room:GameRoom,championId:ChampionId){
 const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
 room.handleMessage(id,JSON.stringify({type:'join',username:id,championId,team:'blue',summoners:['ghost','barrier']}));
 const p=room.players.get(id)!;
 p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.x=3000;p.y=LANE_Y;
 computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;return p;
}
test('Garen active spin has a real remaining duration, independent of cooldown, and clears immediately after cancel',()=>{
 const room=new GameRoom(),p=join(room,'garen');
 assert.ok(executeCast(room,p,'E',p.x+10,p.y));
 const full=room.buildSkillState(p,'E');
 assert.equal(full.activeDuration,garen.skills.E.params.duration);assert.equal(full.activeTimer,full.activeDuration);assert.ok(full.cd>0);
 for(let i=0;i<Math.ceil((garen.skills.E.params.cancelAfter+.1)/DT);i++)room.step(DT,false);
 const half=room.buildSkillState(p,'E');assert.ok(half.activeTimer!<full.activeTimer!);assert.equal(half.activeDuration,full.activeDuration);
 assert.ok(executeCast(room,p,'E',p.x+10,p.y));
 assert.equal(room.buildSkillState(p,'E').activeDuration,undefined);
});
test('Vayne R extension reuses cast duration, rank/state reset does not retain the border',()=>{
 const room=new GameRoom(),p=join(room,'vayne');
 assert.ok(executeCast(room,p,'R'));
 const start=room.buildSkillState(p,'R');
 assert.equal(start.activeDuration,VAYNE_R.duration[0]);
 p.vayneRRemaining=2;assert.equal(room.buildSkillState(p,'R').activeTimer,2);
 p.vayneRRemaining=Math.min(p.vayneRMaxDuration,2+VAYNE_R.takedownExtend);
 const extended=room.buildSkillState(p,'R');assert.equal(extended.activeDuration,start.activeDuration);assert.ok(extended.activeTimer!>2);
 p.alive=false;assert.equal(room.buildSkillState(p,'R').activeDuration,undefined);
});
test('summoner timed effect sends configured duration only while active and alive',()=>{
 const room=new GameRoom(),p=join(room,'vayne');
 room.handleMessage(p.id,JSON.stringify({type:'cast_summoner',slot:'D'}));
 const state=summonerSnapshot(p).D;assert.equal(state.active,true);assert.equal(state.activeTimer,state.activeDuration);
 p.alive=false;assert.equal(summonerSnapshot(p).D.activeDuration,undefined);
});
