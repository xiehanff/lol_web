import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {DT} from '../src/constants.js';
import {spawnMinionWave,updateProjectiles} from '../src/roomWorld.js';
import {applyDamage,computeStats} from '../src/combat.js';
import {executeCast} from '../src/skills.js';
import {abilitySnapshot,updateAbilityRuntime} from '../src/heroRuntime.js';
import {resetHeroState} from '../src/heroKits.js';
import type {ChampionId} from '../src/champions.js';
import config from '../src/config/syndra.json' with {type:'json'};

function player(room:GameRoom,champ:ChampionId,team:'blue'|'red',x:number,y=550){
 const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
 room.handleMessage(id,JSON.stringify({type:'join',username:champ,championId:champ,team}));
 const p=room.players.get(id)!;p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.mp=1000;return p;
}
const step=(room:GameRoom,time:number)=>{for(let i=0;i<Math.ceil(time/DT);i++)room.step(DT);};
const balls=(room:GameRoom)=>abilitySnapshot(room,'blue').zones.filter(z=>z.visual==='syndra_sphere');
test('Syndra delayed Q creates a persistent sphere only after hitting',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800),t=player(room,'vayne','red',3000);
 const hp=t.hp;assert.ok(executeCast(room,p,'Q',3000,550));assert.equal(balls(room).length,0);
 step(room,0.2);assert.ok(t.hp>=hp);step(room,0.25);
 assert.ok(t.hp<hp);assert.equal(balls(room).length,1);assert.equal(p.heroMatchState.syndraStacks,1);
 resetHeroState(p);assert.equal(p.heroMatchState.syndraStacks,1);step(room,DT);assert.equal(balls(room).length,0);
});
test('Syndra W requires an owned sphere, second cast is free and recreates at impact',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800),t=player(room,'vayne','red',3070);
 assert.equal(executeCast(room,p,'W',2930,550),false);
 assert.ok(executeCast(room,p,'Q',2930,550));step(room,.5);
 assert.ok(executeCast(room,p,'W',2930,550));assert.equal(balls(room).length,0);
 assert.equal(room.buildSkillState(p,'W').heldKind,'sphere');
 const mana=p.mp;assert.ok(executeCast(room,p,'W',3070,550));assert.equal(p.mp,mana);
 const hp=t.hp;step(room,.55);assert.ok(t.hp<hp);assert.ok(t.slowRemaining>0);
 assert.equal(balls(room).length,1);assert.equal(balls(room)[0].x,3070);
});
test('Syndra E launches sphere beyond cone and stuns a distant target',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800),t=player(room,'vayne','red',3150);
 assert.ok(executeCast(room,p,'Q',2950,550));step(room,.5);
 assert.ok(executeCast(room,p,'E',3100,550));step(room,.35);
 assert.equal(t.ccHardType,'stun');assert.ok(t.ccHardRemaining>0);
});
test('Syndra R consumes nearby owned sphere and fires multiple homing missiles',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800),t=player(room,'vayne','red',3020);
 assert.ok(executeCast(room,p,'Q',2900,650));step(room,.5);
 assert.equal(balls(room).length,1);
 const hp=t.hp;assert.ok(executeCast(room,p,'R',t.x,t.y,t.id));assert.equal(balls(room).length,0);
 step(room,1);assert.ok(hp-t.hp>config.skills.R.params.damagePerSphere[0]*2);
 assert.equal(p.heroMatchState.syndraStacks,1);
});

