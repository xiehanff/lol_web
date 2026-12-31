import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {RoomMember,RoomState,RoomSummary} from '../src/protocol';
import {roomActions,joinableRoom} from '../src/roomLobbyState.ts';
import {lobbyMarkup,type LobbyViewModel} from '../src/roomLobbyView.ts';

function member(id:string,ready=false,extra:Partial<RoomMember>={}):RoomMember{
  return {guestId:id,username:id,team:id==='host'?'blue':'red',championId:'vayne',summoners:['flash','snowball'],ready,connected:true,...extra};
}
function room(status:RoomState['status'],members:RoomMember[]):RoomState{
  return{id:'r',name:'Room',hostId:'host',status,members,revision:1,maxMembers:10};
}
function model(room:RoomState|null=null,guestId='host'):LobbyViewModel{
  return {connStatus:'connected',pingMs:10,reconnectNotice:false,guestId,username:guestId,nameDraft:guestId,serverUrl:'ws://localhost:3001',roomNameDraft:'',room,rooms:[],catalog:null,colors:[],roleFilter:'全部',error:'',pending:null};
}
function summary(status:RoomSummary['status'],memberCount=2):RoomSummary{
  return{id:'x',name:'X',hostId:'host',status,memberCount,connectedCount:memberCount,playingCount:0,maxMembers:10};
}

test('only waiting room host may start, all connected members and host must be ready',()=>{
  const waiting=room('waiting',[member('host',true),member('friend',false)]);
  assert.equal(roomActions(waiting,'host').canStart,false);
  assert.equal(roomActions(waiting,'host').canConfig,false);
  assert.equal(roomActions(waiting,'friend').canConfig,true);
  waiting.members[1].ready=true;
  assert.equal(roomActions(waiting,'host').canStart,true);
  assert.equal(roomActions(waiting,'friend').canStart,false);
  waiting.members[1].connected=false;
  assert.equal(roomActions(waiting,'host').canStart,false);
  assert.equal(roomActions(waiting,'friend').canReady,false);
  const solo=room('waiting',[member('host',true)]);
  assert.equal(roomActions(solo,'host').canStart,true);
});
test('players joining a running room can configure and explicitly enter; entered cannot reconfigure',()=>{
  const running=room('playing',[member('host',true,{playerId:'p1'}),member('friend')]);
  assert.equal(roomActions(running,'host').canEnter,false);
  assert.equal(roomActions(running,'host').canConfig,false);
  assert.equal(roomActions(running,'friend').canEnter,true);
  assert.equal(roomActions(running,'friend').canConfig,true);
  assert.equal(roomActions(running,'friend').canReady,false);
  running.members[1].playerId='p2';
  assert.equal(roomActions(running,'friend').canEnter,false);
  assert.equal(roomActions(running,'friend').canConfig,false);
  assert.equal(joinableRoom(summary('playing')),true);
  assert.equal(joinableRoom(summary('waiting',10)),false);
  assert.equal(joinableRoom(summary('ended')),false);
});
test('guest room markup exposes real list and safe text; host and late entry buttons match state',()=>{
  const guest=model();
  guest.rooms=[{...summary('waiting'),name:'<img src=x onerror=alert(1)>'},summary('playing'),summary('ended')];
  guest.nameDraft='"><img src=x>';
  const listing=lobbyMarkup(guest);
  assert.ok(!listing.includes('<img src=x'));
  assert.match(listing,/&lt;img src=x/);
  assert.match(listing,/data-action="create"/);
  assert.match(listing,/加入对战/);
  const waiting=room('waiting',[member('host',false),member('friend',true)]);
  const html=lobbyMarkup(model(waiting));
  assert.match(html,/room-team blue/);assert.match(html,/room-team red/);
  assert.match(html,/data-action="start"[^>]*disabled/);
  waiting.members[0].ready=true;
  assert.doesNotMatch(lobbyMarkup(model(waiting)),/data-action="start"[^>]*disabled/);
  assert.doesNotMatch(lobbyMarkup(model(waiting,'friend')),/data-action="start"/);
  const late=room('playing',[member('host',true,{playerId:'p1'}),member('friend')]);
  const lateHtml=lobbyMarkup(model(late,'friend'));
  assert.match(lateHtml,/data-action="enter"/);
  assert.doesNotMatch(lateHtml,/data-action="ready"/);
  assert.doesNotMatch(lateHtml,/data-action="start"/);
});

test('reserved player may rejoin a full room without drafting again',()=>{
 const reserved={...summary('playing',10),canResume:true};
 assert.equal(joinableRoom(reserved),true);
 assert.equal(joinableRoom({...reserved,canResume:false}),false);
 const guest=model();guest.rooms=[reserved];
 const html=lobbyMarkup(guest);assert.match(html,/继续对战/);assert.doesNotMatch(html,/data-action="join"[^>]*disabled/);
});

