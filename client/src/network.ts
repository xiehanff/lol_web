import {SNAPSHOT_PROTOCOL_VERSION} from '../../shared/network/snapshotDelta.mjs';
import {SnapshotStream} from '../../shared/network/snapshotStream.mjs';
import {ClientPerformance} from './clientPerformance.ts';
import type {BattleClientMessage,ClientOutboundMessage} from './clientMessages';
import type {
  JoinedMessage,KillFeedEvent,LobbyUpdateMessage,SnapshotMessage,WelcomeMessage,LobbyServerMessage,
} from './protocol';

const BATTLE_INPUTS=new Set(['move','attack_move','attack','stop','cast','cast_start','cast_aim','cast_release','cast_summoner','level_up',
  'dev_level','dev_max_skills','dev_options','dev_restore','dev_dummy','dev_clear_dummies']);

export type ServerMessage = LobbyServerMessage|WelcomeMessage|LobbyUpdateMessage|JoinedMessage|
  SnapshotMessage|import("./protocol").BattleEffectsMessage|KillFeedEvent|{type:'pong';t:number};

export interface NetworkHandlers {
  onStatus: (status: 'connecting' | 'connected' | 'disconnected') => void;
  onMessage: (msg: ServerMessage) => void;
  onPing: (ms: number) => void;
  onSessionReplaced?:()=>void;
  onBattleInput?:(data:BattleClientMessage,seq:number)=>void;
}

export class NetworkClient {
  readonly performance=new ClientPerformance();
  private ws: WebSocket | null = null;
  private recover?: (code?:number,reason?:string)=>void;
  private pingTimer: number | null = null;
  private retryTimer: number | null = null;
  private retryDelay = 1000;
  private inputSeq=0;
  private lastAimAt=-Infinity;
  private resumeTokens=new Map<string,string>();
  private skipBackup=new Set<string>();
  public currentUrl = '';
  public connected = false;
  private handlers:NetworkHandlers;
  private readonly isolated:boolean;
  constructor(handlers:NetworkHandlers,isolated=false){this.handlers=handlers;this.isolated=isolated;}

  static getDefaultUrl(): string {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    if(import.meta.env?.PROD)return `${proto}//${location.host}/ws`;
    const host = location.hostname || 'localhost';
    return `${proto}//${host}:3001`;
  }
  // sessionStorage isolates normal independent tabs; a reload in this tab
  // can recover its own guest identity. A new tab can offer an offline-only backup.
  private tokenKey():string{return 'lolweb:guest:'+this.currentUrl;}
  private resumeToken():string|undefined{
    if(this.isolated)return this.resumeTokens.get(this.currentUrl);
    try{return this.resumeTokens.get(this.currentUrl)??window.sessionStorage?.getItem(this.tokenKey())??undefined;}catch{return this.resumeTokens.get(this.currentUrl);}
  }
  private backupToken():string|undefined{
    if(this.isolated||this.skipBackup.has(this.currentUrl))return;
    try{return window.localStorage?.getItem(this.tokenKey())??undefined;}catch{return undefined;}
  }
  private saveResumeToken(token:string):void{
    if(!token)return;this.resumeTokens.set(this.currentUrl,token);this.skipBackup.delete(this.currentUrl);
    if(this.isolated)return;
    try{window.sessionStorage?.setItem(this.tokenKey(),token);}catch{/* storage may be disabled */}
  }
  private rememberBattle():void{
    // Merely opening another visitor tab must not replace the last battle's backup.
    if(this.isolated)return;
    const token=this.resumeToken();if(!token)return;
    try{window.localStorage?.setItem(this.tokenKey(),token);}catch{/* storage may be disabled */}
  }
  private clearResumeToken():void{
    this.resumeTokens.delete(this.currentUrl);this.skipBackup.add(this.currentUrl);
    if(this.isolated)return;
    try{window.sessionStorage?.removeItem(this.tokenKey());}catch{/* storage may be disabled */}
  }
  connect(url: string): void {
    this.disconnect();
    this.currentUrl = url;
    this.retryDelay = 1000;
    this.open();
  }