function enemyMinion(room:GameRoom,x=2920,y=550){
 spawnMinionWave(room);
 const m=[...room.minions.values()].find(m=>m.team==='red')!;
 room.minions.clear();room.minions.set(m.id,m);m.x=x;m.y=y;m.ms=0;
 m.hp=m.maxHp;return m;
}
test('Syndra W captures real minion, hides and freezes it, then throws same entity at landing',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800),other=player(room,'syndra','blue',2750),t=player(room,'vayne','red',3080);
 const m=enemyMinion(room),hp=m.hp,cs=p.cs;
 const mana=p.mp;
 assert.ok(executeCast(room,p,'W',m.x,m.y,m.id));
 assert.ok(p.mp<mana);assert.equal(room.getUnit(m.id),null);assert.equal(m.hp,hp);assert.equal(p.cs,cs);
 assert.equal(room.buildSkillState(p,'W').heldKind,'minion');
 assert.equal(room.buildSkillState(p,'W').heldMinionKind,m.minionType);
 assert.equal(executeCast(room,other,'W',m.x,m.y,m.id),false);
 assert.equal(applyDamage(room,t,m,9999,'true','skill'),0);
 const oldX=m.x;step(room,.2);assert.equal(m.x,oldX);assert.equal(m.hp,hp);
 p.x=2850;const afterPick=p.mp,targetHp=t.hp;
 assert.ok(executeCast(room,p,'W',3080,550));assert.equal(p.mp,afterPick);
 assert.equal(room.buildSkillState(p,'W').heldKind,undefined);
 assert.ok(abilitySnapshot(room,'blue').projectiles.some(s=>s.visual===`syndra_w_minion_${m.minionType}_throw`));
 assert.ok(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='syndra_w_minion_warning'));
 step(room,.2);assert.equal(room.getUnit(m.id),null);
 step(room,.35);assert.equal(room.getUnit(m.id),m);assert.ok(m.alive&&m.hp<hp);
 assert.equal(p.cs,cs);assert.equal(balls(room).length,0);assert.ok(t.hp<targetHp);
});
test('Syndra W timeout drops captured minion alive without damage or rewards',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800),m=enemyMinion(room),hp=m.hp;
 assert.ok(executeCast(room,p,'W',m.x,m.y,m.id));p.x=2900;
 step(room,config.skills.W.params.holdDuration+.1);
 assert.equal(room.getUnit(m.id),m);assert.equal(m.hp,hp);assert.equal(p.cs,0);assert.ok(Math.abs(m.x-p.x)<50);
 assert.equal(room.buildSkillState(p,'W').heldKind,undefined);
});
test('Syndra W death cancels an in-flight payload and returns it without damage',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800),killer=player(room,'vayne','red',3050),m=enemyMinion(room);
 const hp=m.hp;assert.ok(executeCast(room,p,'W',m.x,m.y,m.id));assert.ok(executeCast(room,p,'W',3050,550));
 applyDamage(room,killer,p,99999,'true','skill');
 assert.equal(p.alive,false);assert.equal(room.getUnit(m.id),m);assert.equal(m.hp,hp);assert.equal(p.cs,0);
 step(room,.7);assert.equal(room.getUnit(m.id),m);assert.equal(m.hp,hp);assert.equal(balls(room).length,0);
});
test('Syndra W disconnect drops a held minion and rematch clears payload without restoring stale wave',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800),m=enemyMinion(room);
 assert.ok(executeCast(room,p,'W',m.x,m.y,m.id));room.handleDisconnect(p.id);
 assert.equal(room.getUnit(m.id),m);
 const next=player(room,'syndra','blue',2800);
 const m2=enemyMinion(room);assert.ok(executeCast(room,next,'W',m2.x,m2.y,m2.id));
 room.resetWorld();step(room,.6);
 assert.equal(room.getUnit(m2.id),null);assert.equal(room.buildSkillState(next,'W').heldKind,undefined);
});

test('Syndra W does not capture allies, champions or summons; lethal landing awards exactly one last hit',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800),champ=player(room,'vayne','red',2920);
 const m=enemyMinion(room);m.team=p.team;
 assert.equal(executeCast(room,p,'W',m.x,m.y,m.id),false);
 m.team='red';m.summon={ownerId:champ.id,remaining:10,auraRadius:30,auraDps:10,auraTimer:0};
 assert.equal(executeCast(room,p,'W',m.x,m.y,m.id),false);
 m.summon=undefined;m.hp=1;assert.ok(executeCast(room,p,'W',m.x,m.y,m.id));
 assert.equal(p.cs,0);assert.ok(executeCast(room,p,'W',3000,550));step(room,.6);
 assert.equal(m.alive,false);assert.equal(room.getUnit(m.id),null);assert.equal(p.cs,1);
 step(room,.2);assert.equal(p.cs,1);
});

test('Syndra duplicate midmatch join cannot destroy held payload state',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800);player(room,'vayne','red',3100);
 const m=enemyMinion(room);
 assert.ok(executeCast(room,p,'W',m.x,m.y,m.id));assert.equal(room.getUnit(m.id),null);
 room.handleMessage(p.id,JSON.stringify({type:'join',username:'change',championId:'vayne',team:'blue'}));
 assert.equal(p.championId,'syndra');assert.equal(room.getUnit(m.id),null);
 step(room,config.skills.W.params.holdDuration+.1);assert.equal(room.getUnit(m.id),m);assert.equal(m.alive,true);
});

