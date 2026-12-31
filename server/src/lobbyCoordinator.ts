import {SNAPSHOT_PROTOCOL_VERSION} from '../../shared/network/snapshotDelta.mjs';
import {requestSnapshotKeyframe} from './snapshotDelivery.js';
import {randomBytes,randomUUID} from 'node:crypto';
import {GAME_VERSION} from './gameVersion.js';
import {WebSocket} from 'ws';
import {GameRoom} from './gameRoom.js';
import {prepareArtLabRoom} from './artLabRoom.js';
import {CHAMPIONS,getChampionCatalog} from './champions.js';
import {THEME_COLORS,getMapConfig,teamThemeColor} from './constants.js';
import {normalizeSummoners} from './summonerSpells.js';
import {createPlayerEntity,sendBattleWelcome,sendBattleJoined} from './roomLifecycle.js';
import {cancelFollow} from './skillFollow.js';
import {parsePacket,isLobbyPacket,isBattlePacket} from './packetValidation.js';
import {sendPacket,sendRawPacket,takeSocketMetrics} from './socketDelivery.js';
import type {DiagnosticSink} from './diagnosticLog.js';
import {parseClientPerf} from './clientPerfProtocol.js';
import type {LobbyClientMessage,LobbyServerMessage,RoomMember,RoomState,RoomStatus,RoomSummary,OnlinePlayer} from './lobbyProtocol.js';

const MAX_ROOMS=64,MAX_GUESTS=512,MAX_MEMBERS=10;
export const MEMBER_GRACE_MS=90_000;
const LOADING_TIMEOUT_MS=5*60_000;
const GUEST_GRACE_MS=15*60_000,HELLO_GRACE_MS=10_000,PING_MS=10_000,PONG_TIMEOUT_MS=25_000;
const detachedSocket={readyState:WebSocket.CLOSED,send(){}} as unknown as WebSocket;
interface Session {guestId:string;resumeToken:string;username:string;ws:WebSocket|null;devAllowed:boolean;roomId?:string;disconnectedAt?:number;}
interface Peer {ws:WebSocket;devAllowed:boolean;session?:Session;openedAt:number;lastPong:number;nextPing:number;credits:number;creditAt:number;lastPerfAt?:number;}
interface RoomRecord {id:string;name:string;hostId:string;training?:boolean;members:Map<string,RoomMember>;game?:GameRoom;revision:number;lastStatus:RoomStatus;loadingId?:string;loadingStartedAt?:number;}
const status=(r:RoomRecord):RoomStatus=>r.loadingId?'loading':r.game?.matchState??'waiting';
const cleanName=(name:string,max:number)=>[...name.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim()].slice(0,max).join('');
const token=()=>randomBytes(24).toString('base64url');

