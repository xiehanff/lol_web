/// <reference types="vite/client" />
import Phaser from 'phaser';
import {loadViV2Art} from './viV2Sprite';
import {loadHeroV2Art,syncHeroDetails} from './heroV2Sprites';
import {loadWorldUnitArt} from './worldUnitArt';
import {loadTalonBladeArt} from './talonEffects';
import {loadPixelEffectArt} from './fx/pixelEffectLayer';
import {clearBattleSpriteWarmup} from './sprites';
import {ArtLabSession} from './artLab/session';
import type {ChampionId} from './protocol';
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
  let leavePending=false,detailRoster='';
  const leaveDialog=new LeaveRoomDialog();
  let detailTimer:ReturnType<typeof setTimeout>|undefined;
  const prepareRoster=(visible:ChampionId[]=[])=>{
    const members=lobby.room?.members??[],self=members.find(m=>m.guestId===lobby.guestId);
    const ids=[...new Set([...(self?[self.championId]:[]),...members.map(m=>m.championId),...visible])];
    const signature=ids.join(',');if(signature===detailRoster)return;detailRoster=signature;clearTimeout(detailTimer);
    detailTimer=setTimeout(()=>{void syncHeroDetails(ids);},120);
  };

  const resetBattle=()=>{
    leaveDialog.cancel();leavePending=false;detailRoster='';clearTimeout(detailTimer);clearBattleSpriteWarmup();training.reset();input.resetSession();renderer.resetSession();void syncHeroDetails([]);hud.leaveGame();lobby.show();
  };
  const net=new NetworkClient({
    onStatus(status){
      if(status!=='connected'){
        // Lost connection is recoverable and does not send a voluntary leave.
        resetBattle();hud.setPing(0);
      }
      lobby.setStatus(status);
    },
    onBattleInput(data,seq){if(input.inGame)renderer.localPrediction.input(data,seq,renderer.getLocalPlayer());},
    onSessionReplaced:()=>lobby.sessionReplaced(),
    onPing(ms){hud.setPing(ms);lobby.setPing(ms);},
    onMessage(msg){
      try{switch(msg.type){
        case 'lobby_welcome':
          lobby.welcome(msg);hud.setCatalog(msg.champions);renderer.prepareMap(msg.mapConfig);prepareRoster();return;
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
            if(input.inGame||renderer.localPlayerId!==null||leavePending)resetBattle();
            else lobby.show();
          }
          prepareRoster();return;
        }
        case 'lobby_error':
          leavePending=false;
          if(input.inGame)hud.showNotice(msg.message);else lobby.showError(msg.message);
          return;
        case 'welcome':
          training.authorize(msg.devToolsEnabled===true,lobby.room?.training===true);
          renderer.localPlayerId=msg.playerId;renderer.map=msg.mapConfig;renderer.prepareMap(msg.mapConfig);
          hud.setCatalog(msg.champions);return;
        case 'lobby_update':
          // Legacy battle-local roster is not the guest/room list.
          return;
        case 'joined':
          renderer.localPlayerId=msg.playerId;renderer.localTeam=msg.team;
          input.inGame=true;renderer.camLocked=true;hud.setCamLocked(true);
          lobby.hide();hud.enterGame();training.enter();return;
        case 'kill_feed':
          if(input.inGame)hud.addKillFeed(msg);
          return;
        case 'battle_effects':
          if(input.inGame){renderer.consumeEffects(msg.effects);renderer.consumeProjectileEnds(msg.projectileEnds??[]);}return;
        case 'snapshot':{
          // A late room-list packet can never unlock battle inputs/rendering.
          if(!input.inGame)return;
          renderer.onSnapshot(msg);input.syncSnapshot(msg.inputAck);
          const me=renderer.getLocalPlayer();
          prepareRoster(msg.players.filter(p=>!p.trainingDummy).map(p=>p.championId));
          hud.updateGameHud(msg,me);training.update(msg,me);return;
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

void Promise.all([loadViV2Art(),loadHeroV2Art(),loadWorldUnitArt(),loadPixelEffectArt(),loadTalonBladeArt()]).then(([viOk,rosterOk,worldOk,pixelOk,bladeOk])=>{
  if(!bladeOk)console.warn('Talon blade atlas unavailable; retrying on battle initialization.');
  if(!pixelOk)console.warn('Pixel VFX atlas unavailable; retaining original effects.');
  if(!worldOk)console.warn('World unit V2 artwork unavailable; using missing-asset markers.');
  if(!viOk||!rosterOk)console.warn('Some V2 sprites are unavailable; using temporary missing texture markers.');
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
});
