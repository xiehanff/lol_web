import {usesBodyAim,PROJECTILE_HEIGHT} from '../../server/src/projectilePlane';
import Phaser from 'phaser';
import type { NetworkClient } from './network';
import type { ActionKey,SkillKey,SummonerSlot } from './protocol';
import { canCastSummoner,isSummonerSlot,needsSummonerAim } from './summonerUi';
import { summonerAimPoint,summonerCastPayload } from './summonerInput';
import {projectSkillBodyAim} from './aim';
import type { GameRenderer } from './renderer';
import { ChargeHoldInput } from './chargeHoldInput';
import {physicalLetter,skillForKey,summonerSlotForKey,upgradeSkillForKey,upgradeShortcut} from './skillShortcuts';
import {blockGamePageZoom} from './browserGestures';
import {heroSkillClickMode} from './heroSkillClick';

export interface InputCallbacks {
  onTrainingPlacement?:(x:number,y:number)=>boolean;
  onCancelTrainingPlacement?:()=>void;
  onToggleScoreboard: (visible: boolean) => void;
  onCameraLockChange: (locked: boolean) => void;
}

export class InputController {
  private scene:Phaser.Scene;
  private net: NetworkClient;
  private renderer: GameRenderer;
  private cb: InputCallbacks;
  public inGame = false;
  public keysDown = new Set<string>();
  private draggingMinimap = false;
  private viQ=new ChargeHoldInput();
  private pantheonQ = new ChargeHoldInput();
  private upgradeKeys=new Set<SkillKey>();
  private lastSyncedAim?:{x:number;y:number};

  constructor(
    scene: Phaser.Scene,
    net: NetworkClient,
    renderer: GameRenderer,
    cb: InputCallbacks
  ) {
    this.scene = scene;
    this.net = net;
    this.renderer = renderer;
    this.cb = cb;
    this.bind();
  }

  resetSession():void{
    this.inGame=false;
    this.keysDown.clear();
    this.draggingMinimap=false;
    this.viQ.reset();
    this.pantheonQ.reset();this.upgradeKeys.clear();this.lastSyncedAim=undefined;
  }

  syncSnapshot(ack?:number):void {
    const me=this.renderer.getLocalPlayer();
    this.pantheonQ.observe(!!me?.skills.Q.active,!!me?.alive&&me.championId==='pantheon',ack);
    this.viQ.observe(!!me?.viQCharge?.active,!!me?.alive&&me.championId==='vi',ack);
    if(!me?.alive||this.renderer.snapshot?.matchState==='ended'){
      this.renderer.aimedSkill=null;this.renderer.attackMoveMode=false;
      this.viQ.reset();this.pantheonQ.reset();
    }
    if(this.canFight()&&this.renderer.mouseInCanvas&&me?.alive&&
      (me.championId==='pantheon'&&(this.pantheonQ.holding||me.skills.Q.active)||me.championId==='vi'&&(this.viQ.holding||me.viQCharge?.active))){
      const w=this.renderer.screenToWorld(this.renderer.mouseScreenX,this.renderer.mouseScreenY);
      if(!this.lastSyncedAim||Math.hypot(w.x-this.lastSyncedAim.x,w.y-this.lastSyncedAim.y)>1){
        this.lastSyncedAim=w;this.net.send({type:'cast_aim',targetX:w.x,targetY:w.y+(me.championId==='pantheon'?PROJECTILE_HEIGHT:0)});
      }
    }else this.lastSyncedAim=undefined;
  }

  private startViQKeyboard():void{
    const me=this.renderer.getLocalPlayer();
    if(!this.canFight()||!me?.alive||me.championId!=='vi')return;
    if(this.viQ.holding){this.viQ.takeKeyboard();return;}
    this.viQ.start();
    // A charge started by the mouse can also be released by the keyboard.
    if(me.viQCharge?.active){this.viQ.observe(true,true);return;}
    if(me.skills.Q.rank<=0||me.skills.Q.cd>0||me.mp<me.skills.Q.manaCost){this.viQ.reset();return;}
    this.renderer.aimedSkill=null;this.renderer.attackMoveMode=false;
    const w=this.renderer.screenToWorld(this.renderer.mouseScreenX,this.renderer.mouseScreenY);
    this.viQ.sent(this.net.send({type:'cast_start',skill:'Q',targetX:w.x,targetY:w.y}));
  }

