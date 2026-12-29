import type {
  ChampionId,ChampionMeta,LobbyClientMessage,LobbyWelcomeMessage,RoomState,RoomSummary,SummonerId,Team,ThemeColorDef,
} from './protocol';
import {getChampionSprite} from './sprites';
import {IdleWarmup} from './idleWarmup';
import {isSummonerSlot,selectSummoner} from './summonerUi';
import {roomActions,joinableRoom} from './roomLobbyState';
import {lobbyMarkup,type LobbyViewModel} from './roomLobbyView';
import {updateHudDom} from './hudDom';

export class LobbyManager implements LobbyViewModel{
  readonly element:HTMLDivElement;
  connStatus:'connected'|'connecting'|'disconnected'='disconnected';
  pingMs=0;
  serverVersion?:string;
  guideOpen=false;
  reconnectNotice=false;
  guestId:string|null=null;
  username='';
  nameDraft='';
  serverUrl:string;
  roomNameDraft='';
  rooms:RoomSummary[]=[];
  room:RoomState|null=null;
  catalog:Record<ChampionId,ChampionMeta>|null=null;
  colors:ThemeColorDef[]=[];
  roleFilter='全部';
  error='';
  pending:string|null=null;
  private visible=true;
  private readonly previewWarmup=new IdleWarmup();
  private readonly paintedPreviews=new WeakMap<HTMLCanvasElement,string>();
  private submittedName:string|null=null;
  private expected:LobbyClientMessage|null=null;

  constructor(root:HTMLElement,defaultUrl:string,private send:(msg:LobbyClientMessage)=>void,private connect:(url:string)=>void){
    this.serverUrl=defaultUrl;
    this.element=document.createElement('div');
    this.element.className='lobby-overlay';
    root.appendChild(this.element);
    this.element.addEventListener('click',event=>this.click(event));
    this.element.addEventListener('input',event=>this.changeInput(event));
    this.element.addEventListener('keydown',event=>{
      if(event.key!=='Enter'||!(event.target instanceof HTMLInputElement))return;
      if(event.target.id==='lb-username'){event.preventDefault();this.rename();}
      if(event.target.id==='lb-room-name'){event.preventDefault();this.create();}
      if(event.target.id==='lb-url'){event.preventDefault();this.reconnect();}
    });
    this.render();
  }

  setStatus(status:LobbyViewModel['connStatus']):void{
    this.connStatus=status;
    if(status==='disconnected'){
      this.serverVersion=undefined;
      this.reconnectNotice=!!this.guestId;
      this.pending=null;this.expected=null;this.pingMs=0;
    }
    if(status==='connected')this.reconnectNotice=false;
    this.render();
  }

  setPing(ms:number):void{
    this.pingMs=ms;
    const status=this.element.querySelector('.status-badge span:last-child');
    if(status&&this.connStatus==='connected')status.textContent='已连接服务器 · '+ms+' ms';
  }

  welcome(msg:LobbyWelcomeMessage):void{
    this.guestId=msg.guestId;this.serverVersion=msg.version;
    this.username=msg.username;this.nameDraft=msg.username;
    this.catalog=msg.champions;this.colors=msg.availableColors;
    this.rooms=msg.rooms;this.room=msg.room;
    this.pending=null;this.expected=null;this.submittedName=null;this.error='';this.reconnectNotice=false;
    this.render();
  }

  setRoomList(rooms:RoomSummary[]):void{
    this.rooms=rooms;
    if(!this.room)this.render();
  }

