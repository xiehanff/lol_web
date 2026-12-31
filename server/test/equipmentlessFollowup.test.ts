import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats,applyDamage} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {cooldownSeconds} from '../src/growthStats.js';
import {DT,LANE_Y} from '../src/constants.js';
import {CHAMPIONS,growthOf,type ChampionId} from '../src/champions.js';
import garen from '../src/config/garen.json' with {type:'json'};
import mf from '../src/config/missfortune.json' with {type:'json'};
import swain from '../src/config/swain.json' with {type:'json'};
const near=(a:number,b:number,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
function hero(room:GameRoom,id:ChampionId,team:'blue'|'red',level:number,x:number){
 const ws={readyState:1,send(){}} as unknown as WebSocket,pid=room.handleConnect(ws);
 room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
 const p=room.players.get(pid)!;p.level=level;p.ranks={Q:5,W:5,E:5,R:3};p.x=x;p.y=LANE_Y;
 computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
 return p;
}
test('Garen AD and haste grow without increasing execute ratio, early base health or spin ticks',()=>{
 const room=new GameRoom(),p=hero(room,'garen','blue',18,3000),t=hero(room,'leona','red',18,3070);
 assert.equal(garen.basicAttack.adPerLv,4.1);
 near(p.stats.baseAd,garen.basicAttack.ad+4.1*17);
 near(p.stats.abilityHaste,1.2*17);
 near(p.stats.skillAmpPct,.006*17);
 const prior=t.hp;let ticks=0;const emit=room.emitEffect.bind(room);
 room.emitEffect=(e,scope)=>{if(e.visual==='garen_e'&&e.kind==='hero_area')ticks++;emit(e,scope);};
 assert.ok(executeCast(room,p,'E',t.x,t.y,t.id));
 const E=garen.skills.E.params;
 for(let i=0;i<Math.ceil(E.duration/DT);i++)room.step(DT,false);
 assert.ok(t.hp<prior);assert.ok(p.damageDealt>0);assert.equal(ticks,E.tickCount);
 near(cooldownSeconds(p,E.cd[4]),E.cd[4]/(1+1.2*17/100));
 assert.deepEqual(garen.skills.R.params.missingHpRatio,[.18,.23,.28]);
});
test('Miss Fortune gains late AD/haste/crit, W remains capped and R retains full channel',()=>{
 const room=new GameRoom(),p=hero(room,'missfortune','blue',18,3000),target=hero(room,'leona','red',18,3200);
 near(p.stats.baseAd,mf.basicAttack.ad+3.85*17);near(p.stats.abilityHaste,.65*17);near(p.stats.critChancePct,.0105*17);
 assert.ok(executeCast(room,p,'W'));assert.ok(p.stats.as>2&&p.stats.as<=2.5);
 assert.ok(executeCast(room,p,'R',target.x,target.y));
 let waves=0;const emit=room.emitEffect.bind(room);
 room.emitEffect=(e,s)=>{if(e.visual==='missfortune_r'&&e.kind==='hero_cone')waves++;emit(e,s);};
 for(let i=0;i<Math.ceil(mf.skills.R.params.duration/DT)+2;i++)room.step(DT,false);
 assert.equal(waves,mf.skills.R.params.waves[2]);assert.ok(p.damageDealt>0);
});
test('Swain receives only post-11 durability; real R healing and passive retained',()=>{
 const room=new GameRoom(),p=hero(room,'swain','blue',11,3000),target=hero(room,'leona','red',18,3080);
 const base=CHAMPIONS.swain;
 for(const lv of [6,11,16,18]){
  p.level=lv;computeStats(p,room);
  const late=Math.max(0,lv-11);
  near(p.stats.maxHp,base.hp+base.hpPerLv*(lv-1)+10*late);
  near(p.stats.armor,base.armor+base.armorPerLv*(lv-1)+.5*late);
  near(p.stats.mr,base.mr+base.mrPerLv*(lv-1)+.5*late);
 }
 p.hp=p.stats.maxHp*.5;p.mp=p.stats.maxMp;
 const before=p.hp;assert.ok(executeCast(room,p,'R',target.x,target.y,target.id));
 for(let i=0;i<90;i++)room.step(DT,false);
 assert.ok(p.hp>before&&p.damageDealt>0);
 assert.equal(swain.skills.R.params.duration,12);
 near(growthOf('swain').perLevel.abilityHaste,1.2);
});