  private open(): void {
    this.handlers.onStatus('connecting');
    let ws: WebSocket;
    try {ws = new WebSocket(this.currentUrl);}
    catch {this.handlers.onStatus('disconnected');return;}
    this.ws = ws;
    let lastLobbyProgress=Date.now();
    let lastBattleProgress=Date.now();
    let lastTick:number|undefined;
    let inBattle=false;
    const stream=new SnapshotStream<SnapshotMessage,ServerMessage>();
    let resyncAt=-Infinity;

    const lost = (code?:number,reason?:string) => {
      if (this.ws !== ws) return;
      this.closeSocket(code,reason);
      this.handlers.onStatus('disconnected');
      this.retryTimer = window.setTimeout(() => {
        this.retryTimer = null;
        this.open();
      }, this.retryDelay);
      this.retryDelay = Math.min(5000, this.retryDelay * 2);
    };
    this.recover=lost;
    const rejectProtocol=(message='游戏协议版本不一致，请刷新网页或联系房主更新服务端')=>{
      if(this.ws!==ws)return;
      this.closeSocket(4003,'snapshot protocol mismatch');
      this.handlers.onStatus('disconnected');
      this.handlers.onMessage({type:'lobby_error',code:'protocol_mismatch',message});
    };
    const established=()=>{
      if(this.connected)return;
      this.connected=true;this.retryDelay=1000;
      this.handlers.onStatus('connected');
    };

    ws.onopen = () => {
      if(this.ws!==ws)return;
      lastLobbyProgress=Date.now();
      const resumeToken=this.resumeToken();
      const recoverToken=resumeToken?undefined:this.backupToken();
      this.send({type:'hello',snapshotProtocol:SNAPSHOT_PROTOCOL_VERSION,...(resumeToken?{resumeToken}:recoverToken?{recoverToken}:{})});
      this.send({type:'ping',t:Date.now()});
    };
    ws.onmessage = (ev) => {
      if(this.ws!==ws)return;
      const receivedAt=performance.now();
      let msg:ServerMessage|undefined;
      try {msg=stream.receive(JSON.parse(String(ev.data)));}
      catch(error){console.warn('Invalid server packet',error);return;}
      const resync=stream.decoder.takeKeyframeRequest();
      if(resync){resyncAt=Date.now();this.send({type:'snapshot_resync',...resync});}
      if(!msg)return;
      if(msg.type==='pong'){
        lastLobbyProgress=Date.now();
        const ms=Math.max(1,Date.now()-msg.t);this.performance.observePing(ms);this.handlers.onPing(ms);return;
      }
      if(msg.type==='lobby_welcome'){
        if(msg.snapshotProtocol!==SNAPSHOT_PROTOCOL_VERSION){rejectProtocol();return;}
        lastLobbyProgress=Date.now();inBattle=false;lastTick=undefined;this.performance.stop();
        this.saveResumeToken(msg.resumeToken);
        this.handlers.onMessage(msg);established();return;
      }
      if(msg.type==='lobby_error'&&msg.code==='protocol_mismatch'){rejectProtocol(msg.message);return;}
      if(msg.type==='welcome'||msg.type==='joined'){
        // Battle initialization is separate from the guest handshake.
        lastBattleProgress=Date.now();
        if(msg.type==='welcome'){lastTick=undefined;this.inputSeq=0;this.performance.stop();}
        if(msg.type==='joined'){inBattle=true;this.rememberBattle();this.performance.start(performance.now(),typeof document!=='undefined'&&document.hidden);}
        this.handlers.onMessage(msg);established();return;
      }
      if(msg.type==='room_state'){
        if(!msg.room||(msg.room.status==='waiting'||msg.room.status==='loading')){inBattle=false;lastTick=undefined;lastLobbyProgress=Date.now();this.performance.stop();}
      }
      if(msg.type==='snapshot'){
        inBattle=true;
        if(msg.tick!==lastTick){lastTick=msg.tick;lastBattleProgress=Date.now();}
      }
      this.handlers.onMessage(msg);
      if(msg.type==='snapshot')this.performance.observeSnapshot(receivedAt,msg.tick,msg.inputAck,performance.now()-receivedAt);
    };
    ws.onclose=(event)=>{
      if(this.ws!==ws)return;
      if(event?.code===1013&&event.reason==='snapshot protocol mismatch'){rejectProtocol();return;}
      if(event?.code===4001){
        // A duplicated tab resumed this identity. Never fight over a token.
        this.clearResumeToken();
        this.closeSocket();
        this.handlers.onStatus('disconnected');
        this.handlers.onSessionReplaced?.();
        return;
      }
      lost();
    };
    ws.onerror=()=>lost();

    // A quiet room has no simulation snapshots, so pongs keep it alive.
    // Once entered, pongs cannot mask stalled authoritative simulation ticks.
    this.pingTimer=window.setInterval(()=>{
      if(this.ws!==ws)return;
      if(inBattle){
        if(stream.decoder.needKeyframe&&Date.now()-resyncAt>=1000){resyncAt=Date.now();this.send({type:'snapshot_resync',epoch:stream.decoder.requestEpoch,lastTick:Number.isFinite(stream.decoder.lastTick)?stream.decoder.lastTick:null});}
        const report=this.performance.take(performance.now(),typeof document!=='undefined'&&document.hidden,typeof document==='undefined'||document.hasFocus());
        if(report)this.send(report);
        if(this.ws!==ws)return;
      }
      if(Date.now()-(inBattle?lastBattleProgress:lastLobbyProgress)>8000){lost();return;}
      this.send({type:'ping',t:Date.now()});
    },2000);
  }