  setRoom(room:RoomState|null):void{
    if(room&&this.room?.id===room.id&&room.revision<this.room.revision)return;
    const changedRoom=room?.id!==this.room?.id;
    if(changedRoom){this.roleFilter='全部';this.error='';}
    this.room=room;
    const self=room?.members.find(m=>m.guestId===this.guestId);
    if(self)this.setUsername(self.username,false);
    if(this.pending){
      const expected=this.expected;
      const configDone=expected?.type==='room_config'&&!!self&&
        (expected.team===undefined||self.team===expected.team)&&
        (expected.championId===undefined||self.championId===expected.championId)&&
        (expected.preferredColorId===undefined||self.preferredColorId===expected.preferredColorId)&&
        (expected.summoners===undefined||expected.summoners.every((id,i)=>id===self.summoners[i]));
      const readyDone=expected?.type==='room_ready'&&self?.ready===expected.ready;
      const complete=(this.pending==='room_leave'&&!room)||
        (['room_join','room_create'].includes(this.pending)&&!!room)||
        (this.pending==='room_start'&&room?.status==='playing')||
        (this.pending==='room_enter'&&!!self?.playerId)||configDone||readyDone;
      if(complete){this.pending=null;this.expected=null;this.error='';}
    }
    this.render(changedRoom);
  }

  setUsername(username:string,render=true):void{
    if(this.nameDraft===this.username||this.nameDraft.trim()===username||this.nameDraft.trim()===this.submittedName)this.nameDraft=username;
    this.submittedName=null;
    this.username=username;
    if(render)this.render();
  }

  showError(message:string):void{this.pending=null;this.expected=null;this.submittedName=null;this.error=message;this.render();}
  sessionReplaced():void{this.guestId=null;this.room=null;this.rooms=[];this.pending=null;this.reconnectNotice=false;this.showError('该游客会话已在另一个窗口恢复。点击重连可作为新游客进入。');}
  hide():void{this.visible=false;this.previewWarmup.replace([]);this.element.style.display='none';}
  show():void{this.visible=true;this.element.style.display='';this.render();}
  destroy():void{this.previewWarmup.replace([]);this.element.remove();}

  private render(resetScroll=false):void{
    if(!this.visible)return;
    updateHudDom(this.element,lobbyMarkup(this));
    for(const [id,value] of [['lb-username',this.nameDraft],['lb-url',this.serverUrl],['lb-room-name',this.roomNameDraft]]){
      const input=this.element.querySelector<HTMLInputElement>('#'+id);
      if(input&&input.value!==value)input.value=value;
    }
    if(resetScroll)this.focusRosterIfNeeded();
    const me=this.room?.members.find(m=>m.guestId===this.guestId);
    const color=this.colors.find(c=>c.id===me?.preferredColorId)??this.colors[0];
    if(!color)return;
    const pending:(()=>void)[]=[];
    for(const cv of this.element.querySelectorAll<HTMLCanvasElement>('canvas[data-preview]')){
      const id=cv.dataset.preview as ChampionId,key=id+':'+color.hex;
      if(this.paintedPreviews.get(cv)===key)continue;
      const paint=()=>{
        if(!this.visible||!cv.isConnected||this.paintedPreviews.get(cv)===key)return;
        const canvas=cv.getContext('2d');if(!canvas)return;
        canvas.imageSmoothingEnabled=false;canvas.clearRect(0,0,cv.width,cv.height);
        const sp=getChampionSprite(id,color,'idle',false,2);
        canvas.drawImage(sp,(cv.width-sp.width)/2,(cv.height-sp.height)/2+2);
        this.paintedPreviews.set(cv,key);
      };
      // Selected hero first, then one preview per idle slice. Room-state
      // WebSocket events no longer repaint the entire roster synchronously.
      if(id===me?.championId)pending.unshift(paint);else pending.push(paint);
    }
    this.previewWarmup.replace(pending);
  }
  /** The page, not the hero grid, owns scrolling. On short screens bring
   * the roster into view without moving its heading above the viewport. */
  private focusRosterIfNeeded():void{
    this.element.scrollTop=0;
    const grid=this.element.querySelector('.champ-grid'),heading=this.element.querySelector('.roster-filters'),footer=this.element.querySelector('.room-start-footer');
    if(!grid||!heading||!footer)return;
    const top=this.element.getBoundingClientRect().top;
    const end=Math.min(this.element.getBoundingClientRect().bottom,footer.getBoundingClientRect().top);
    const hidden=grid.getBoundingClientRect().bottom-end;
    if(hidden>0)this.element.scrollTop=Math.max(0,Math.min(hidden+8,heading.getBoundingClientRect().top-top-8));
  }
  private command(msg:LobbyClientMessage,pending=false):void{
    if(this.connStatus!=='connected'||this.pending)return;
    this.error='';
    if(pending){this.pending=msg.type;this.expected=msg;this.render();}
    this.send(msg);
  }
  private rename():void{
    const username=this.nameDraft.trim();
    if(username&&username!==this.username&&!this.pending&&this.connStatus==='connected'){this.submittedName=username;this.command({type:'guest_name',username});}
  }
  private create():void{
    if(!this.room)this.command({type:'room_create',name:this.roomNameDraft.trim()||undefined},true);
  }
  private reconnect():void{
    this.error='';
    // Explicit server change does not send room_leave to the old room.
    this.connect(this.serverUrl.trim());
  }

