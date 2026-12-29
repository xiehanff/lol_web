import test from 'node:test';
import assert from 'node:assert/strict';
import type {SnapshotProjectile} from '../src/protocol';
import {ProjectilePlayback} from '../src/projectilePlayback.ts';
import {muzzleAnchor,projectileVisualPoint} from '../src/projectileMuzzle.ts';
const p=(x:number,endedAtTick?:number):SnapshotProjectile=>({id:'shot_1',kind:'hero_skillshot',ownerId:'p',team:'blue',ownerColor:'#fff',visual:'lucian_r',x,y:0,vx:3000,vy:0,radius:8,launch:{tick:10,x:0,y:0,fromCaster:true,facing:0,distance:300,championId:'lucian'},endedAtTick});
test('projectile starts from exact launch, remains visible on delayed playback and reaches exact authority terminal once',()=>{
 const t=new ProjectilePlayback();t.observe(11,[p(100)]);assert.equal(t.sample(9).length,0);assert.equal(t.sample(10)[0].x,0);
 t.observe(12,[p(200)]);t.observe(13,[],[p(250,13)]);
 assert.equal(t.sample(11.5)[0].x,150);assert.equal(t.sample(12.5)[0].x,225);
 assert.equal(t.sample(13)[0].x,250);assert.equal(t.sample(13.1).length,0);
 t.observe(14,[],[p(250,13)]);assert.equal(t.sample(14).length,0);
});
test('short shots born and ended inside one snapshot still play through terminal',()=>{
 const t=new ProjectilePlayback();t.observe(11,[],[p(60,11)]);assert.equal(t.sample(10.5)[0].x,30);assert.equal(t.sample(11)[0].x,60);assert.equal(t.sample(11.1).length,0);
});
test('muzzle path is straight across full range and remains elevated at collision',()=>{
 const first=projectileVisualPoint(p(0),'lucian');assert.deepEqual([first.x,first.y],[36,-46]);
 const mid=projectileVisualPoint(p(150),'lucian'),far=projectileVisualPoint(p(300),'lucian');
 assert.deepEqual([far.x,far.y],[300,-40]);assert.equal(mid.x,(first.x+far.x)/2);assert.equal(mid.y,(first.y+far.y)/2);
 const early=projectileVisualPoint(p(35),'lucian'),end=projectileVisualPoint(p(35,12),'lucian');assert.deepEqual([end.x,end.y],[early.x,early.y]);
 assert.deepEqual(projectileVisualPoint(p(150),undefined),mid,'caster visibility cannot move projectile origin');
 const noCaster=projectileVisualPoint({...p(0),launch:{tick:10,x:0,y:0,fromCaster:false}},'lucian');assert.equal(noCaster.x,0);
 assert.equal(muzzleAnchor('lucian',-1,0,'shot_2',true,'lucian_r').x,-36);
 const fan={...p(0),visual:'ashe_w',vy:3000,launch:{...p(0).launch!,championId:'ashe' as const}};const v=projectileVisualPoint(fan,'ashe');assert.deepEqual([v.x,v.y],[27,-41]);
 const returned={...p(0),visual:'lux_w_return',launch:{tick:10,x:0,y:0,fromCaster:false,championId:'lux' as const,distance:300}};assert.equal(projectileVisualPoint(returned,undefined).y,-40);
 const swainReturn={...p(0),visual:'swain_e_return',launch:{tick:10,x:0,y:0,fromCaster:false,championId:'swain' as const,distance:300}};assert.equal(projectileVisualPoint(swainReturn,undefined).y,-40);
 const syndraW={...p(300),y:580,visual:'syndra_w_sphere_throw',launch:{tick:10,x:0,y:580,fromCaster:true,facing:0,distance:300,championId:'syndra' as const}};
 assert.deepEqual([projectileVisualPoint(syndraW,'syndra').x,projectileVisualPoint(syndraW,'syndra').y],[300,580]);
 const syndraMinion={...syndraW,visual:'syndra_w_minion_melee_throw'};
 assert.deepEqual([projectileVisualPoint(syndraMinion,'syndra').x,projectileVisualPoint(syndraMinion,'syndra').y],[300,580]);
 const shortLuxE={...p(30),y:580,visual:'lux_e_flight',launch:{tick:10,x:0,y:580,fromCaster:true,facing:0,distance:30,championId:'lux' as const}};
 assert.deepEqual([projectileVisualPoint(shortLuxE,'lux').x,projectileVisualPoint(shortLuxE,'lux').y],[30,580]);
 const turretShot:SnapshotProjectile={id:'proj_1',kind:'turret_shot',team:'blue',ownerColor:'#fff',x:500,y:542,vx:600,vy:0,radius:8,launch:{tick:10,x:500,y:542,fromCaster:false,facing:0,distance:400,targetKind:'player'}};
 assert.equal(projectileVisualPoint(turretShot,undefined).y,492);
 const hiddenLuxQ={...p(120),y:580,visual:'lux_q',launch:undefined};
 assert.deepEqual([projectileVisualPoint(hiddenLuxQ,undefined).x,projectileVisualPoint(hiddenLuxQ,undefined).y],[120,540]);
});
test('return projectile launching at turnaround tick does not appear before turnaround',()=>{
 const t=new ProjectilePlayback();
 const out=p(100),outEnd=p(300,25);
 const ret:SnapshotProjectile={...p(300),id:'shot_2',visual:'ahri_q_return',vx:-3000,launch:{tick:25,x:300,y:0,fromCaster:false,facing:Math.PI,distance:300,championId:'ahri'}};
 t.observe(24,[out]);t.observe(25,[ret],[outEnd]);
 assert.deepEqual(t.sample(24.5).map(s=>s.id),['shot_1']);
 const atTurn=t.sample(25).map(s=>s.id);assert.ok(atTurn.includes('shot_2'));
});
test('new room or reset clears previous projectile lifetime',()=>{
 const t=new ProjectilePlayback();t.observe(11,[p(100)]);t.reset();assert.equal(t.sample(11).length,0);
});