  private releaseViQ(source?:'keyboard'|'pointer'):void{
    if(!this.viQ.release(source)||!this.canFight())return;
    const w=this.renderer.screenToWorld(this.renderer.mouseScreenX,this.renderer.mouseScreenY);
    this.net.send({type:'cast_release',skill:'Q',targetX:w.x,targetY:w.y});
  }

  private startPantheonQ():void {
    const me=this.renderer.getLocalPlayer();
    if(!this.canFight()||!me?.alive||me.championId!=='pantheon'||me.skills.Q.active||me.skills.Q.rank<=0||me.skills.Q.cd>0||me.mp<me.skills.Q.manaCost||!this.pantheonQ.start())return;
    this.renderer.attackMoveMode=false;
    const w=this.renderer.screenToWorld(this.renderer.mouseScreenX,this.renderer.mouseScreenY);
    this.pantheonQ.sent(this.net.send({type:'cast_start',skill:'Q',targetX:w.x,targetY:w.y+PROJECTILE_HEIGHT}));
  }

  private releasePantheonQ():void {
    if(!this.pantheonQ.release()||!this.canFight())return;
    const w=this.renderer.screenToWorld(this.renderer.mouseScreenX,this.renderer.mouseScreenY);
    this.net.send({type:'cast_release',skill:'Q',targetX:w.x,targetY:w.y+PROJECTILE_HEIGHT});
  }

  private canFight():boolean{
    return this.inGame&&this.net.connected&&this.renderer.snapshot?.matchState==='playing'&&!!this.renderer.getLocalPlayer()?.alive;
  }

  private isTyping(): boolean {
    // Modal confirmation is non-blocking for networking, but owns keyboard focus.
    if(document.querySelector('dialog[open]'))return true;
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName.toLowerCase();
    return (tag==='input'&&!['checkbox','radio','button','range'].includes((el as HTMLInputElement).type))||tag==='textarea'||(el as HTMLElement).isContentEditable;
  }

  private issuePointerOrder(point:{x:number;y:number},attackMove=false):void{
    if(!this.canFight())return;
    this.renderer.attackMoveMode=false;
    const enemy=this.renderer.findEnemyAt(point.x,point.y);
    if(enemy)this.net.send({type:'attack',targetId:enemy.id});
    else this.net.send({type:attackMove?'attack_move':'move',x:point.x,y:point.y});
    this.renderer.addRipple(point.x,point.y,enemy||attackMove?'attack':'move');
  }

