/// <reference types="vite/client" />
import Phaser from 'phaser';
import {syncHeroDetails} from './heroV2Sprites';
import {loadLobbyRoster} from './lobbyRoster';
import {battleAssetsReady,loadBattleAssets} from './battleAssets';
import {LoadingScreen} from './loadingScreen';
import {clearBattleSpriteWarmup} from './sprites';
import {ArtLabSession} from './artLab/session';
import type {ChampionId,JoinedMessage,SnapshotMessage,RoomState,MapConfig} from './protocol';
import { SoundEngine } from './audio';
import { HudManager } from './hud';
import { LobbyManager } from './hudLobby';
import { InputController } from './input';
import { DevPanel } from './devPanel';
import { LeaveRoomDialog } from './leaveRoomDialog';
import { NetworkClient } from './network';
import { GameRenderer } from './renderer';
import './style.css';
import {battleCanvasSize,BattleResizeQueue,battlePresentationOptions} from './battlePresentation';
import {blockGamePageMenus} from './browserGestures';
import {bindGameFullscreen} from './gameFullscreen';
// Block the page menu before asset loading and before any HUD exists.
const unblockMenus=blockGamePageMenus(window);
const disposeFullscreen=bindGameFullscreen(document);
const readCanvasSize=()=>battleCanvasSize(window.innerWidth,window.innerHeight,window.devicePixelRatio);
let rasterDensity=readCanvasSize().density;
const loading=new LoadingScreen();

class BattleScene extends Phaser.Scene {
  private battleRenderer!:GameRenderer;
  private inputController!:InputController;
  private net!:NetworkClient;
  private hud!:HudManager;
  private frameStart:number|undefined;
  constructor(){super('battle');}
  create():void{
    const {renderer,input,net,hud}=bootBattle(this);this.hud=hud;this.battleRenderer=renderer;this.inputController=input;this.net=net;
    const afterRender=()=>{
      if(this.frameStart===undefined)return;
      const hidden=document.hidden,me=renderer.getLocalPlayer();
      net.performance.observeMovement(hidden,renderer.localPrediction.expectedWalk,me?renderer.interp.get(me.id):undefined,me??undefined,me?.facing??0,renderer.positionInterpolator.bridgingWalk);
      net.performance.observeFrame(this.frameStart,performance.now()-this.frameStart,hidden);hud.observeFrame(this.frameStart,hidden);this.frameStart=undefined;
    };
    this.game.events.on(Phaser.Core.Events.POST_RENDER,afterRender);
    this.events.once('shutdown',()=>this.game.events.off(Phaser.Core.Events.POST_RENDER,afterRender));
  }
  setRasterDensity(density:number):void{this.battleRenderer?.setRasterDensity(density);}
  update(_time:number,delta:number):void{
    this.frameStart=performance.now();
    this.battleRenderer?.render(Math.min(.05,Math.max(.001,delta/1000)),this.inputController.keysDown);
  }
}