  private clearPing():void{
    if(this.pingTimer!==null){clearInterval(this.pingTimer);this.pingTimer=null;}
  }
  private closeSocket(code?:number,reason?:string):void{
    this.performance.stop();this.clearPing();const ws=this.ws;this.ws=null;this.recover=undefined;this.connected=false;this.inputSeq=0;this.lastAimAt=-Infinity;
    if(ws){ws.onopen=null;ws.onmessage=null;ws.onclose=null;ws.onerror=null;try{ws.close(code,reason);}catch{try{ws.close();}catch{/* already closed */}}}
  }
  send(data:ClientOutboundMessage):number|undefined{
    const ws=this.ws;
    if(!ws||ws.readyState!==WebSocket.OPEN)return;
    // A browser with a stalled outbound TCP queue cannot remain responsive.
    // Reconnect instead of delivering seconds-old gameplay commands later.
    if(ws.bufferedAmount>128*1024){this.recover?.(4002,'outbound congestion');return;}
    const sequenced=BATTLE_INPUTS.has(data.type);
    // Pointer aim samples can be replaced by the next sample. Never skip a
    // release, stop, level-up or other discrete action.
    if(data.type==='cast_aim'){
      const now=performance.now();
      if(ws.bufferedAmount>32*1024||now-this.lastAimAt<1000/30)return;
      this.lastAimAt=now;
    }
    const seq=sequenced?++this.inputSeq:undefined;
    try{
      ws.send(JSON.stringify(seq!==undefined?{...data,seq}:data));
      if(seq!==undefined){this.performance.observeInput(seq,performance.now());this.handlers.onBattleInput?.(data as BattleClientMessage,seq);}
      return seq;
    }catch{this.recover?.();}
  }
  disconnect():void{
    if(this.retryTimer!==null){clearTimeout(this.retryTimer);this.retryTimer=null;}
    this.closeSocket();
  }
}
