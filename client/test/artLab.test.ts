import test from 'node:test';
import assert from 'node:assert/strict';
import {ArtLabSession} from '../src/artLab/session.ts';
import {advanceClipFrame,clipsFor} from '../src/artLab/poses.ts';
import type {ServerMessage} from '../src/network.ts';
import type {ClientOutboundMessage} from '../src/clientMessages.ts';
const room=(championId='vayne',preferredColorId='crimson',training=true)=>({id:'room',hostId:'guest',training,status:'waiting',members:[{guestId:'guest',championId,preferredColorId,team:'blue'}]});
const welcome=(r:unknown=null)=>({type:'lobby_welcome',guestId:'guest',champions:{akali:{}},availableColors:[{id:'azure'}],room:r});
function setup(){
  const commands:ClientOutboundMessage[]=[];
  const statuses:string[]=[];
  const lab=new ArtLabSession('akali',cmd=>commands.push(cmd),s=>statuses.push(s));
  const receive=(msg:unknown)=>lab.receive(msg as ServerMessage);
  return {commands,statuses,receive};
}
test('lab creates only private training, waits for champion ack, initializes once',()=>{
  const {commands,receive}=setup();
  receive(welcome());receive({type:'room_state',room:null});
  assert.deepEqual(commands,[{type:'room_create',training:true}]);
  receive({type:'room_state',room:room()});receive({type:'room_state',room:room()});
  assert.deepEqual(commands[1],{type:'room_config',championId:'akali',team:'blue'});
  receive({type:'room_state',room:room('akali','azure')});receive({type:'room_state',room:room('akali','azure')});
  assert.deepEqual(commands[2],{type:'room_start'});assert.equal(commands.length,3);
  receive({type:'welcome',devToolsEnabled:true,playerId:'me'});
  receive({type:'joined',playerId:'me'});
  const snap={type:'snapshot',training:{},players:[{id:'me',championId:'akali',x:170,y:500}]};
  receive(snap);receive(snap);
  assert.deepEqual(commands.slice(3).map(c=>c.type),['dev_max_skills','dev_options','dev_dummy','dev_dummy','dev_dummy']);
});
test('lab never touches a non-training room or wrong hero',()=>{
  const {commands,receive,statuses}=setup();
  receive(welcome(room('akali','azure',false)));
  assert.equal(commands.length,0);assert.match(statuses[0],/不是独立训练房/);
  receive({type:'room_state',room:room('akali','azure')});assert.equal(commands.length,0);
});
test('pose clips preserve actual runtime poses and slow motion/step timing',()=>{
  const walk=clipsFor('vayne').find(c=>c.label==='移动')!;
  assert.deepEqual(walk.frames,['walk1','walk2','walk3','walk4']);
  assert.deepEqual(advanceClipFrame(3,125,walk,1),{frame:0,consumed:125});
  assert.deepEqual(advanceClipFrame(0,125,walk,.5),{frame:0,consumed:0});
  assert.ok(clipsFor('xinzhao').some(c=>c.frames.includes('castWThrust')));
  assert.ok(clipsFor('swain').some(c=>c.frames.includes('demonWalk1')));
});

test('Vayne R has separate inspection clips for stance, gait, bolt attack, roll and activation',()=>{
  const clips=clipsFor('vayne');
  const rWalk=clips.find(c=>c.label==='R 重弩移动')!;
  assert.deepEqual(rWalk.frames,['vayneRWalk1','vayneRWalk2','vayneRWalk3','vayneRWalk4']);
  assert.deepEqual(clips.find(c=>c.label==='R 重弩待机')!.frames,['vayneRIdle']);
  assert.ok(clips.find(c=>c.label==='R 重弩普攻')!.frames.includes('vayneRAttack'));
  assert.ok(clips.find(c=>c.label==='R 重弩 Q 翻滚')!.frames.includes('vayneRDashQ'));
  assert.ok(clips.find(c=>c.label==='R 开启')!.frames.includes('vayneRCastR'));
});