function bootBattle(scene:Phaser.Scene){
  const hudRoot=document.getElementById('hud-root') as HTMLElement;
  const audio=new SoundEngine(),renderer=new GameRenderer(scene,audio,rasterDensity);
  const labParams=import.meta.env.DEV&&import.meta.env.VITE_ART_LAB==='1'?new URLSearchParams(location.search):null;
  const labHero=labParams?.get('artLab') as ChampionId|null|undefined;
  const defaultWsUrl=labHero?`ws://${location.host}/art-lab-ws`:NetworkClient.getDefaultUrl();
  let artLab:ArtLabSession|undefined;
  let input!:InputController,hud!:HudManager,training!:DevPanel,lobby!:LobbyManager;
  let leavePending=false,detailRoster='',entryGeneration=0,initial=true,telemetryStarted=false;
  let activeLoadingId:string|undefined,mapConfig:MapConfig|undefined;
  let pendingJoin:JoinedMessage|undefined,waitingSnapshot:SnapshotMessage|undefined;
  const leaveDialog=new LeaveRoomDialog();
  let detailTimer:ReturnType<typeof setTimeout>|undefined;
  const rosterIds=(visible:ChampionId[]=[])=>{
    const members=lobby.room?.members??[],self=members.find(m=>m.guestId===lobby.guestId);
    return [...new Set([...(self?[self.championId]:[]),...members.map(m=>m.championId),...visible])];
  };
  const prepareRoster=(visible:ChampionId[]=[])=>{
    const ids=rosterIds(visible);if(!battleAssetsReady(ids))return;
    const signature=ids.join(',');
    if(signature===detailRoster)return;detailRoster=signature;clearTimeout(detailTimer);
    detailTimer=setTimeout(()=>{void syncHeroDetails(ids,true);},3000);
  };
  const roomLoading=(room:RoomState)=>{
    const id=room.loadingId;if(!id)return;
    if(activeLoadingId===id){loading.roster(room.members);return;}
    activeLoadingId=id;const generation=++entryGeneration;
    const ids=rosterIds();
    const valid=()=>generation===entryGeneration&&lobby.room?.loadingId===id&&lobby.room.status==='loading';
    const run=async()=>{
      if(!valid())return;
      loading.show('正在加载对战资源','正在准备本局英雄、地图单位和技能特效');
      loading.roster(lobby.room!.members);
      loading.allowLeave(()=>net.send({type:'room_leave'}));
      if(mapConfig)renderer.prepareMap(mapConfig);
      const report=await loadBattleAssets(ids,p=>{if(valid())loading.progress(p);});
      if(!valid())return;
      if(report.failed.length){
        loading.fail('资源加载失败：'+report.failed.join('、')+'。请重试。',()=>void run());return;
      }
      loading.detail('正在准备地图…');
      await renderer.mapRenderer.waitUntilPrepared();
      if(!valid())return;
      renderer.fx.pixels.prepareLoadedArt();renderer.fx.talonBlades.prepareLoadedArt();
      loading.detail('资源已就绪，等待其他玩家…');
      net.send({type:'room_loaded',loadingId:id});
    };
    void run();
  };
  const resetBattle=()=>{
    entryGeneration++;activeLoadingId=undefined;pendingJoin=undefined;waitingSnapshot=undefined;telemetryStarted=false;net.performance.stop();
    if(!initial)loading.hide();
    leaveDialog.cancel();leavePending=false;detailRoster='';clearTimeout(detailTimer);clearBattleSpriteWarmup();training.reset();input.resetSession();renderer.resetSession();void syncHeroDetails([]);hud.leaveGame();lobby.show();
  };
  const applySnapshot=(msg:SnapshotMessage)=>{
    if(!telemetryStarted){net.performance.start(performance.now(),document.hidden);telemetryStarted=true;}
    renderer.onSnapshot(msg);input.syncSnapshot(msg.inputAck);
    const me=renderer.getLocalPlayer();
    prepareRoster(msg.players.filter(p=>!p.trainingDummy).map(p=>p.championId));
    hud.updateGameHud(msg,me);training.update(msg,me);
  };
  const enterBattle=(msg:JoinedMessage)=>{
    pendingJoin=undefined;activeLoadingId=undefined;renderer.localPlayerId=msg.playerId;renderer.localTeam=msg.team;
    input.inGame=true;renderer.camLocked=true;hud.setCamLocked(true);
    lobby.hide();hud.enterGame();training.enter();loading.hide();
    if(waitingSnapshot){const snapshot=waitingSnapshot;waitingSnapshot=undefined;applySnapshot(snapshot);}
  };
  const finishJoining=async()=>{
    const msg=pendingJoin,generation=entryGeneration;if(!msg)return;
    loading.show('正在加载对局','等待所有必要资源解码完成');
    const ids=rosterIds();loading.allowLeave(()=>net.send({type:'room_leave'}));
    const report=await loadBattleAssets(ids,p=>{if(generation===entryGeneration)loading.progress(p);});
    if(generation!==entryGeneration||pendingJoin!==msg)return;
    if(report.failed.length){loading.fail('资源下载失败：'+report.failed.join('、')+'。点击重试。',()=>void finishJoining());return;}
    loading.detail('正在准备地图…');await renderer.mapRenderer.waitUntilPrepared();
    if(generation===entryGeneration&&pendingJoin===msg){renderer.fx.pixels.prepareLoadedArt();renderer.fx.talonBlades.prepareLoadedArt();enterBattle(msg);}
  };
  const net=new NetworkClient({
    onStatus(status){
      if(status!=='connected'){
        // Lost connection is recoverable and does not send a voluntary leave.
        resetBattle();hud.setPing(0);
      }
      lobby.setStatus(status);
      if(status==='disconnected'&&initial){initial=false;loading.hide();}
    },
    onBattleInput(data,seq){if(input.inGame)renderer.localPrediction.input(data,seq,renderer.getLocalPlayer());},
    onSessionReplaced:()=>lobby.sessionReplaced(),
    onPing(ms){hud.setPing(ms);lobby.setPing(ms);},
    onMessage(msg){
      try{switch(msg.type){
        case 'lobby_welcome':
          lobby.welcome(msg);hud.setCatalog(msg.champions);mapConfig=msg.mapConfig;initial=false;loading.hide();if(msg.room?.status==='loading')roomLoading(msg.room);return;
        case 'guest_updated':
          lobby.setUsername(msg.username);return;
        case 'online_players':
          lobby.setOnlinePlayers(msg.players);return;
        case 'room_list':
          lobby.setRoomList(msg.rooms);return;
        case 'room_state':{
          const previous=lobby.room;
          lobby.setRoom(msg.room);
          if(input.inGame&&previous&&lobby.room?.id===previous.id&&previous.hostId!==lobby.guestId&&lobby.room.hostId===lobby.guestId)hud.showNotice('你已成为房主');
          // A rematch returns to a waiting room (not directly to combat).
          // Only a subsequent server welcome/joined may enable gameplay again.
          const member=msg.room?.members.find(m=>m.guestId===lobby.guestId);
          if(!msg.room||msg.room.status==='waiting'||!member?.playerId&&input.inGame){
            if(input.inGame||renderer.localPlayerId!==null||leavePending||activeLoadingId||pendingJoin)resetBattle();
            else lobby.show();
          }
          if(msg.room?.status==='loading')roomLoading(msg.room);
          return;
        }
        case 'lobby_error':
          leavePending=false;
          if(input.inGame)hud.showNotice(msg.message);else lobby.showError(msg.message,msg.code==='protocol_mismatch');
          return;
        case 'welcome':
          training.authorize(msg.devToolsEnabled===true,lobby.room?.training===true);
          renderer.localPlayerId=msg.playerId;renderer.map=msg.mapConfig;renderer.prepareMap(msg.mapConfig);
          hud.setCatalog(msg.champions);return;
        case 'lobby_update':
          // Legacy battle-local roster is not the guest/room list.
          return;
        case 'joined':
          // During an automatic resume the server may already be playing;
          // don't expose the battle or enable inputs until our textures exist.
          if(battleAssetsReady(rosterIds()))enterBattle(msg);
          else{pendingJoin=msg;void finishJoining();}
          return;
        case 'kill_feed':
          if(input.inGame)hud.addKillFeed(msg);
          return;
        case 'battle_effects':
          if(input.inGame){renderer.consumeEffects(msg.effects);renderer.consumeProjectileEnds(msg.projectileEnds??[]);}return;
        case 'snapshot':{
          if(!input.inGame){if(pendingJoin)waitingSnapshot=msg;return;}
          applySnapshot(msg);return;
        }
      }}finally{artLab?.receive(msg);}
    },
  },!!labHero);
  if(labHero){
    artLab=new ArtLabSession(labHero,msg=>net.send(msg),text=>{
      // Only this dedicated local development page receives status updates.
      if(window.parent!==window)window.parent.postMessage({type:'art-lab-status',text},location.origin);
    });
    window.addEventListener('pagehide',()=>net.disconnect(),{once:true});
  }

  training=new DevPanel(hudRoot,data=>net.send(data));
  input=new InputController(scene,net,renderer,{
    onTrainingPlacement:(x,y)=>training.place(x,y),
    onCancelTrainingPlacement:()=>training.cancelPlacement(),
    onToggleScoreboard:visible=>hud.setScoreboardVisible(visible),
    onCameraLockChange:locked=>hud.setCamLocked(locked),
  });
  hud=new HudManager(hudRoot,{
    onSkillClick:skill=>input.clickSkill(skill),
    onLevelUp:skill=>{if(renderer.snapshot?.matchState==='playing')net.send({type:'level_up',skill});},
    onHoverSkillRange:skill=>{renderer.hoveredSkill=skill;},
    onToggleMute:()=>{audio.muted=!audio.muted;hud.setMuted(audio.muted);},
    onToggleCamLock:()=>{renderer.camLocked=!renderer.camLocked;hud.setCamLocked(renderer.camLocked);},
    onRematch:()=>net.send({type:'rematch'}),
    onLeaveRoom:async()=>{
      if(!input.inGame||!net.connected||leavePending||leaveDialog.open)return;
      const roomId=lobby.room?.id;
      const host=lobby.room?.hostId===lobby.guestId;
      const ended=renderer.snapshot?.matchState==='ended'||lobby.room?.status==='ended';
      if(!await leaveDialog.confirm(lobby.room?.training?'退出训练将结束本次练习，确定返回大厅？':ended?'本局已结束，确定返回大厅？':host?'房主退出后，仍有参战玩家则转移房主，无人参战则解散房间。确定退出？':'返回大厅后，本局英雄和成长将保留，英雄仍可能受到攻击。确定退出？'))return;
      if(!input.inGame||!net.connected||leavePending||lobby.room?.id!==roomId)return;
      leavePending=true;net.send({type:'room_leave'});
    },
  });
  lobby=new LobbyManager(hudRoot,defaultWsUrl,msg=>net.send(msg),url=>net.connect(url));
  const focus=()=>net.performance.observeFocus();
  const visibility=()=>{hud.resetFps();net.performance.observeVisibility(document.hidden);renderer.setSuspended(document.hidden);};
  window.addEventListener('focus',focus);window.addEventListener('blur',focus);
  document.addEventListener('visibilitychange',visibility);
  scene.events.once('shutdown',()=>{
    window.removeEventListener('focus',focus);window.removeEventListener('blur',focus);
    document.removeEventListener('visibilitychange',visibility);
    clearTimeout(detailTimer);leaveDialog.cancel();hud.destroy();lobby.destroy();training.destroy();renderer.fx.reset();renderer.mapRenderer.dispose();net.disconnect();
  });
  renderer.setSuspended(document.hidden);
  net.connect(defaultWsUrl);
  return {renderer,input,net,hud};
}

