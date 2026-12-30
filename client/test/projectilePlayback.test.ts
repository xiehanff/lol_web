import test from 'node:test';
import assert from 'node:assert/strict';
import type {SnapshotProjectile} from '../src/protocol';
import {ProjectilePlayback} from '../src/projectilePlayback.ts';
import {muzzleAnchor,projectileVisualPoint,visualAimSpan,aimedMuzzleSegment,projectileLaunchFacing} from '../src/projectileMuzzle.ts';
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
 assert.deepEqual([projectileVisualPoint(hiddenLuxQ,undefined).x,projectileVisualPoint(hiddenLuxQ,undefined).y],[120,580]);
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
import {handleVfxEvent} from '../src/renderEffects.ts';
import type {GameRenderer} from '../src/renderer.ts';
test('empowered AA variants share the normal weapon anchor in all four directions',()=>{
  for(const [vx,vy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const launch={tick:10,x:300,y:600,fromCaster:true,facing:Math.atan2(vy,vx),distance:300,championId:'ashe' as const};
    const normal={...p(300),kind:'hero_aa' as const,visual:'ashe_aa',y:600,vx:vx*1250,vy:vy*1250,launch};
    const empowered={...normal,visual:'ashe_q',radius:normal.radius*2};
    assert.deepEqual(projectileVisualPoint(normal,'ashe').x,projectileVisualPoint(empowered,'ashe').x);
    assert.deepEqual(projectileVisualPoint(normal,'ashe').y,projectileVisualPoint(empowered,'ashe').y);
    assert.ok(projectileVisualPoint(empowered,'ashe').y<570);
    // The input is authoritative ground-plane data and remains unchanged.
    assert.equal(empowered.y,600);
  }
  const rocket={...p(0),kind:'hero_aa' as const,visual:'jinx_rocket_aa',vy:-1000,vx:0,launch:{...p(0).launch!,championId:'jinx' as const,facing:-Math.PI/2}};
  const normal={...rocket,visual:'jinx_aa'};
  assert.deepEqual([projectileVisualPoint(rocket,'jinx').x,projectileVisualPoint(rocket,'jinx').y],[projectileVisualPoint(normal,'jinx').x,projectileVisualPoint(normal,'jinx').y]);
});
test('Ashe Q hit does not draw a duplicate foot-to-foot replay line',()=>{
  const owner={activeVfx:[]} as unknown as GameRenderer;
  handleVfxEvent(owner,{id:1,kind:'hero_line',visual:'ashe_q',x:10,y:600,x2:300,y2:600,radius:10});
  assert.equal(owner.activeVfx.length,0);
});
test('delayed dual AA and ricochet remain elevated from their actual secondary launch',()=>{
  const second={...p(0),kind:'hero_aa' as const,visual:'lucian_p',launch:{...p(0).launch!,fromCaster:false}};
  const pos=projectileVisualPoint(second,undefined);
  assert.ok(pos.y<-35);assert.ok(pos.x>20);
  const bounce={...p(0),kind:'hero_homing' as const,visual:'missfortune_q_bounce',launch:{...p(0).launch!,championId:'missfortune' as const,fromCaster:false}};
  assert.equal(projectileVisualPoint(bounce,undefined).y,-40);
  const sphere={...p(0),visual:'syndra_e_sphere',launch:{...p(0).launch!,championId:'syndra' as const,fromCaster:true}};
  assert.equal(projectileVisualPoint(sphere,'syndra').y,0);
  assert.equal(projectileVisualPoint({...sphere,launch:undefined},undefined).y,0);
});
test('homing projectile rotation aligns with its visual trajectory and zero-speed uses recorded heading',()=>{
  const make=(x:number)=>({...p(x),kind:'hero_aa' as const,visual:'ashe_q',launch:{...p(0).launch!,championId:'ashe' as const}});
  const a=projectileVisualPoint(make(0),'ashe'),b=projectileVisualPoint(make(1),'ashe');
  assert.ok(Math.abs(Math.atan2(b.y-a.y,b.x-a.x)-Math.atan2(a.vy,a.vx))<1e-6);
  const up=projectileVisualPoint({...make(0),vx:0,vy:0,launch:{...make(0).launch!,facing:-Math.PI/2}},'ashe');
  assert.ok(up.vy<0);
});

test('all caster-launched ranged AA and skill projectile families start above the foot plane',()=>{
  const families={
    ahri:['ahri_aa','ahri_q_out','ahri_e','ahri_w','ahri_r'],
    akali:['akali_e'],annie:['annie_aa','annie_q'],ashe:['ashe_aa','ashe_q','ashe_w','ashe_e','ashe_r'],
    blitzcrank:['blitz_hook'],braum:['braum_q'],jinx:['jinx_aa','jinx_rocket_aa','jinx_w','jinx_r'],
    leesin:['leesin_q'],lucian:['lucian_aa','lucian_p','lucian_w','lucian_r'],
    lux:['lux_aa','lux_q','lux_w','lux_e_flight'],malphite:['malphite_q'],maokai:['maokai_e_flight'],
    missfortune:['missfortune_aa','missfortune_q'],morgana:['morgana_aa','morgana_q'],
    pantheon:['pantheon_q_throw'],swain:['swain_aa','swain_e_out'],syndra:['syndra_aa','syndra_w_sphere_throw','syndra_r'],
    vayne:['vayne_aa','vayne_e'],veigar:['veigar_aa','veigar_q','veigar_r'],
  } as const;
  for(const [championId,visuals] of Object.entries(families))for(const visual of visuals)for(const angle of [0,Math.PI/2,-Math.PI/2,Math.PI]){
    const packet={...p(0),visual,vx:Math.cos(angle)*1000,vy:Math.sin(angle)*1000,
      kind:visual.endsWith('_aa')||visual==='ashe_q'||visual==='lucian_p'?'hero_aa' as const:'hero_skillshot' as const,
      launch:{...p(0).launch!,championId:championId as NonNullable<SnapshotProjectile['launch']>['championId'],facing:angle}};
    const first=projectileVisualPoint(packet,undefined);
    assert.ok(first.y<=-24,`${championId}/${visual}/${angle} starts at feet`);
    assert.ok([first.x,first.y,first.vx,first.vy].every(Number.isFinite));
  }
});


test('free-aim projectiles pass the cursor on a straight ray, then smoothly rejoin the authority line',()=>{
 for(const hero of ['lux','lucian','morgana','blitzcrank','ashe','jinx','ahri'] as const){
  for(const angle of [0,Math.PI/2,Math.PI,-Math.PI/2,.73]){
   const dx=Math.cos(angle),dy=Math.sin(angle),origin={x:800,y:580},aimDistance=240,range=400;
   const visual=({lux:'lux_q',lucian:'lucian_r',morgana:'morgana_q',blitzcrank:'blitz_hook',ashe:'ashe_r',jinx:'jinx_w',ahri:'ahri_q_out'} as const)[hero];
   const sample=(d:number)=>({...p(0),x:origin.x+dx*d,y:origin.y+dy*d,vx:dx*1000,vy:dy*1000,visual,launch:{tick:10,...origin,fromCaster:true,facing:angle,distance:range,aimDistance,championId:hero}});
   const first=projectileVisualPoint(sample(0),undefined),cursor=projectileVisualPoint(sample(aimDistance),undefined),far=projectileVisualPoint(sample(range),undefined);
   assert.ok(Math.abs(cursor.x-origin.x-dx*aimDistance)<1e-8&&Math.abs(cursor.y-origin.y-dy*aimDistance)<1e-8,hero+' cursor');
   const vx=cursor.x-first.x,vy=cursor.y-first.y;
   for(const d of [20,120,239,240]){
    const q=projectileVisualPoint(sample(d),undefined);
    assert.ok(Math.abs((q.x-first.x)*vy-(q.y-first.y)*vx)<1e-6,hero+' bent line at '+d);
    assert.ok(Math.abs(q.vx*vy-q.vy*vx)<1e-6,hero+' heading');
   }
   assert.ok(Math.hypot(far.x-origin.x-dx*range,far.y-origin.y-dy*range)<1e-8,hero+' authority end');
   for(let d=241;d<range;d++){const q=projectileVisualPoint(sample(d),undefined);assert.ok(Math.hypot(q.x-origin.x-dx*d,q.y-origin.y-dy*d)<1.8,hero+' tail deviation');}
   const after=projectileVisualPoint(sample(240.001),undefined);assert.ok(Math.abs(Math.atan2(after.vy,after.vx)-Math.atan2(cursor.vy,cursor.vx))<.001,hero+' tail tangent');
   assert.deepEqual([projectileVisualPoint({...sample(range),endedAtTick:15},undefined).x,projectileVisualPoint({...sample(range),endedAtTick:15},undefined).y],[far.x,far.y]);
  }
 }
});

test('close direction-only clicks remain forward and do not diverge beyond one anchor',()=>{
 const anchor=muzzleAnchor('lux',1,0,'shot_1',false,'lux_q');
 const span=visualAimSpan(10,anchor);
 assert.ok(span>=2*Math.hypot(anchor.x,anchor.y)&&span<200);
 const start=projectileVisualPoint({...p(0),visual:'lux_q',launch:{...p(0).launch!,championId:'lux',distance:400,aimDistance:10}},undefined);
 const end=projectileVisualPoint({...p(400),visual:'lux_q',launch:{...p(0).launch!,championId:'lux',distance:400,aimDistance:10}},undefined);
 assert.ok(end.x>start.x&&Math.hypot(end.x-400,end.y)<=Math.hypot(anchor.x,anchor.y)+1e-8);
});

test('return ray starts at the exact projected end of its outbound shot, including early contact',()=>{
 for(const [hero,visual,ret] of [['ahri','ahri_q_out','ahri_q_return'],['lux','lux_w','lux_w_return'],['swain','swain_e_out','swain_e_return']] as const){
  for(const traveled of [180,400]){
   const launch={tick:10,x:100,y:580,fromCaster:true,facing:0,distance:400,aimDistance:240,championId:hero};
   const out={...p(100+traveled),y:580,visual,launch};
   const end=projectileVisualPoint(out,undefined);
   const returned={...out,id:'shot_2',visual:ret,vx:-1000,launch:{tick:20,x:out.x,y:out.y,fromCaster:false,facing:Math.PI,championId:hero,distance:traveled,returnOrigin:{visual,facing:0,distance:400,aimDistance:240,traveled}}};
   const start=projectileVisualPoint(returned,undefined);
   assert.ok(Math.abs(start.x-end.x)<1e-8&&Math.abs(start.y-end.y)<1e-8,hero+' return jump');
  }
 }
});

test('scout and ground landing still terminate on the authority point',()=>{
 const launch={tick:10,x:100,y:580,fromCaster:true,facing:0,championId:'ashe' as const,distance:220,aimDistance:220};
 const end=projectileVisualPoint({...p(320),visual:'ashe_e',y:580,launch},undefined);
 assert.deepEqual([end.x,end.y],[320,580]);
});


test('Jinx W windup laser endpoints exactly match the eventual projectile visual ray',()=>{
 for(const angle of [0,Math.PI/2,Math.PI,-Math.PI/2,.61]){
  const x=300,y=580,range=624,aimDistance=430,dx=Math.cos(angle),dy=Math.sin(angle);
  const segment=aimedMuzzleSegment('jinx','jinx_w',x,y,angle,range,aimDistance);
  const sample=(d:number)=>({...p(x+dx*d),visual:'jinx_w',y:y+dy*d,vx:dx*1000,vy:dy*1000,launch:{tick:10,x,y,fromCaster:true,facing:angle,distance:range,aimDistance,championId:'jinx' as const}});
  const first=projectileVisualPoint(sample(0),undefined),last=projectileVisualPoint(sample(range),undefined);
  assert.deepEqual(segment.start,{x:first.x,y:first.y});
  assert.ok(Math.hypot(segment.end.x-last.x,segment.end.y-last.y)<1e-8);
 }
});

test('long-range arrows and rockets still pass a medium-distance cursor, tail ends on authority',()=>{
 for(const [championId,visual] of [['jinx','jinx_r'],['ashe','ashe_r']] as const){
  const launch={tick:10,x:1000,y:580,fromCaster:true,championId,facing:0,distance:1800,aimDistance:400};
  const shot=(d:number)=>({...p(1000+d),visual,y:580,launch});
  assert.deepEqual([projectileVisualPoint(shot(400),undefined).x,projectileVisualPoint(shot(400),undefined).y],[1400,580]);
  assert.deepEqual([projectileVisualPoint(shot(1800),undefined).x,projectileVisualPoint(shot(1800),undefined).y],[2800,580]);
 }
});
test('vertical Lucian dual-gun bullets converge with no wide crossed tail',()=>{
 const launch={tick:10,x:1000,y:580,fromCaster:true,championId:'lucian' as const,facing:-Math.PI/2,distance:650,aimDistance:300};
 const shot=(d:number,id:string)=>projectileVisualPoint({...p(1000),visual:'lucian_r',id,y:580-d,vx:0,vy:-1000,launch},undefined);
 assert.equal(Math.abs(shot(0,'shot_1').x-shot(0,'shot_2').x),78);
 for(let d=300;d<=650;d++)assert.ok(Math.abs(shot(d,'shot_1').x-shot(d,'shot_2').x)<3.6);
 assert.equal(shot(650,'shot_1').x,1000);assert.equal(shot(650,'shot_2').x,1000);
});
test('Lux returns use actual home flight distance, not 3300 maximum travel; moving home is supported',()=>{
 const prior={visual:'lux_w',facing:0,distance:380,aimDistance:190,traveled:380};
 const launch={tick:20,x:1380,y:580,fromCaster:false,facing:Math.PI,championId:'lux' as const,distance:3300,aimDistance:380,returnOrigin:prior};
 const shot=(x:number)=>({...p(x),y:580,visual:'lux_w_return',vx:-1000,launch});
 assert.equal(projectileVisualPoint(shot(1000),undefined).y,540);
 assert.equal(projectileVisualPoint(shot(1200),undefined,{x:1200,y:580}).y,540);
 assert.equal(projectileVisualPoint(shot(1380),undefined,{x:1200,y:580}).y,580);
});
test('Blitz chain anchor uses immutable launch facing, not the projected velocity near a quadrant boundary',()=>{
 const angle=43.3*Math.PI/180,launch={tick:10,x:1000,y:580,fromCaster:true,championId:'blitzcrank' as const,facing:angle,distance:600,aimDistance:300};
 const shot=projectileVisualPoint({...p(1000),visual:'blitz_hook',y:580,vx:1000*Math.cos(angle),vy:1000*Math.sin(angle),launch},undefined);
 const facing=projectileLaunchFacing(shot);assert.equal(facing,angle);
 assert.deepEqual(muzzleAnchor('blitzcrank',Math.cos(facing),Math.sin(facing),shot.id,false,'blitz_hook'),{x:42,y:-24});
});