for(const kind of ['sphere','minion'] as const)test(`Syndra W ${kind} landing at tower never extends authoritative cast range`,()=>{
 const room=new GameRoom(),tower=room.structures.get('blue_turret')!;
 const W=config.skills.W.params;
 const p=player(room,'syndra','blue',tower.x-W.range,tower.y);
 const target=player(room,'vayne','red',tower.x+W.radius+35,tower.y);
 // Suppress tower shots in this fixture without removing its physical collision.
 for(const structure of room.structures.values())structure.aaCooldown=1000;
 let captured:ReturnType<typeof enemyMinion>|undefined;
 if(kind==='sphere'){
   assert.ok(executeCast(room,p,'Q',p.x+80,p.y));step(room,.5);
   assert.ok(executeCast(room,p,'W',p.x+80,p.y));
 }else{
   captured=enemyMinion(room,p.x+80,p.y);
   assert.ok(executeCast(room,p,'W',captured.x,captured.y,captured.id));
 }
 assert.ok(executeCast(room,p,'W',tower.x,tower.y));
 const warning=abilitySnapshot(room,'blue').zones.find(z=>z.visual===(kind==='sphere'?'syndra_w_warning':'syndra_w_minion_warning'))!;
 assert.equal(warning.x,tower.x);assert.equal(warning.y,tower.y);
 assert.ok(Math.hypot(warning.x-p.x,warning.y-p.y)<=W.range);
 const before=target.hp;step(room,W.delay+.07);
 assert.ok(target.hp>=before,'Enemy outside displayed landing radius must not take W damage');
 if(kind==='sphere'){
   const sphere=balls(room)[0];assert.equal(sphere.x,tower.x);assert.equal(sphere.y,tower.y);
 }else{
   assert.equal(room.getUnit(captured!.id),captured!);
   assert.ok(Math.hypot(captured!.x-tower.x,captured!.y-tower.y)>=captured!.radius+tower.radius-.01);
 }
});

test('Syndra W duplicate pickup message cannot transition to throw without acknowledged phase',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800);
 const m=enemyMinion(room);
 m.x=p.x+100;m.y=p.y;
 const pickup=JSON.stringify({type:'cast',skill:'W',castPhase:'pickup',targetX:m.x,targetY:m.y,targetId:m.id});
 room.handleMessage(p.id,pickup);assert.equal(room.buildSkillState(p,'W').heldKind,'minion');
 room.handleMessage(p.id,pickup);assert.equal(room.buildSkillState(p,'W').heldKind,'minion');
 assert.equal(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='syndra_w_minion_warning'),false);
 room.handleMessage(p.id,JSON.stringify({type:'cast',skill:'W',castPhase:'throw',targetX:p.x+190,targetY:p.y}));
 assert.equal(room.buildSkillState(p,'W').heldKind,undefined);
 assert.ok(abilitySnapshot(room,'blue').zones.some(z=>z.visual==='syndra_w_minion_warning'));
});


test('Late Syndra R preserves the maximum prepared volley count, with 115 damage per rank-three sphere',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800),target=player(room,'vayne','red',3020);
 p.level=18;p.ranks={Q:5,W:5,E:5,R:3};
 target.level=18;
 p.heroMatchState.syndraStacks=config.skills.P.params.bonusVolleyStacks;
 computeStats(p,room);computeStats(target,room);target.hp=target.stats.maxHp;p.mp=1000;
 const r=config.skills.R.params;
 assert.deepEqual(r.damagePerSphere,[65,90,115]);
 for(let i=0;i<r.maxExtraSpheres;i++){
   assert.ok(executeCast(room,p,'Q',2800,680+i*25));
   updateAbilityRuntime(room,config.skills.Q.params.delay+.01);
   p.cooldowns.Q=0;
 }
 assert.equal(balls(room).length,r.maxExtraSpheres);
 const hp=target.hp;
 assert.ok(executeCast(room,p,'R',target.x,target.y,target.id));
 assert.equal(balls(room).length,0);
 updateAbilityRuntime(room,r.volleyInterval*(r.baseSpheres+r.maxExtraSpheres+config.skills.P.params.extraVolley));
 const projectiles=room.projectiles.filter(pr=>pr.visual==='syndra_r');
 const count=r.baseSpheres+r.maxExtraSpheres+config.skills.P.params.extraVolley;
 assert.equal(count,8);assert.equal(projectiles.length,count);
 assert.ok(projectiles.every(pr=>pr.damage===115));
 updateProjectiles(room,2);
 const expected=115*count*(1+p.stats.skillAmpPct)*100/(100+target.stats.mr);
 assert.ok(Math.abs(hp-target.hp-expected)<1e-6);
});
test('Syndra V2 art cast cue is authority-only and does not enter blocking cast animation',()=>{
 const room=new GameRoom(),p=player(room,'syndra','blue',2800);player(room,'vayne','red',3000);
 assert.equal(executeCast(room,p,'W',2930,550),false);assert.equal(p.heroState.syndraArtCode,undefined);
 p.moveTarget={x:2700,y:550};p.anim='walk';
 assert.ok(executeCast(room,p,'Q',3000,550));assert.equal(p.anim,'walk');assert.equal(p.animTimer,0);
 assert.equal(p.heroState.syndraArtCode,1);assert.ok(p.heroState.syndraArtUntil>room.time);
 assert.equal(p.heroState.syndraArtFacing,0);const before=p.x;step(room,.2);assert.ok(p.x<before);
});