async function boot(){
  loading.show('正在加载游戏','正在准备大厅英雄预览');
  if(!await loadLobbyRoster()){
    loading.fail('大厅资源加载失败，请检查网络后重试。',()=>void boot());return;
  }
  loading.detail('正在连接服务器…');
  const rendererMode=new URLSearchParams(location.search).get('renderer');
  // Phaser requires an explicit renderer when an existing canvas is supplied.
  const probe=rendererMode!=='canvas'&&rendererMode!=='webgl'?document.createElement('canvas').getContext('webgl',{failIfMajorPerformanceCaveat:true}):null;
  const rendererType=rendererMode==='webgl'||probe?Phaser.WEBGL:Phaser.CANVAS;
  probe?.getExtension('WEBGL_lose_context')?.loseContext();
  const initialSize=readCanvasSize();rasterDensity=initialSize.density;
  const resizeQueue=new BattleResizeQueue(initialSize);
  const game=new Phaser.Game({
  type:rendererType,
  canvas:document.getElementById('game-canvas') as HTMLCanvasElement,
  width:initialSize.width,height:initialSize.height,
  backgroundColor:'#071222',
  pixelArt:true,
  fps:{smoothStep:false},
  ...battlePresentationOptions,
  scale:{mode:Phaser.Scale.NONE,zoom:1/rasterDensity},
  scene:[BattleScene],
});
  const resize=()=>resizeQueue.request();
  const beforeFrame=()=>resizeQueue.flush(readCanvasSize,(size,backingChanged,densityChanged)=>{
    rasterDensity=size.density;
    if(densityChanged)game.scale.setZoom(1/rasterDensity);
    if(backingChanged)game.scale.resize(size.width,size.height);
    (game.scene.getScene('battle') as BattleScene).setRasterDensity(rasterDensity);
  });
  const diagnostics={mode:rendererType===Phaser.WEBGL?'webgl':'canvas',
    options:battlePresentationOptions,resize:resizeQueue.stats,contextLost:0,contextRestored:0,lastContextEventAt:0};
  const contextLost=()=>{diagnostics.contextLost++;diagnostics.lastContextEventAt=Date.now();console.warn('Battle WebGL context lost',diagnostics);};
  const contextRestored=()=>{diagnostics.contextRestored++;diagnostics.lastContextEventAt=Date.now();console.info('Battle WebGL context restored',diagnostics);};
  game.events.once(Phaser.Core.Events.READY,()=>{
    const context=game.renderer.type===Phaser.WEBGL?(game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).gl:(game.renderer as Phaser.Renderer.Canvas.CanvasRenderer).gameContext;
    Object.assign(window,{__presentationDiagnostics:diagnostics});
    if(context)Object.assign(diagnostics,{effective:context.getContextAttributes()});
    game.canvas.addEventListener('webglcontextlost',contextLost);game.canvas.addEventListener('webglcontextrestored',contextRestored);
    window.addEventListener('resize',resize);document.addEventListener('fullscreenchange',resize);game.events.on(Phaser.Core.Events.PRE_STEP,beforeFrame);
    resize(); // Account for any size changes during the asynchronous boot.
  });
  game.events.once(Phaser.Core.Events.DESTROY,()=>{
    window.removeEventListener('resize',resize);document.removeEventListener('fullscreenchange',resize);game.events.off(Phaser.Core.Events.PRE_STEP,beforeFrame);
    game.canvas.removeEventListener('webglcontextlost',contextLost);game.canvas.removeEventListener('webglcontextrestored',contextRestored);unblockMenus();disposeFullscreen();
  });
}
void boot();