test('ended room never advertises an old reservation as resumable',()=>{
 const ended={...summary('ended',10),canResume:true};
 assert.equal(joinableRoom(ended),false);
 const guest=model();guest.rooms=[ended];
 const html=lobbyMarkup(guest);assert.match(html,/已结束/);assert.doesNotMatch(html,/继续对战/);
});

test('lobby displays an escaped running game version',()=>{
 const guest={...model(),serverVersion:'1.0.4'};
 assert.match(lobbyMarkup(guest),/v1\.0\.4/);
 assert.doesNotMatch(lobbyMarkup({...guest,serverVersion:'<img src=x>'}),/<img src=x>/);
});

test('training is directly accessible from the foyer and needs no ready step',()=>{
 assert.match(lobbyMarkup(model()),/data-action="training"/);
 const training={...room('waiting',[member('host')]),training:true,maxMembers:1};
 assert.equal(roomActions(training,'host').canStart,true);
 assert.equal(roomActions(training,'host').canReady,false);
 const html=lobbyMarkup(model(training));
 assert.match(html,/开始训练/);assert.doesNotMatch(html,/data-action="ready"/);
});

test('homepage quick guide is concise by default and has current controls when open',()=>{
 const guest=model();
 const closed=lobbyMarkup(guest);assert.match(closed,/新手指南/);assert.doesNotMatch(closed,/无装备成长/);
 const open=lobbyMarkup({...guest,guideOpen:true});assert.match(open,/1\/2\/3\/4/);assert.match(open,/无装备成长/);assert.match(open,/单人训练/);
 assert.doesNotMatch(open,/Ctrl \+ Q/);
});

test('hero roster exposes every catalog entry, including the latest hero, in training and multiplayer',()=>{
  const ids=['vayne','malphite','vi','blitzcrank','lux','ashe','annie','xinzhao','garen','leesin','swain','ahri','lucian','missfortune','jinx','tryndamere','pantheon','syndra','veigar','akali','masteryi','maokai','leona','morgana','braum','talon'];
  const catalog=Object.fromEntries(ids.map(id=>[id,{
    id,name:id==='braum'?'布隆':id==='talon'?'泰隆':id,title:'测试英雄',role:id==='braum'?'坦克 / 保护':id==='talon'?'刺客 / 爆发':'战士 / 输出',range:65,
    skills:Object.fromEntries(['P','Q','W','E','R'].map(key=>[key,{key,name:'技能',shortDesc:'说明',details:'',stats:'',castType:'self'}]))
  }])) as NonNullable<LobbyViewModel['catalog']>;
  for(const waiting of [room('waiting',[member('host')]),{...room('waiting',[member('host')]),training:true,maxMembers:1}]){
    const vm={...model(waiting),catalog};
    const all=lobbyMarkup(vm);
    assert.match(all,/全部英雄 26 位/);
    assert.equal((all.match(/data-champ="/g)||[]).length,26);
    assert.match(all,/data-champ="braum"[^>]*title="测试英雄 · 坦克 \/ 保护 · 射程 65"/);
    assert.match(all,/data-champ="talon"[^>]*title="测试英雄 · 刺客 \/ 爆发 · 射程 65"/);
    assert.match(all,/data-role="全部" aria-pressed="true"/);
    const filtered=lobbyMarkup({...vm,roleFilter:'坦克'});
    assert.match(filtered,/坦克 1 \/ 26 位/);
    assert.equal((filtered.match(/data-champ="/g)||[]).length,1);
    assert.match(filtered,/data-champ="braum"/);
  }
});

test('room offers fixed faction identity and no player color selector',()=>{
 const html=lobbyMarkup(model(room('waiting',[member('host'),member('friend')])));
 assert.doesNotMatch(html,/data-action="color"|color-palette|主题色/);
 assert.match(html,/#3b82f6/);assert.match(html,/#ef4444/);
});

test('homepage shows online guest names and count without exposing stale names or unsafe HTML',()=>{
  const guest={...model(),onlinePlayers:[{guestId:'host',username:'玩家甲'},{guestId:'friend',username:'<img src=x>'}]};
  const html=lobbyMarkup(guest);
  assert.match(html,/在线玩家 <span>2 人/);
  assert.match(html,/玩家甲（我）/);
  assert.match(html,/&lt;img src=x&gt;/);
  assert.doesNotMatch(html,/<img src=x>/);
  const offline=lobbyMarkup({...guest,connStatus:'disconnected'});
  assert.match(offline,/尚未连接服务器/);
  assert.doesNotMatch(offline,/玩家甲/);
  assert.match(lobbyMarkup({...guest,onlinePlayers:undefined}),/等待服务器同步/);
  assert.doesNotMatch(lobbyMarkup({...guest,room:room('waiting',[member('host')])}),/online-roster/);
});

test('lobby repository link opens safely in a new tab even while disconnected',()=>{
  for(const connStatus of ['connected','disconnected'] as const){
    const html=lobbyMarkup({...model(),connStatus});
    assert.match(html,/<a class="pixel-btn secondary repository-link" href="https:\/\/github\.com\/xiehanff\/lol_web" target="_blank" rel="noopener noreferrer"/);
  }
});
