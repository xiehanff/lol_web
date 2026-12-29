import {randomBytes,randomUUID} from 'node:crypto';
import {WebSocket} from 'ws';
import {GameRoom} from './gameRoom.js';
import {CHAMPIONS,getChampionCatalog} from './champions.js';
import {THEME_COLORS,getMapConfig} from './constants.js';
import {normalizeSummoners} from './summonerSpells.js';
import {createPlayerEntity,sendBattleWelcome,sendBattleJoined} from './roomLifecycle.js';
import {cancelFollow} from './skillFollow.js';
import {parsePacket,isLobbyPacket,isBattlePacket} from './packetValidation.js';
import {sendPacket,takeSocketMetrics} from './socketDelivery.js';
import type {DiagnosticSink} from './diagnosticLog.js';
import {parseClientPerf} from './clientPerfProtocol.js';
import type {LobbyClientMessage,LobbyServerMessage,RoomMember,RoomState,RoomStatus,RoomSummary} from './lobbyProtocol.js';

const MAX_ROOMS=64,MAX_GUESTS=512,MAX_MEMBERS=10;
export const MEMBER_GRACE_MS=90_000,HOST_GRACE_MS=15_000;
const GUEST_GRACE_MS=15*60_000,HELLO_GRACE_MS=10_000,PING_MS=10_000,PONG_TIMEOUT_MS=25_000;
const detachedSocket={readyState:WebSocket.CLOSED,send(){}} as unknown as WebSocket;
interface Session {guestId:string;resumeToken:string;username:string;ws:WebSocket|null;devAllowed:boolean;roomId?:string;disconnectedAt?:number;}
interface Peer {ws:WebSocket;devAllowed:boolean;session?:Session;openedAt:number;lastPong:number;nextPing:number;credits:number;creditAt:number;lastPerfAt?:number;}
interface RoomRecord {id:string;name:string;hostId:string;members:Map<string,RoomMember>;retired:Set<string>;game?:GameRoom;revision:number;lastStatus:RoomStatus;}
const status=(r:RoomRecord):RoomStatus=>r.game?.matchState??'waiting';
const cleanName=(name:string,max:number)=>name.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,max);
const token=()=>randomBytes(24).toString('base64url');