/** Lobby owns transport/session/room membership. GameRoom owns only an active battle. */
export class LobbyCoordinator {
  readonly rooms=new Map<string,RoomRecord>();
  private readonly sessions=new Map<string,Session>();
  private readonly byGuest=new Map<string,Session>();
  private readonly peers=new Map<WebSocket,Peer>();
  private guestNumber=0;
  private lastPresence='';
  private timer?:ReturnType<typeof setInterval>;
  constructor(readonly devToolsEnabled=false,private now:()=>number=()=>performance.now(),private readonly log?:DiagnosticSink,private readonly artLab=false){}
  start():void{if(!this.timer)this.timer=setInterval(()=>this.sweep(),1000);}
  stop():void{
    if(this.timer){clearInterval(this.timer);this.timer=undefined;}
    for(const r of this.rooms.values())r.game?.stop();
    for(const peer of this.peers.values())try{peer.ws.terminate();}catch{/* mock */}
    this.rooms.clear();this.sessions.clear();this.byGuest.clear();this.peers.clear();this.lastPresence='';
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
      m.connected=false;if(r.loadingId)m.loaded=false;
      this.suspendPlayer(r,m,ws,code);
      if(r.hostId===s.guestId&&!r.loadingId)this.hostDeparted(r,'host_offline');
      else if(!this.tryRematch(r))this.publishRoom(r);
    }
  }
  message(ws:WebSocket,raw:string|null):void{
    const peer=this.peers.get(ws);if(!peer)return;
    const t=this.now();peer.credits=Math.min(240,peer.credits+Math.max(0,t-peer.creditAt)*.18);peer.creditAt=t;
    if(peer.credits<1){
      const s=peer.session,r=s?this.roomOf(s):undefined,m=s?r?.members.get(s.guestId):undefined;
      this.log?.('peer_rate_limited',{roomId:r?.id,playerId:m?.playerId},'warn');
      this.rejectPeer(ws,'input rate exceeded');return;
    }
    peer.credits--;
    // Binary frames are not part of the JSON protocol, but still consume credits.
    if(raw===null)return;
    const msg=parsePacket(raw);
    if(!msg){this.error(ws,'invalid_message','无效消息');return;}
    try{
      if(!peer.session){
        if(!isLobbyPacket(msg)||msg.type!=='hello'){this.error(ws,'invalid_message','请先建立游客会话');return;}
        if(msg.snapshotProtocol!==SNAPSHOT_PROTOCOL_VERSION){this.error(ws,'protocol_mismatch','游戏已更新，请重新加载网页');this.rejectPeer(ws,'snapshot protocol mismatch');return;}
        this.hello(peer,msg.resumeToken,msg.recoverToken);return;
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
          metrics.frameMaxMs>=80||metrics.renderMaxMs>=50||(metrics.renderP99Ms??0)>=16||metrics.snapshotGapMaxMs>=150||metrics.ackMaxMs>=150||metrics.pingMaxMs>=150?'warn':'info');
        return;
      }
      if(msg.type==='snapshot_resync'){
        const r=this.roomOf(s),m=r?.members.get(s.guestId);
        if(r?.game&&m?.playerId&&r.game.players.get(m.playerId)?.ws===ws&&typeof msg.epoch==='number'&&Number.isSafeInteger(msg.epoch)&&msg.epoch>=-1)requestSnapshotKeyframe(ws,msg.epoch,t);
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
  private hello(peer:Peer,resumeToken?:string,recoverToken?:string):void{
    let s=resumeToken?this.sessions.get(resumeToken):undefined;
    // A fresh browser tab may recover an offline guest, but never displace
    // an existing online tab using only the shared browser backup token.
    const backup=!s&&recoverToken?this.sessions.get(recoverToken):undefined;
    if(backup&&!backup.ws)s=backup;
    const resumed=!!s;
    if(s?.disconnectedAt!==undefined&&this.now()-s.disconnectedAt>=MEMBER_GRACE_MS&&s.roomId&&!this.hasCombatSeat(this.roomOf(s),s.guestId))this.leave(s,false);
    if(!s){
      if(this.sessions.size>=MAX_GUESTS&&!this.evictIdleGuest()){this.error(peer.ws,'room_full','服务器人数已满');this.rejectPeer(peer.ws,'server busy');return;}
      s={guestId:randomUUID(),resumeToken:token(),username:'召唤师'+String(++this.guestNumber).padStart(3,'0'),ws:null,devAllowed:peer.devAllowed};
      this.sessions.set(s.resumeToken,s);this.byGuest.set(s.guestId,s);
    }
    const previous=s.ws;
    peer.session=s;s.ws=peer.ws;s.devAllowed=peer.devAllowed;s.disconnectedAt=undefined;
    if(previous&&previous!==peer.ws)try{previous.close(4001,'session resumed');}catch{/* mock */}
    const r=this.roomOf(s),m=r?.members.get(s.guestId);
    if(r&&m){this.resumeMember(s,r,m);r.revision++;}
    this.send(s,{type:'lobby_welcome',snapshotProtocol:SNAPSHOT_PROTOCOL_VERSION,version:GAME_VERSION,guestId:s.guestId,resumeToken:s.resumeToken,resumed,username:s.username,
      rooms:this.roomList(s.guestId),onlinePlayers:this.onlinePlayers(),room:r?this.state(r):null,champions:getChampionCatalog(),mapConfig:getMapConfig(),
      availableColors:THEME_COLORS,devToolsEnabled:this.devToolsEnabled&&s.devAllowed});
    if(r&&m){
      this.publishRoom(r);
      const p=m.playerId?r.game?.players.get(m.playerId):undefined;
      if(p&&r.game){sendBattleWelcome(r.game,p);sendBattleJoined(r.game,p);}
    }
  }
  /** Under pressure only, release the oldest disconnected lobby-only guest.
   * A voluntarily left battle may still have a resumable seat in another room. */
  private evictIdleGuest():boolean{
    let oldest:Session|undefined;
    const reserved=new Set<string>();
    for(const r of this.rooms.values())for(const m of r.members.values()){
      if(this.hasCombatSeat(r,m.guestId))reserved.add(m.guestId);
    }
    for(const s of this.sessions.values()){
      if(s.ws||s.roomId||s.disconnectedAt===undefined||reserved.has(s.guestId))continue;
      if(!oldest||s.disconnectedAt<oldest.disconnectedAt!)oldest=s;
    }
    if(!oldest)return false;
    this.removeSession(oldest);return true;
  }
  private removeSession(s:Session):void{this.sessions.delete(s.resumeToken);this.byGuest.delete(s.guestId);}
  private lobbyAction(s:Session,msg:Exclude<LobbyClientMessage,{type:'hello'}>):void{
    if(msg.type==='guest_name'){
      const name=cleanName(msg.username,14);if(!name){this.fail(s,'name_invalid','昵称不能为空',msg.type);return;}
      s.username=name;this.send(s,{type:'guest_updated',username:name});
      const r=this.roomOf(s),m=r?.members.get(s.guestId);
      if(r&&m){m.username=name;const p=m.playerId?r.game?.players.get(m.playerId):undefined;if(p)p.username=name;this.publishRoom(r,false);}
      return;
    }
    if(msg.type==='room_list_request'){this.send(s,{type:'room_list',rooms:this.roomList(s.guestId)});return;}
    if(msg.type==='room_create'){
      if(s.roomId){this.fail(s,'already_in_room','请先退出当前房间',msg.type);return;}
      if(this.rooms.size>=MAX_ROOMS){this.fail(s,'room_full','房间数量已满',msg.type);return;}
      const r:RoomRecord={id:randomUUID(),name:msg.training?'单人训练':cleanName(msg.name??'',24)||s.username+'的房间',hostId:s.guestId,training:msg.training===true,
        members:new Map(),revision:0,lastStatus:'waiting'};
      this.rooms.set(r.id,r);this.join(s,r);return;
    }
    if(msg.type==='room_join'){
      if(s.roomId){this.fail(s,'already_in_room','请先退出当前房间',msg.type);return;}
      const r=this.rooms.get(msg.roomId);
      if(!r||r.training){this.fail(s,'room_not_found','房间不存在',msg.type);return;}
      const reserved=r.members.get(s.guestId);
      if(r.game?.matchState==='playing'&&reserved?.playerId&&r.game.players.has(reserved.playerId)){
        s.roomId=r.id;this.resumeMember(s,r,reserved);this.publishRoom(r);
        const p=r.game.players.get(reserved.playerId)!;
        sendBattleWelcome(r.game,p);sendBattleJoined(r.game,p);return;
      }
      if(status(r)!=='waiting'){this.fail(s,'wrong_state','房间已锁定，仅原对局玩家可重连',msg.type);return;}
      if(r.members.size>=MAX_MEMBERS){this.fail(s,'room_full','房间已满',msg.type);return;}
      this.join(s,r);return;
    }
    if(msg.type==='room_leave'){this.leave(s,true);return;}
    const r=this.roomOf(s),m=r?.members.get(s.guestId);
    if(!r||!m){this.fail(s,'not_in_room','尚未加入房间',msg.type);return;}
    if(msg.type==='room_config'){
      if(m.playerId||status(r)!=='waiting'){this.fail(s,'wrong_state','战斗配置已锁定',msg.type);return;}
      // Old clients may still send preferredColorId; it no longer affects the room.
      const nextTeam=msg.team==='auto'?this.pickTeam(r,m):msg.team??m.team;
      const nextChamp=msg.championId??m.championId,nextSummoners=msg.summoners??m.summoners;
      if(nextTeam===m.team&&nextChamp===m.championId&&nextSummoners.every((x,i)=>x===m.summoners[i])){this.send(s,{type:'room_state',room:this.state(r)});return;}
      m.team=nextTeam;m.championId=nextChamp;m.summoners=[...nextSummoners];m.ready=false;
      this.publishRoom(r,false);return;
    }
    if(msg.type==='room_ready'){
      if(r.training){this.fail(s,'wrong_state','单人训练无需准备',msg.type);return;}
      if(status(r)!=='waiting'){this.fail(s,'wrong_state','仅备战阶段可准备',msg.type);return;}
      if(m.ready!==msg.ready){m.ready=msg.ready;this.publishRoom(r,false);}else this.send(s,{type:'room_state',room:this.state(r)});return;
    }
    if(msg.type==='room_start'){
      if(r.hostId!==s.guestId){this.fail(s,'not_host','仅房主可以开局',msg.type);return;}
      if(status(r)!=='waiting'){this.fail(s,'wrong_state','房间已开局',msg.type);return;}
      if(r.training?(r.members.size!==1||!m.connected):![...r.members.values()].every(x=>x.ready&&x.connected)){this.fail(s,'not_ready','需要全员在线并准备',msg.type);return;}
      r.loadingId=randomUUID();r.loadingStartedAt=this.now();r.lastStatus='loading';
      for(const member of r.members.values())member.loaded=false;
      this.publishRoom(r);return;
    }
    if(msg.type==='room_loaded'){
      if(!r.loadingId||msg.loadingId!==r.loadingId)return; // stale or duplicate ack from a previous loading round
      if(!m.connected||m.loaded)return;
      m.loaded=true;
      if([...r.members.values()].every(x=>x.connected&&x.loaded&&this.byGuest.get(x.guestId)?.ws?.readyState===WebSocket.OPEN)){
        this.startBattle(r);
      }else this.publishRoom(r,false);
      return;
    }
  }
  private cancelLoading(r:RoomRecord,message:string):void{
    if(!r.loadingId)return;
    r.loadingId=undefined;r.loadingStartedAt=undefined;r.lastStatus='waiting';
    for(const member of r.members.values()){member.loaded=undefined;member.ready=false;}
    this.publishRoom(r);
    for(const m of r.members.values()){const s=this.byGuest.get(m.guestId);if(s?.roomId===r.id)this.fail(s,'loading_cancelled',message);}
  }

  private startBattle(r:RoomRecord):void{
    r.loadingId=undefined;r.loadingStartedAt=undefined;for(const m of r.members.values())m.loaded=undefined;
    const game=new GameRoom(r.training||this.devToolsEnabled,this.log,r.id);r.game=game;r.lastStatus='playing';
    for(const m of r.members.values())this.createBattlePlayer(game,m,!!r.training);
    game.resetWorld();
    if(this.artLab&&r.training)prepareArtLabRoom(game);
    this.publishRoom(r);
    for(const p of game.players.values()){sendBattleWelcome(game,p);sendBattleJoined(game,p);}
    this.log?.('room_started',{roomId:r.id,players:r.members.size,training:!!r.training});
    game.start();
  }
  private createBattlePlayer(game:GameRoom,m:RoomMember,training=false){
    const s=this.byGuest.get(m.guestId)!;
    const color=teamThemeColor(m.team),id='p_'+game.nextEntityId++;
    const p=createPlayerEntity(id,s.ws??detachedSocket,color);
    p.joined=true;p.username=m.username;p.championId=m.championId;p.championName=CHAMPIONS[m.championId].name;p.team=m.team;p.summoners=[...m.summoners];
    if(training||this.devToolsEnabled&&s.devAllowed)p.devTraining={noCooldown:false,infiniteResource:false};
    game.players.set(id,p);m.playerId=id;return p;
  }
  private hasCombatSeat(r:RoomRecord|undefined,guestId:string):boolean{
    const playerId=r?.members.get(guestId)?.playerId;
    return !!(r?.game?.matchState==='playing'&&playerId&&r.game.players.has(playerId));
  }
  private voteRematch(r:RoomRecord,m:RoomMember):void{
    const game=r.game;if(!game||game.matchState!=='ended'||!m.playerId)return;
    game.rematchVotes.add(m.playerId);
    this.tryRematch(r);
  }
  private tryRematch(r:RoomRecord):boolean{
    const game=r.game;if(!game||game.matchState!=='ended')return false;
    const eligible=this.onlineCombatMembers(r);
    if(!eligible.length)return false;
    const votes=eligible.filter(x=>game.rematchVotes.has(x.playerId!)).length;
    if(votes<Math.max(1,Math.ceil(eligible.length/2)))return false;
    this.log?.('room_rematch',{roomId:r.id,tick:game.tick});
    game.stop();r.game=undefined;r.lastStatus='waiting';
    for(const member of r.members.values()){
      const s=this.byGuest.get(member.guestId);
      if(s?.roomId!==r.id||!member.connected&&s.disconnectedAt!==undefined&&this.now()-s.disconnectedAt>=MEMBER_GRACE_MS){
        if(s?.roomId===r.id)s.roomId=undefined;
        r.members.delete(member.guestId);continue;
      }
      member.playerId=undefined;member.ready=false;
    }
    this.publishRoom(r);
    return true;
  }
  private join(s:Session,r:RoomRecord):void{
    const m:RoomMember={guestId:s.guestId,username:s.username,team:this.pickTeam(r),championId:'vayne',
      summoners:normalizeSummoners(undefined),ready:false,connected:true};
    r.members.set(s.guestId,m);s.roomId=r.id;this.publishRoom(r);
  }
  private suspendPlayer(r:RoomRecord,m:RoomMember,ws:WebSocket|null,code?:number,voluntary=false):void{
    if(!m.playerId||!r.game)return;
    r.game.rematchVotes.delete(m.playerId);
    const p=r.game.players.get(m.playerId);if(!p)return;
    if(ws&&p.ws===ws)this.log?.(voluntary?'player_left_match':'peer_disconnected',{roomId:r.id,playerId:p.id,code:code??null,socket:takeSocketMetrics(ws),input:r.game.inputs.takeMetrics(p.id)},'warn');
    r.game.inputs.clear(p.id);p.ws=detachedSocket;cancelFollow(p);
    p.moveTarget=null;p.attackTargetId=null;p.attackMoveTarget=null;p.pendingCast=null;p.resumeAttackOnlyInRange=false;
    p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;
    if(p.dash)p.dash.resumeAttackTargetId=undefined;
  }
  private resumeMember(s:Session,r:RoomRecord,m:RoomMember):void{
    m.connected=true;m.username=s.username;if(r.loadingId)m.loaded=false;
    const p=m.playerId?r.game?.players.get(m.playerId):undefined;
    if(p&&s.ws){
      const replaced=p.ws!==detachedSocket&&p.ws!==s.ws;
      if(replaced){takeSocketMetrics(p.ws);r.game?.inputs.takeMetrics(p.id);}
      r.game?.inputs.clear(p.id);p.ws=s.ws;p.username=s.username;
      this.log?.('peer_resumed',{roomId:r.id,playerId:p.id,replaced});
      if(!r.training&&!s.devAllowed)p.devTraining=undefined;
      else if((r.training||this.devToolsEnabled)&&!p.devTraining)p.devTraining={noCooldown:false,infiniteResource:false};
    }
  }
  private onlineCombatMembers(r:RoomRecord):RoomMember[]{
    if(!r.game)return [];
    return [...r.members.values()].filter(m=>{
      const s=this.byGuest.get(m.guestId),p=m.playerId?r.game?.players.get(m.playerId):undefined;
      return m.connected&&s?.roomId===r.id&&s.ws?.readyState===WebSocket.OPEN&&p?.joined&&p.ws===s.ws;
    });
  }
  private hostDeparted(r:RoomRecord,reason:'host_offline'|'host_left'):void{
    const successor=this.onlineCombatMembers(r).find(m=>m.guestId!==r.hostId);
    if(!successor){this.closeRoom(r,reason);return;}
    // Only migrate lobby ownership. Keep the existing simulation, entities,
    // socket bindings, queued inputs and all match progress unchanged.
    const previous=r.members.get(r.hostId)?.playerId;
    r.hostId=successor.guestId;
    this.log?.('room_host_transferred',{roomId:r.id,previousPlayerId:previous,playerId:successor.playerId,reason});
    if(!this.tryRematch(r))this.publishRoom(r);
  }
  private closeRoom(r:RoomRecord,reason:'host_offline'|'host_left'|'empty'):void{
    this.log?.('room_closed',{roomId:r.id,tick:r.game?.tick??0,reason});
    r.game?.stop();r.game?.inputs.reset();this.rooms.delete(r.id);
    // Keep guest WebSockets connected to the lobby, but invalidate every
    // binding to the discarded match before allowing a new room join.
    for(const m of r.members.values()){
      const s=this.byGuest.get(m.guestId);if(s?.roomId!==r.id)continue;
      s.roomId=undefined;m.connected=false;
      this.sendHome(s);
      if(s.guestId!==r.hostId&&reason!=='empty'){
        this.fail(s,reason,reason==='host_offline'?'房主已离线，房间已解散。':'房主已退出，房间已解散。');
      }
    }
    r.game=undefined;if(!r.training)this.publishList();
  }
  private leave(s:Session,notify:boolean):void{
    const r=this.roomOf(s);
    const wasHost=r?.hostId===s.guestId;
    s.roomId=undefined;
    if(notify)this.sendHome(s);
    if(r){
      const m=r.members.get(s.guestId);
      if(m?.playerId&&r.game?.matchState==='playing'){
        // The hero remains in the actual battle (including damage, cooldowns,
        // respawn and growth); leaving is not a reset or escape from combat.
        m.connected=false;this.suspendPlayer(r,m,s.ws,undefined,true);
      }else{
        // Finished matches keep every participant's final statistics until
        // rematch or room closure, even after their seat is released.
        if(m?.playerId&&r.game)this.suspendPlayer(r,m,s.ws,undefined,true);
        r.members.delete(s.guestId);
      }
      if(wasHost)this.hostDeparted(r,notify?'host_left':'host_offline');
      else if(!r.members.size)this.closeRoom(r,'empty');
      else if(r.loadingId)this.cancelLoading(r,'有玩家退出加载，请重新准备。');
      else if(!this.tryRematch(r))this.publishRoom(r);
      if(r.training&&notify)this.send(s,{type:'room_list',rooms:this.roomList(s.guestId)});
    }
    if(!r&&notify)this.send(s,{type:'room_list',rooms:this.roomList(s.guestId)});
  }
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
      if(s.roomId&&elapsed>=MEMBER_GRACE_MS&&!this.hasCombatSeat(this.roomOf(s),s.guestId))this.leave(s,false);
      const reserved=[...this.rooms.values()].some(r=>this.hasCombatSeat(r,s.guestId));
      if(!s.roomId&&!reserved&&elapsed>=GUEST_GRACE_MS)this.removeSession(s);
    }
    for(const r of [...this.rooms.values()]){
      const host=this.byGuest.get(r.hostId);
      if(!r.members.get(r.hostId)?.connected||host?.roomId!==r.id){
        // Before simulation starts, a disconnected loading host retains its
        // seat for the same grace period as the other locked participants.
        if(r.loadingId&&host?.roomId===r.id&&host.disconnectedAt!==undefined&&now-host.disconnectedAt<MEMBER_GRACE_MS&&now-(r.loadingStartedAt??now)<LOADING_TIMEOUT_MS)continue;
        this.hostDeparted(r,'host_offline');continue;
      }
      if(r.loadingId&&now-(r.loadingStartedAt??now)>=LOADING_TIMEOUT_MS){this.cancelLoading(r,'资源加载超时，请重新准备。');continue;}
      const current=status(r);
      if(current!==r.lastStatus){
        if(current==='ended')for(const m of r.members.values()){
          if(this.byGuest.get(m.guestId)?.roomId!==r.id)r.members.delete(m.guestId);
        }
        r.lastStatus=current;if(!this.tryRematch(r))this.publishRoom(r);
      }else if(current==='ended')this.tryRematch(r);
    }
    this.publishPresence();
  }
  private onlinePlayers():OnlinePlayer[]{
    return [...this.sessions.values()].filter(s=>s.ws?.readyState===WebSocket.OPEN)
      .map(s=>({guestId:s.guestId,username:s.username}));
  }
  private sendHome(s:Session):void{
    this.send(s,{type:'online_players',players:this.onlinePlayers()});
    this.send(s,{type:'room_state',room:null});
  }
  /** Coalesce joins, nicknames and disconnects on the existing 1s sweep.
   * Only lobby viewers receive broadcasts; returning players get a fresh list. */
  private publishPresence():void{
    const payload=JSON.stringify({type:'online_players',players:this.onlinePlayers()});
    if(payload===this.lastPresence)return;
    this.lastPresence=payload;
    for(const s of this.sessions.values())if(s.ws&&!s.roomId)sendRawPacket(s.ws,payload,'online_players');
  }
  roomList(guestId?:string):RoomSummary[]{
    return [...this.rooms.values()].filter(r=>!r.training).map(r=>({id:r.id,name:r.name,status:status(r),hostId:r.hostId,
      memberCount:r.members.size,connectedCount:[...r.members.values()].filter(m=>m.connected).length,
      playingCount:this.onlineCombatMembers(r).length,maxMembers:MAX_MEMBERS,canResume:!!(guestId&&r.game?.matchState==='playing'&&r.members.get(guestId)?.playerId)}));
  }
  private roomOf(s:Session):RoomRecord|undefined{return s.roomId?this.rooms.get(s.roomId):undefined;}
  private state(r:RoomRecord):RoomState{return {id:r.id,name:r.name,status:status(r),hostId:r.hostId,revision:r.revision,maxMembers:r.training?1:MAX_MEMBERS,training:r.training||undefined,loadingId:r.loadingId,
    members:[...r.members.values()].map(m=>({...m,summoners:[...m.summoners]}))};}
  private publishRoom(r:RoomRecord,listChanged=true):void{
    r.revision++;const payload=JSON.stringify({type:'room_state',room:this.state(r)});
    for(const m of r.members.values()){const s=this.byGuest.get(m.guestId);if(s?.roomId===r.id&&s.ws)sendRawPacket(s.ws,payload,'room_state');}
    if(listChanged&&!r.training)this.publishList();
  }
  private publishList():void{
    const baseSummaries=this.roomList();
    const baseJson=JSON.stringify({type:'room_list',rooms:baseSummaries});
    const resumableGuests=new Set<string>();
    for(const r of this.rooms.values()){
      if(r.training||r.game?.matchState!=='playing')continue;
      for(const m of r.members.values())if(m.playerId&&r.game.players.has(m.playerId))resumableGuests.add(m.guestId);
    }
    for(const s of this.sessions.values()){
      if(!s.ws||s.roomId)continue;
      if(resumableGuests.has(s.guestId))this.send(s,{type:'room_list',rooms:this.roomList(s.guestId)});
      else sendRawPacket(s.ws,baseJson,'room_list');
    }
  }
  private send(s:Session,msg:LobbyServerMessage):void{if(s.ws)sendPacket(s.ws,msg);}
  private fail(s:Session,code:string,message:string,action?:string):void{if(s.ws)this.error(s.ws,code,message,action);}
  private error(ws:WebSocket,code:string,message:string,action?:string):void{sendPacket(ws,{type:'lobby_error',code,message,action});}
}