  private changeInput(event:Event):void{
    const input=event.target;if(!(input instanceof HTMLInputElement))return;
    if(input.id==='lb-url')this.serverUrl=input.value;
    else if(input.id==='lb-room-name')this.roomNameDraft=input.value;
    else if(input.id==='lb-username'){
      this.nameDraft=input.value;
      const button=this.element.querySelector<HTMLButtonElement>('[data-action="rename"]');
      if(button)button.disabled=this.connStatus!=='connected'||!input.value.trim()||input.value.trim()===this.username;
    }
  }

  private click(event:MouseEvent):void{
    const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>('button'):null;
    if(!button||button.disabled)return;
    const action=button.dataset.action;
    if(action==='reconnect'){this.reconnect();return;}
    if(action==='rename'){this.rename();return;}
    if(action==='refresh'){this.command({type:'room_list_request'});return;}
    if(action==='create'){this.create();return;}
    if(action==='guide'){this.guideOpen=!this.guideOpen;this.render();return;}
    if(action==='training'){if(!this.room)this.command({type:'room_create',training:true},true);return;}
    if(action==='join'){
      const room=this.rooms.find(r=>r.id===button.dataset.roomId);
      if(!this.room&&room&&joinableRoom(room))this.command({type:'room_join',roomId:room.id},true);
      return;
    }
    if(action==='leave'){
      if(this.room)this.command({type:'room_leave'},true);
      return;
    }
    const a=roomActions(this.room,this.guestId);
    if(action==='ready'){
      if(a.canReady&&a.me)this.command({type:'room_ready',ready:!a.me.ready},true);
      return;
    }
    if(action==='start'){if(a.canStart)this.command({type:'room_start'},true);return;}
    if(action==='enter'){if(a.canEnter)this.command({type:'room_enter'},true);return;}
    if(action==='role'){this.roleFilter=button.dataset.role??'全部';this.render();return;}
    if(!a.canConfig||!a.me)return;
    if(action==='team'){
      const team=button.dataset.team;
      if((team==='blue'||team==='red')&&team!==a.me.team)this.command({type:'room_config',team:team as Team},true);
    }else if(action==='champion'){
      const id=button.dataset.champ as ChampionId;
      if(this.catalog?.[id]&&id!==a.me.championId)this.command({type:'room_config',championId:id},true);
    }else if(action==='color'){
      const id=button.dataset.color;
      if(id&&id!==a.me.preferredColorId&&this.colors.some(c=>c.id===id))this.command({type:'room_config',preferredColorId:id},true);
    }else if(button.dataset.summonerChoice&&isSummonerSlot(button.dataset.slot)){
      const pair=selectSummoner(a.me.summoners,button.dataset.slot,button.dataset.summonerChoice as SummonerId);
      if(pair[0]!==a.me.summoners[0]||pair[1]!==a.me.summoners[1])this.command({type:'room_config',summoners:pair},true);
    }
  }
}
