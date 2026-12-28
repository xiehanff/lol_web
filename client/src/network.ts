import type {
  JoinedMessage,KillFeedEvent,LobbyUpdateMessage,SnapshotMessage,WelcomeMessage,LobbyServerMessage,
} from './protocol';

export type ServerMessage = LobbyServerMessage|WelcomeMessage|LobbyUpdateMessage|JoinedMessage|
  SnapshotMessage|KillFeedEvent|{type:'pong';t:number};

export interface NetworkHandlers {
  onStatus: (status: 'connecting' | 'connected' | 'disconnected') => void;
  onMessage: (msg: ServerMessage) => void;
  onPing: (ms: number) => void;
  onSessionReplaced?:()=>void;
}

export class NetworkClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private retryTimer: number | null = null;
  private retryDelay = 1000;
  private resumeTokens=new Map<string,string>();
  public currentUrl = '';
  public connected = false;
  private handlers:NetworkHandlers;
  constructor(handlers:NetworkHandlers){this.handlers=handlers;}

  static getDefaultUrl(): string {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = location.hostname || 'localhost';
    return `${proto}//${host}:3001`;
  }
  // sessionStorage isolates normal independent tabs; a reload in this tab
  // can recover its own guest identity, not one from another server.
  private tokenKey():string{return 'lolweb:guest:'+this.currentUrl;}
  private resumeToken():string|undefined{
    try{return this.resumeTokens.get(this.currentUrl)??window.sessionStorage?.getItem(this.tokenKey())??undefined;}catch{return this.resumeTokens.get(this.currentUrl);}
  }
  private saveResumeToken(token:string):void{
    if(!token)return;this.resumeTokens.set(this.currentUrl,token);
    try{window.sessionStorage?.setItem(this.tokenKey(),token);}catch{/* storage may be disabled */}
  }
  private clearResumeToken():void{
    this.resumeTokens.delete(this.currentUrl);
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

    const lost = () => {
      if (this.ws !== ws) return;
      this.closeSocket();
      this.handlers.onStatus('disconnected');
      this.retryTimer = window.setTimeout(() => {
        this.retryTimer = null;
        this.open();
      }, this.retryDelay);
      this.retryDelay = Math.min(5000, this.retryDelay * 2);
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
      this.send({type:'hello',...(resumeToken?{resumeToken}:{})});
      this.send({type:'ping',t:Date.now()});
    };
    ws.onmessage = (ev) => {
      if(this.ws!==ws)return;
      let msg:ServerMessage;
      try {msg=JSON.parse(String(ev.data)) as ServerMessage;}
      catch(error){console.warn('Invalid server packet',error);return;}
      if(msg.type==='pong'){
        lastLobbyProgress=Date.now();
        this.handlers.onPing(Math.max(1,Date.now()-msg.t));return;
      }
      if(msg.type==='lobby_welcome'){
        lastLobbyProgress=Date.now();inBattle=false;lastTick=undefined;
        this.saveResumeToken(msg.resumeToken);
        this.handlers.onMessage(msg);established();return;
      }
      if(msg.type==='welcome'||msg.type==='joined'){
        // Battle initialization is separate from the guest handshake.
        lastBattleProgress=Date.now();
        if(msg.type==='welcome')lastTick=undefined;
        if(msg.type==='joined')inBattle=true;
        this.handlers.onMessage(msg);established();return;
      }
      if(msg.type==='room_state'){
        if(!msg.room||msg.room.status==='waiting'){inBattle=false;lastTick=undefined;lastLobbyProgress=Date.now();}
      }
      if(msg.type==='snapshot'){
        inBattle=true;
        if(msg.tick!==lastTick){lastTick=msg.tick;lastBattleProgress=Date.now();}
      }
      this.handlers.onMessage(msg);
    };
    ws.onclose=(event)=>{
      if(this.ws!==ws)return;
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
    ws.onerror=lost;

    // A quiet room has no simulation snapshots, so pongs keep it alive.
    // Once entered, pongs cannot mask stalled authoritative simulation ticks.
    this.pingTimer=window.setInterval(()=>{
      if(this.ws!==ws)return;
      if(Date.now()-(inBattle?lastBattleProgress:lastLobbyProgress)>8000){lost();return;}
      this.send({type:'ping',t:Date.now()});
    },2000);
  }

  private clearPing():void{
    if(this.pingTimer!==null){clearInterval(this.pingTimer);this.pingTimer=null;}
  }
  private closeSocket():void{
    this.clearPing();const ws=this.ws;this.ws=null;this.connected=false;
    if(ws){ws.onopen=null;ws.onmessage=null;ws.onclose=null;ws.onerror=null;try{ws.close();}catch{/* already closed */}}
  }
  send(data:Record<string,unknown>):void{
    if(this.ws&&this.ws.readyState===WebSocket.OPEN)this.ws.send(JSON.stringify(data));
  }
  disconnect():void{
    if(this.retryTimer!==null){clearTimeout(this.retryTimer);this.retryTimer=null;}
    this.closeSocket();
  }
}