  private bind(): void {
    const input=this.scene.input;
    input.mouse?.disableContextMenu();
    const unblockZoom=blockGamePageZoom(window);
    this.scene.events.once('shutdown',()=>{unblockZoom();});
    input.on('gameover',()=>{this.renderer.mouseInCanvas=true;});
    input.on('gameout',()=>{this.renderer.mouseInCanvas=false;this.draggingMinimap=false;});
    input.on('pointermove',(e:Phaser.Input.Pointer)=>{
      const x=e.x/this.renderer.rasterDensity,y=e.y/this.renderer.rasterDensity;
      this.renderer.mouseInCanvas = true;
      this.renderer.mouseScreenX = x;
      this.renderer.mouseScreenY = y;
      if (!this.inGame) return;

      if (this.draggingMinimap) {
        this.renderer.panCameraByMinimap(x, y,true);
        return;
      }

      const me = this.renderer.getLocalPlayer();
      if (this.canFight()&&me&&(me.championId==='vi'&&(this.viQ.holding||me.viQCharge?.active)||me.championId==='pantheon'&&this.pantheonQ.holding)) {
        const w = this.renderer.screenToWorld(x, y);
        this.net.send({ type: 'cast_aim', targetX: w.x, targetY: w.y+(me.championId==='pantheon'?PROJECTILE_HEIGHT:0) });
      }
    });

    input.on('pointerdown',(e:Phaser.Input.Pointer)=>{
      const x=e.x/this.renderer.rasterDensity,y=e.y/this.renderer.rasterDensity;
      if (!this.inGame||!this.net.connected||(e.button!==0&&e.button!==2)) return;
      this.renderer.mouseInCanvas=true;
      this.renderer.mouseScreenX=x;this.renderer.mouseScreenY=y;
      const w = this.renderer.screenToWorld(x, y);

      if (e.button === 0) {
        // Minimap click pan
        if (this.renderer.panCameraByMinimap(x, y)) {
          this.draggingMinimap = true;
          this.cb.onCameraLockChange(false);
          return;
        }
        if(this.renderer.snapshot?.matchState==='playing'&&this.cb.onTrainingPlacement?.(w.x,w.y)){this.renderer.aimedSkill=null;this.renderer.attackMoveMode=false;return;}
        if(!this.canFight())return;
        // Explicit aimed cast: Shift+skill, then left click to confirm.
        if (this.renderer.aimedSkill) {
          const skill=this.renderer.aimedSkill;this.renderer.aimedSkill=null;
          this.triggerSkill(skill);return;
        }
        // Mouse-started Vi Q can be released by clicking. A held keyboard Q
        // stays charging until keyup, allowing trackpad movement while holding.
        if (this.viQ.source==='pointer') {
          this.releaseViQ('pointer');
          return;
        }
        // Primary (single-finger tap) falls back to the same move/attack
        // command as secondary click, unless an explicit action consumed it.
        this.issuePointerOrder(w,this.renderer.attackMoveMode);return;
      }

      // Secondary (two-finger click) retains the original right-click behavior.
      this.cb.onCancelTrainingPlacement?.();
      if(this.renderer.aimedSkill){this.renderer.aimedSkill=null;return;}
      const r=this.renderer.minimapRect;
      if(r.w>0&&r.h>0&&x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)return;
      this.issuePointerOrder(w);
    });

    input.on('pointerup',()=>{this.draggingMinimap=false;});
    input.on('pointerupoutside',()=>{this.draggingMinimap=false;});

    // Capture before Phaser and browser default handling. Some OS/browser
    // system-reserved shortcuts may never be dispatched to a webpage.
    const shortcutDown=(e:KeyboardEvent)=>{
      if(!this.inGame||!this.net.connected||this.isTyping()||e.isComposing)return;
      const skill=upgradeShortcut(e);
      if(skill){
        e.preventDefault();e.stopImmediatePropagation();
        if(this.renderer.snapshot?.matchState!=='playing')return;
        if(!e.repeat){this.upgradeKeys.add(skill);this.net.send({type:'level_up',skill});}
        return;
      }
      // Native keydown/keyup avoids losing release when Phaser focus changes.
      if(skillForKey(e)==='Q'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&this.renderer.getLocalPlayer()?.championId==='vi'){
        e.preventDefault();e.stopImmediatePropagation();
        if(!e.repeat)this.startViQKeyboard();
      }
    };
    const shortcutUp=(e:KeyboardEvent)=>{
      if(skillForKey(e)==='Q'&&this.viQ.source==='keyboard'){
        this.releaseViQ('keyboard');
        e.preventDefault();e.stopImmediatePropagation();return;
      }
      const skill=upgradeSkillForKey(e);
      if(!skill||!this.upgradeKeys.delete(skill))return;
      e.preventDefault();e.stopImmediatePropagation();
    };
    window.addEventListener('keydown',shortcutDown,true);
    window.addEventListener('keyup',shortcutUp,true);
    const onBlur=()=>{
      this.releasePantheonQ();this.releaseViQ();this.keysDown.clear();this.upgradeKeys.clear();
      this.draggingMinimap=false;this.renderer.attackMoveMode=false;this.renderer.aimedSkill=null;
      this.cb.onToggleScoreboard(false);
    };
    const onVisibility=()=>{if(document.hidden)onBlur();};
    this.scene.game.events.on(Phaser.Core.Events.BLUR,onBlur);
    window.addEventListener('blur',onBlur);
    document.addEventListener('visibilitychange',onVisibility);
    this.scene.events.once('shutdown',()=>{
      window.removeEventListener('keydown',shortcutDown,true);
      window.removeEventListener('keyup',shortcutUp,true);
      window.removeEventListener('blur',onBlur);
      this.scene.game.events.off(Phaser.Core.Events.BLUR,onBlur);
      document.removeEventListener('visibilitychange',onVisibility);
    });

    // Phaser can reprocess its native queue before postStep clears it when
    // keydown and keyup arrive in the same frame. Consume each DOM event once.
    const keyboardEvents=new WeakSet<KeyboardEvent>();
    input.keyboard!.on('keydown',(e:KeyboardEvent)=>{
      if(keyboardEvents.has(e))return;keyboardEvents.add(e);
      if (!this.inGame || !this.net.connected || this.isTyping() || e.isComposing) return;
      const key = e.key.toLowerCase();
      const letter = physicalLetter(e);
      const isSpace = e.code === 'Space' || key === ' ';
      if(e.ctrlKey||e.metaKey||e.altKey)return;

      if (key === 'tab') {
        e.preventDefault();
        this.cb.onToggleScoreboard(true);
        return;
      }

      if (e.repeat && !isSpace) return;
      this.keysDown.add(isSpace ? ' ' : letter);

      if (isSpace) {
        e.preventDefault();
        if(!e.repeat)this.renderer.centerCameraOnPlayer();
        return;
      }

      if (letter === 'y') {
        this.renderer.camLocked = !this.renderer.camLocked;
        this.cb.onCameraLockChange(this.renderer.camLocked);
        return;
      }

      if (key === 'escape') {
        this.cb.onCancelTrainingPlacement?.();
        this.renderer.aimedSkill=null;
        this.renderer.attackMoveMode = false;
        return;
      }
      if(!this.canFight())return;

      if (letter === 's') {
        this.net.send({ type: 'stop' });
        return;
      }

      if (letter === 'a') {
        this.renderer.attackMoveMode = !this.renderer.attackMoveMode;
        return;
      }

      const slot=summonerSlotForKey(e);
      if(slot){
        if(e.ctrlKey||e.metaKey||e.altKey)return;
        e.preventDefault();
        if(e.shiftKey)this.armSummoner(slot);
        else{this.renderer.aimedSkill=null;this.triggerSummoner(slot);}
        return;
      }
      const skill = skillForKey(e);
      if (skill) {
        // Unsupported modifier combinations must never accidentally cast a skill.
        if(e.ctrlKey||e.metaKey||e.altKey)return;
        if(e.shiftKey){
          const me=this.renderer.getLocalPlayer();
          if(me?.alive&&me.skills[skill].geometry&&me.skills[skill].rank>0) {
            this.renderer.aimedSkill=this.renderer.aimedSkill===skill?null:skill;
            this.renderer.attackMoveMode=false;
          }
          return;
        }
        this.renderer.aimedSkill=null;
        if(skill==='Q'&&this.renderer.getLocalPlayer()?.championId==='pantheon')this.startPantheonQ();
        else if(skill==='Q'&&this.renderer.getLocalPlayer()?.championId==='vi')return; // native handler owns keyboard Q
        else this.triggerSkill(skill);
      }
    });

    input.keyboard!.on('keyup',(e:KeyboardEvent)=>{
      if(keyboardEvents.has(e))return;keyboardEvents.add(e);
      const key = e.key.toLowerCase();
      const isSpace = e.code === 'Space' || key === ' ';
      this.keysDown.delete(isSpace ? ' ' : physicalLetter(e));

      if (key === 'tab' && this.inGame) {
        e.preventDefault();
        this.cb.onToggleScoreboard(false);
        return;
      }

      if(skillForKey(e)==='Q'){if(this.pantheonQ.holding)this.releasePantheonQ();this.releaseViQ('keyboard');}
    });
  }

