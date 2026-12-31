import test from 'node:test';
import assert from 'node:assert/strict';
import {TalonBladePlayback,parkedReplacesEndpoint,returnReplacesParkedBlade,returnReplacesOutboundEndpoint} from '../src/talonBladePlayback';
import type {SnapshotZone,SnapshotProjectile} from '../src/protocol';
const z:SnapshotZone={id:'zone1',ownerId:'t',team:'blue',visual:'talon_w_blade',color:'#fff',x:80,y:90,radius:16,duration:.25,remaining:.25,angle:0,visualHeight:40};
test('parked blade is sampled at the same delayed tick as projectile playback',()=>{
 const p=new TalonBladePlayback();p.observe(10,[]);p.observe(11,[z]);p.observe(19,[]);
 assert.deepEqual(p.sample(10.9),[]);assert.deepEqual(p.sample(11),[z]);
 assert.deepEqual(p.sample(18.9),[z]);assert.deepEqual(p.sample(19),[]);
 p.observe(20,[z]);p.resume();assert.deepEqual(p.sample(19),[]);assert.deepEqual(p.sample(20),[z]);
 p.observe(1,[]);assert.deepEqual(p.sample(20),[]);p.reset();assert.deepEqual(p.sample(1),[]);
});
test('only exact outgoing parked endpoint is replaced, other blades and return never suppressed',()=>{
 const p:SnapshotProjectile={id:'out',ownerId:'t',ownerColor:'#fff',team:'blue',kind:'hero_skillshot',visual:'talon_w_out',x:80,y:50,vx:0,vy:0,radius:16,endedAtTick:11};
 assert.equal(parkedReplacesEndpoint(p,[z]),true);
 assert.equal(parkedReplacesEndpoint({...p,endedAtTick:undefined},[z]),false);
 assert.equal(parkedReplacesEndpoint({...p,visual:'talon_w_return'},[z]),false);
 assert.equal(parkedReplacesEndpoint({...p,ownerId:'other'},[z]),false);
});

test('a return already sampled removes only its matching stale parked blade',()=>{
 const returning:SnapshotProjectile={id:'return',kind:'hero_skillshot',ownerId:'t',ownerColor:'#fff',team:'blue',visual:'talon_w_return',x:65,y:50,radius:16,vx:-980,vy:0,launch:{tick:19,x:80,y:90,fromCaster:false}};
 assert.equal(returnReplacesParkedBlade(z,[returning]),true);
 assert.equal(returnReplacesParkedBlade({...z,x:84},[returning]),false);
 assert.equal(returnReplacesParkedBlade({...z,ownerId:'another'},[returning]),false);
 assert.equal(returnReplacesParkedBlade({...z,visual:'talon_r_blade'},[returning]),false);
 assert.equal(returnReplacesParkedBlade(z,[]),false);
 assert.equal(returnReplacesParkedBlade(z,[{...returning,launch:undefined,parkedBladeId:z.id}]),true);
 assert.equal(returnReplacesParkedBlade(z,[{...returning,parkedBladeId:"another-zone"}]),false);
});

test('a same-tick real return replaces its matching outbound terminal without requiring launch visibility',()=>{
  const out:SnapshotProjectile={id:'out',kind:'hero_skillshot',visual:'talon_w_out',ownerId:'a',ownerColor:'#fff',team:'blue',x:80,y:90,vx:0,vy:0,radius:16,endedAtTick:11};
  const back:SnapshotProjectile={...out,id:'back',visual:'talon_w_return',previousProjectileId:out.id,endedAtTick:undefined};
  assert.ok(returnReplacesOutboundEndpoint(out,[back]));
  assert.equal(returnReplacesOutboundEndpoint({...out,id:'another'},[back]),false);
  assert.equal(returnReplacesOutboundEndpoint({...out,endedAtTick:undefined},[back]),false);
  assert.equal(returnReplacesOutboundEndpoint(out,[{...back,ownerId:'b'}]),false);
});

test('new authoritative parked ring begins at the matched earlier terminal, without a render-frame gap or double-paint',()=>{
 const playback=new TalonBladePlayback();
 const held:SnapshotZone={...z,id:'ring',visual:'talon_r_blade',x:80,y:90,angle:Math.PI/2};
 const unrelated:SnapshotZone={...held,id:'different',ownerId:'enemy'};
 const wrongHeading:SnapshotZone={...held,id:'different-heading',angle:0};
 const terminal:SnapshotProjectile={id:'shot',kind:'hero_skillshot',ownerId:'t',ownerColor:'#fff',team:'blue',
   visual:'talon_r_out',x:80,y:90,vx:0,vy:950,radius:18,endedAtTick:35,visualHeight:40};
 playback.observe(34,[]);
 // Actual failure: snapshot36 contains ends from35, plus these real zones.
 playback.observe(36,[held,unrelated,wrongHeading],[terminal]);
 assert.deepEqual(playback.sample(34.99),[],'no future blade before authority terminal');
 assert.deepEqual(playback.sample(35),[held],'same-tick parked display replaces outgoing terminal');
 assert.deepEqual(playback.sample(35.5),[held],'no blank render frame');
 assert.ok(parkedReplacesEndpoint({...terminal,y:50},playback.sample(35)));
 assert.equal(parkedReplacesEndpoint({...terminal,y:50},[wrongHeading]),false);
 assert.deepEqual(playback.sample(36),[held,unrelated,wrongHeading]);
 playback.observe(36,[held,unrelated,wrongHeading]); // repeated tick retains precise activation
 assert.deepEqual(playback.sample(35.5),[held]);
 playback.observe(40,[]);
 assert.deepEqual(playback.sample(40),[],'ended zone is not resurrected');
 playback.resume();assert.deepEqual(playback.sample(35.5),[]);
});

test('coincident wall endpoints link one-to-one by actual headings',()=>{
 const playback=new TalonBladePlayback();
 const near:SnapshotZone={...z,id:'north',visual:'talon_r_blade',angle:-Math.PI/2};
 const east:SnapshotZone={...near,id:'east',angle:0};
 const shot:SnapshotProjectile={id:'n',kind:'hero_skillshot',ownerId:'t',ownerColor:'#fff',team:'blue',
   visual:'talon_r_out',x:80,y:90,vx:0,vy:-950,radius:18,endedAtTick:34};
 playback.observe(33,[]);
 playback.observe(36,[east,near],[shot,{...shot,id:'e',vx:950,vy:0,endedAtTick:35}]);
 assert.deepEqual(playback.sample(34.5),[near]);
 assert.deepEqual(new Set(playback.sample(35)),new Set([near,east]));
});