/** Lobby owns transport/session/room membership. GameRoom owns only an active battle. */
export class LobbyCoordinator {
  readonly rooms=new Map<string,RoomRecord>();
  private readonly sessions=new Map<string,Session>();
  private readonly byGuest=new Map<string,Session>();
  private readonly peers=new Map<WebSocket,Peer>();
  private guestNumber=0;
  private timer?:ReturnType<typeof setInterval>;
  constructor(readonly devToolsEnabled=false,private now=Date.now,private readonly log?:DiagnosticSink){}
  start():void{if(!this.timer)this.timer=setInterval(()=>this.sweep(),1000);}
  stop():void{
    if(this.timer){clearInterval(this.timer);this.timer=undefined;}
    for(const r of this.rooms.values())r.game?.stop();
    for(const peer of this.peers.values())try{peer.ws.terminate();}catch{/* mock */}
    this.rooms.clear();this.sessions.clear();this.byGuest.clear();this.peers.clear();
  }
  get playerCount():number{return [...this.peers.values()].filter(p=>p.session?.ws===p.ws).length;}
  get roomCount():number{return this.rooms.size;}
  get networkMetrics(){return [...this.rooms.values()].flatMap(r=>r.game?[r.game.networkMetrics()]:[]);}
  attach(ws:WebSocket,devAllowed=false):void{
    if(this.peers.size>=MAX_GUESTS*2){try{ws.close(1013,'server busy');}catch{/* mock */}return;}
    const t=this.now();this.peers.set(ws,{ws,devAllowed,openedAt:t,lastPong:t,nextPing:t+PING_MS,credits:240,creditAt:t});
  }
  pong(ws:WebSocket):void{const p=this.peers.get(ws);if(p)p.lastPong=this.now();}
  detach(ws:WebSocket,code?:number):void{
    const peer=this.peers.get(ws);if(!peer)return;this.peers.delete(ws);
    const s=peer.session;if(!s||s.ws!==ws)return;
    s.ws=null;s.disconnectedAt=this.now();
    const r=this.roomOf(s),m=r?.members.get(s.guestId);
    if(r&&m){
      m.connected=false;
      if(m.playerId)r.game?.rematchVotes.delete(m.playerId);
      const p=m.playerId?r.game?.players.get(m.playerId):undefined;
      if(p&&p.ws===ws){
        this.log?.('peer_disconnected',{roomId:r.id,playerId:p.id,code:code??null,socket:takeSocketMetrics(ws),input:r.game?.inputs.takeMetrics(p.id)},'warn');
        r.game?.inputs.clear(p.id);
        p.ws=detachedSocket;cancelFollow(p);
        p.moveTarget=null;p.attackTargetId=null;p.attackMoveTarget=null;p.pendingCast=null;p.resumeAttackOnlyInRange=false;
        p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
        if(p.dash)p.dash.resumeAttackTargetId=undefined;
      }
      this.publishRoom(r);
    }
  }
  message(ws:WebSocket,raw:string):void{
    const peer=this.peers.get(ws);if(!peer)return;
    const t=this.now();peer.credits=Math.min(240,peer.credits+(t-peer.creditAt)*.18);peer.creditAt=t;
    if(peer.credits<1){
      const s=peer.session,r=s?this.roomOf(s):undefined,m=s?r?.members.get(s.guestId):undefined;
      this.log?.('peer_rate_limited',{roomId:r?.id,playerId:m?.playerId},'warn');
      this.rejectPeer(ws,'input rate exceeded');return;
    }
    peer.credits--;
    const msg=parsePacket(raw);
    if(!msg){this.error(ws,'invalid_message','无效消息');return;}
    try{
      if(!peer.session){
        if(!isLobbyPacket(msg)||msg.type!=='hello'){this.error(ws,'invalid_message','请先建立游客会话');return;}
        this.hello(peer,msg.resumeToken);return;
      }
      const s=peer.session;if(s.ws!==ws)return; // Replaced socket cannot mutate its resumed session.
      if(isLobbyPacket(msg)){if(msg.type==='hello'){this.error(ws,'wrong_state','会话已建立');return;}this.lobbyAction(s,msg);return;}
      if(msg.type==='client_perf'){
        const r=this.roomOf(s),m=r?.members.get(s.guestId);
        if(!r?.game||!m?.playerId||r.game.players.get(m.playerId)?.ws!==ws)return;
        if(t-(peer.lastPerfAt??-Infinity)<2000)return;
        const sample=parseClientPerf(msg);if(!sample)return;peer.lastPerfAt=t;
        const {type:_,...metrics}=sample;
        this.log?.('client_perf',{roomId:r.id,playerId:m.playerId,...metrics},
          metrics.frameMaxMs>=80||metrics.renderMaxMs>=50||metrics.snapshotGapMaxMs>=150||metrics.ackMaxMs>=150||metrics.pingMaxMs>=150?'warn':'info');
        return;
      }
      if(!isBattlePacket(msg)){this.error(ws,'invalid_message','无效消息');return;}
      if(msg.type==='ping'){sendPacket(ws,{type:'pong',t:msg.t});return;}
      const r=this.roomOf(s),m=r?.members.get(s.guestId),game=r?.game;
      if(!r||!m?.playerId||!game||game.players.get(m.playerId)?.ws!==ws){
        this.error(ws,'wrong_state','尚未进入战斗');return;
      }
      if(msg.type==='join'||msg.type==='change_color'){this.error(ws,'wrong_state','战斗配置已锁定');return;}
      if(msg.type==='rematch'){this.voteRematch(r,m);return;}
      if(game.matchState==='playing'&&!game.inputs.enqueue(m.playerId,ws,msg)){
        // Never silently drop ordered casts/stop commands on queue overflow.
        this.log?.('peer_input_overflow',{roomId:r.id,playerId:m.playerId},'warn');
        this.rejectPeer(ws,'input queue overloaded');
      }
    }catch(error){
      this.log?.('packet_processing_error',{errorType:error instanceof Error?error.name:'unknown'},'error');
      console.warn('Lobby packet rejected');
      this.error(ws,'invalid_message','消息无法处理');
    }
  }
  private rejectPeer(ws:WebSocket,reason:string):void{
    // Stop accepting messages before the asynchronous close handshake.
    this.detach(ws,1013);
    try{ws.close(1013,reason);}catch{try{ws.terminate();}catch{/* detached */}}
  }
  private hello(peer:Peer,resumeToken?:string):void{
    let s=resumeToken?this.sessions.get(resumeToken):undefined;
    const resumed=!!s;
    if(s?.disconnectedAt!==undefined&&this.now()-s.disconnectedAt>=MEMBER_GRACE_MS&&s.roomId)this.leave(s,false);
    if(!s){
      if(this.sessions.size>=MAX_GUESTS){this.error(peer.ws,'room_full','服务器人数已满');this.rejectPeer(peer.ws,'server busy');return;}
      s={guestId:randomUUID(),resumeToken:token(),username:'召唤师'+String(++this.guestNumber).padStart(3,'0'),ws:null,devAllowed:peer.devAllowed};
      this.sessions.set(s.resumeToken,s);this.byGuest.set(s.guestId,s);
    }
    const previous=s.ws;
    peer.session=s;s.ws=peer.ws;s.devAllowed=peer.devAllowed;s.disconnectedAt=undefined;
    if(previous&&previous!==peer.ws)try{previous.close(4001,'session resumed');}catch{/* mock */}
    const r=this.roomOf(s),m=r?.members.get(s.guestId);
    if(r&&m){
      m.connected=true;
      const p=m.playerId?r.game?.players.get(m.playerId):undefined;
      if(p){
        r.game?.inputs.clear(p.id);
        p.ws=peer.ws;
        this.log?.('peer_resumed',{roomId:r.id,playerId:p.id,replaced:!!previous&&previous!==peer.ws});
        if(!s.devAllowed)p.devTraining=undefined;
        else if(this.devToolsEnabled&&!p.devTraining)p.devTraining={noCooldown:false,infiniteResource:false};
      }
      r.revision++;
    }
    this.send(s,{type:'lobby_welcome',guestId:s.guestId,resumeToken:s.resumeToken,resumed,username:s.username,
      rooms:this.roomList(),room:r?this.state(r):null,champions:getChampionCatalog(),mapConfig:getMapConfig(),
      availableColors:THEME_COLORS,devToolsEnabled:this.devToolsEnabled&&s.devAllowed});
    if(r&&m){
      this.publishRoom(r);
      const p=m.playerId?r.game?.players.get(m.playerId):undefined;
      if(p&&r.game){sendBattleWelcome(r.game,p);sendBattleJoined(r.game,p);}
    }
  }
  private lobbyAction(s:Session,msg:Exclude<LobbyClientMessage,{type:'hello'}>):void{
    if(msg.type==='guest_name'){
      const name=cleanName(msg.username,14);if(!name){this.fail(s,'name_invalid','昵称不能为空',msg.type);return;}
      s.username=name;this.send(s,{type:'guest_updated',username:name});
      const r=this.roomOf(s),m=r?.members.get(s.guestId);
      if(r&&m){m.username=name;const p=m.playerId?r.game?.players.get(m.playerId):undefined;if(p)p.username=name;this.publishRoom(r);}
      return;
    }
    if(msg.type==='room_list_request'){this.send(s,{type:'room_list',rooms:this.roomList()});return;}
    if(msg.type==='room_create'){
      if(s.roomId){this.fail(s,'already_in_room','请先退出当前房间',msg.type);return;}
      if(this.rooms.size>=MAX_ROOMS){this.fail(s,'room_full','房间数量已满',msg.type);return;}
      const r:RoomRecord={id:randomUUID(),name:cleanName(msg.name??'',24)||s.username+'的房间',hostId:s.guestId,
        members:new Map(),retired:new Set(),revision:0,lastStatus:'waiting'};
      this.rooms.set(r.id,r);this.join(s,r);return;
    }
    if(msg.type==='room_join'){
      if(s.roomId){this.fail(s,'already_in_room','请先退出当前房间',msg.type);return;}
      const r=this.rooms.get(msg.roomId);
      if(!r){this.fail(s,'room_not_found','房间不存在',msg.type);return;}
      if(status(r)==='ended'){this.fail(s,'wrong_state','本局已结束，请等待重新备战',msg.type);return;}
      if(r.members.size>=MAX_MEMBERS){this.fail(s,'room_full','房间已满',msg.type);return;}
      if(r.retired.has(s.guestId)){this.fail(s,'wrong_state','本局已主动退出，请等待下一局',msg.type);return;}
      this.join(s,r);return;
    }
    if(msg.type==='room_leave'){this.leave(s,true);return;}
    const r=this.roomOf(s),m=r?.members.get(s.guestId);
    if(!r||!m){this.fail(s,'not_in_room','尚未加入房间',msg.type);return;}
    if(msg.type==='room_config'){
      if(m.playerId||status(r)==='ended'){this.fail(s,'wrong_state','战斗配置已锁定',msg.type);return;}
      if(msg.preferredColorId!==undefined){
        if(!THEME_COLORS.some(c=>c.id===msg.preferredColorId)||[...r.members.values()].some(x=>x!==m&&x.preferredColorId===msg.preferredColorId)){
          this.fail(s,'invalid_message','主题色不可用',msg.type);return;
        }
      }
      const nextTeam=msg.team==='auto'?this.pickTeam(r,m):msg.team??m.team;
      const nextChamp=msg.championId??m.championId,nextSummoners=msg.summoners??m.summoners,nextColor=msg.preferredColorId??m.preferredColorId;
      if(nextTeam===m.team&&nextChamp===m.championId&&nextColor===m.preferredColorId&&nextSummoners.every((x,i)=>x===m.summoners[i])){this.send(s,{type:'room_state',room:this.state(r)});return;}
      m.team=nextTeam;m.championId=nextChamp;m.summoners=[...nextSummoners];m.preferredColorId=nextColor;m.ready=false;
      this.publishRoom(r);return;
    }
    if(msg.type==='room_ready'){
      if(status(r)!=='waiting'){this.fail(s,'wrong_state','仅备战阶段可准备',msg.type);return;}
      if(m.ready!==msg.ready){m.ready=msg.ready;this.publishRoom(r);}else this.send(s,{type:'room_state',room:this.state(r)});return;
    }
    if(msg.type==='room_start'){
      if(r.hostId!==s.guestId){this.fail(s,'not_host','仅房主可以开局',msg.type);return;}
      if(status(r)!=='waiting'){this.fail(s,'wrong_state','房间已开局',msg.type);return;}
      if(![...r.members.values()].every(x=>x.ready&&x.connected)){this.fail(s,'not_ready','需要全员在线并准备',msg.type);return;}
      this.startBattle(r);return;
    }
    if(msg.type==='room_enter'){
      if(m.playerId){this.fail(s,'already_entered','已进入战斗',msg.type);return;}
      if(status(r)!=='playing'||!r.game){this.fail(s,'wrong_state','仅进行中可加入战斗',msg.type);return;}
      this.addBattlePlayer(r,m);this.publishRoom(r);
      const p=r.game.players.get(m.playerId!)!;sendBattleWelcome(r.game,p);sendBattleJoined(r.game,p);return;
    }
  }
  private startBattle(r:RoomRecord):void{
    const game=new GameRoom(this.devToolsEnabled,this.log,r.id);r.game=game;r.lastStatus='playing';
    for(const m of r.members.values())this.createBattlePlayer(game,m);
    game.resetWorld();
    this.publishRoom(r);
    for(const p of game.players.values()){sendBattleWelcome(game,p);sendBattleJoined(game,p);}
    this.log?.('room_started',{roomId:r.id,players:r.members.size});
    game.start();
  }
  private createBattlePlayer(game:GameRoom,m:RoomMember){
    const s=this.byGuest.get(m.guestId)!;
    const color=game.allocateColor(m.preferredColorId),id='p_'+game.nextEntityId++;
    const p=createPlayerEntity(id,s.ws??detachedSocket,color);
    p.joined=true;p.username=m.username;p.championId=m.championId;p.championName=CHAMPIONS[m.championId].name;p.team=m.team;p.summoners=[...m.summoners];
    if(this.devToolsEnabled&&s.devAllowed)p.devTraining={noCooldown:false,infiniteResource:false};
    game.players.set(id,p);m.playerId=id;m.preferredColorId=color.id;return p;
  }
  private addBattlePlayer(r:RoomRecord,m:RoomMember):void{
    const game=r.game!;game.resetPlayerForMatch(this.createBattlePlayer(game,m));
  }
  private voteRematch(r:RoomRecord,m:RoomMember):void{
    const game=r.game;if(!game||game.matchState!=='ended'||!m.playerId)return;
    game.rematchVotes.add(m.playerId);
    const eligible=[...r.members.values()].filter(x=>x.connected&&x.playerId);
    const votes=eligible.filter(x=>game.rematchVotes.has(x.playerId!)).length;
    if(votes<Math.max(1,Math.ceil(eligible.length/2)))return;
    this.log?.('room_rematch',{roomId:r.id,tick:game.tick});
    game.stop();r.game=undefined;r.lastStatus='waiting';r.retired.clear();
    for(const member of r.members.values()){member.playerId=undefined;member.ready=false;}
    this.publishRoom(r);
  }
  private join(s:Session,r:RoomRecord):void{
    const used=new Set([...r.members.values()].map(x=>x.preferredColorId));
    const m:RoomMember={guestId:s.guestId,username:s.username,team:this.pickTeam(r),championId:'vayne',
      summoners:normalizeSummoners(undefined),preferredColorId:THEME_COLORS.find(c=>!used.has(c.id))?.id,ready:false,connected:true};
    r.members.set(s.guestId,m);s.roomId=r.id;this.publishRoom(r);
  }
  private leave(s:Session,notify:boolean):void{
    const r=this.roomOf(s);s.roomId=undefined;
    if(r){
      const m=r.members.get(s.guestId);
      if(m?.playerId&&r.game){r.retired.add(s.guestId);r.game.handleDisconnect(m.playerId);}
      r.members.delete(s.guestId);
      if(!r.members.size){this.log?.('room_closed',{roomId:r.id,tick:r.game?.tick??0});r.game?.stop();this.rooms.delete(r.id);}
      else{if(r.hostId===s.guestId)r.hostId=this.nextHost(r);this.publishRoom(r);}
    }
    if(notify){this.send(s,{type:'room_state',room:null});this.send(s,{type:'room_list',rooms:this.roomList()});}
    this.publishList();
  }
  private nextHost(r:RoomRecord):string{return [...r.members.values()].find(x=>x.connected)?.guestId??r.members.keys().next().value??'';}
  private pickTeam(r:RoomRecord,exclude?:RoomMember):'blue'|'red'{
    let blue=0,red=0;for(const m of r.members.values())if(m!==exclude){if(m.team==='blue')blue++;else red++;}
    return blue<=red?'blue':'red';
  }
  sweep():void{
    const now=this.now();
    for(const peer of [...this.peers.values()]){
      if(!peer.session&&now-peer.openedAt>=HELLO_GRACE_MS||now-peer.lastPong>=PONG_TIMEOUT_MS){
        this.detach(peer.ws);try{peer.ws.terminate();}catch{/* mock */}continue;
      }
      if(now>=peer.nextPing){peer.nextPing=now+PING_MS;try{peer.ws.ping();}catch{/* mock */}}
    }
    for(const s of [...this.sessions.values()]){
      if(s.ws||s.disconnectedAt===undefined)continue;
      const elapsed=now-s.disconnectedAt;
      if(s.roomId&&elapsed>=MEMBER_GRACE_MS)this.leave(s,false);
      if(!s.roomId&&elapsed>=GUEST_GRACE_MS){this.sessions.delete(s.resumeToken);this.byGuest.delete(s.guestId);}
    }
    for(const r of this.rooms.values()){
      const host=this.byGuest.get(r.hostId);
      if(host?.disconnectedAt!==undefined&&now-host.disconnectedAt>=HOST_GRACE_MS){
        const next=[...r.members.values()].find(x=>x.connected)?.guestId;
        if(next&&next!==r.hostId){r.hostId=next;this.publishRoom(r);}
      }
      const current=status(r);
      if(current!==r.lastStatus){r.lastStatus=current;this.publishRoom(r);}
    }
  }
  roomList():RoomSummary[]{
    return [...this.rooms.values()].map(r=>({id:r.id,name:r.name,status:status(r),hostId:r.hostId,
      memberCount:r.members.size,connectedCount:[...r.members.values()].filter(m=>m.connected).length,
      playingCount:[...r.members.values()].filter(m=>m.playerId).length,maxMembers:MAX_MEMBERS}));
  }
  private roomOf(s:Session):RoomRecord|undefined{return s.roomId?this.rooms.get(s.roomId):undefined;}
  private state(r:RoomRecord):RoomState{return {id:r.id,name:r.name,status:status(r),hostId:r.hostId,revision:r.revision,maxMembers:MAX_MEMBERS,
    members:[...r.members.values()].map(m=>({...m,summoners:[...m.summoners]}))};}
  private publishRoom(r:RoomRecord):void{
    r.revision++;const room=this.state(r);
    for(const m of r.members.values()){const s=this.byGuest.get(m.guestId);if(s)this.send(s,{type:'room_state',room});}
    this.publishList();
  }
  private publishList():void{const rooms=this.roomList();for(const s of this.sessions.values())this.send(s,{type:'room_list',rooms});}
  private send(s:Session,msg:LobbyServerMessage):void{if(s.ws)sendPacket(s.ws,msg);}
  private fail(s:Session,code:string,message:string,action?:string):void{if(s.ws)this.error(s.ws,code,message,action);}
  private error(ws:WebSocket,code:string,message:string,action?:string):void{sendPacket(ws,{type:'lobby_error',code,message,action});}
}