  clickSkill(skill:ActionKey):void {
    if(!this.canFight())return;
    if(isSummonerSlot(skill)){this.armSummoner(skill);return;}
    const me=this.renderer.getLocalPlayer()!;
    const mode=heroSkillClickMode(me,skill);
    if(mode==='aim'){
      this.renderer.aimedSkill=this.renderer.aimedSkill===skill?null:skill;
      this.renderer.attackMoveMode=false;
    }else if(mode==='instant'){
      this.renderer.aimedSkill=null;this.triggerSkill(skill);
    }
  }

  private armSummoner(slot:SummonerSlot):void {
    const me=this.renderer.getLocalPlayer(),spell=me?.summonerSpells?.[slot];
    if(!this.canFight()||!me?.alive||!spell||!canCastSummoner(spell))return;
    if(needsSummonerAim(spell)){
      this.renderer.aimedSkill=this.renderer.aimedSkill===slot?null:slot;
      this.renderer.attackMoveMode=false;
    }else{
      this.renderer.aimedSkill=null;
      this.triggerSummoner(slot);
    }
  }

  private triggerSummoner(slot:SummonerSlot):void {
    if(!this.canFight())return;
    const me=this.renderer.getLocalPlayer();if(!me?.alive)return;
    const point=this.renderer.screenToWorld(this.renderer.mouseScreenX,this.renderer.mouseScreenY);
    const spell=me.summonerSpells?.[slot],enemy=this.renderer.findEnemyAt(point.x,point.y);
    const origin={...me,...(this.renderer.interp.get(me.id)??{})};
    const aim=summonerAimPoint(spell,point,{me:origin,hover:enemy,snapshot:this.renderer.snapshot??undefined,interp:this.renderer.interp});
    const cast=summonerCastPayload(slot,spell,aim,enemy);
    if(cast)this.net.send(cast);
  }

  triggerSkill(skill: ActionKey): void {
    if(isSummonerSlot(skill)){this.triggerSummoner(skill);return;}
    if(!this.canFight())return;
    const me = this.renderer.getLocalPlayer();
    if (!me || !me.alive) return;
    const w = this.renderer.screenToWorld(this.renderer.mouseScreenX, this.renderer.mouseScreenY);

    if (skill === 'Q' && me.championId === 'vi') {
      if(this.viQ.source==='keyboard')return; // held key owns the release
      if(this.viQ.source==='pointer')this.releaseViQ('pointer');
      else if(me.viQCharge?.active)this.net.send({type:'cast_release',skill:'Q',targetX:w.x,targetY:w.y});
      else if(me.skills.Q.rank>0&&me.skills.Q.cd<=0&&me.mp>=me.skills.Q.manaCost&&this.viQ.start('pointer')){
        this.viQ.sent(this.net.send({type:'cast_start',skill:'Q',targetX:w.x,targetY:w.y}));
      }
      return;
    }

    if(skill==='Q'&&me.championId==='pantheon'&&(this.pantheonQ.holding||me.skills.Q.active))return;
    const enemy = this.renderer.findEnemyAt(w.x, w.y);
    const shield=(me.championId==='annie'||me.championId==='morgana'||me.championId==='janna')&&skill==='E',allyW=(me.championId==='leesin'||me.championId==='braum')&&skill==='W';
    const shieldTarget=shield?this.renderer.findAllyAt(w.x,w.y):allyW?this.renderer.findAllyUnitAt(w.x,w.y):undefined;
    const leeQ=me.championId==='leesin'&&skill==='Q',mark=leeQ?me.skills.Q.markedCast:undefined;
    const akaliR=me.championId==='akali'&&skill==='R',akaliR2=akaliR&&!!me.skills.R.active;
    const akaliE1=me.championId==='akali'&&skill==='E'&&me.skills.E.geometry?.kind==='line';
    const origin={...me,...(this.renderer.interp.get(me.id)??{})};
    const aim=usesBodyAim(me.championId,skill)&&!mark?
      projectSkillBodyAim(origin,skill,w,me.skills[skill].geometry,enemy,this.renderer.snapshot??undefined,this.renderer.interp):w;
    this.net.send({
      type: 'cast',
      skill,
      ...(me.championId==='janna'&&skill==='Q'?{castPhase:me.skills.Q.active?'janna_q_release':'janna_q_charge'}:me.championId==='syndra'&&skill==='W'?{castPhase:me.skills.W.heldKind?'throw':'pickup'}:leeQ?{castPhase:mark?'lee_q2':'lee_q1'}:akaliR?{castPhase:akaliR2?'akali_r2':'akali_r1'}:{}),
      targetX: aim.x,
      targetY: aim.y,
      targetId: akaliR2||akaliE1?undefined:mark?.targetId??(shield||allyW?shieldTarget?.id:enemy?.id),
    });
  }
}
