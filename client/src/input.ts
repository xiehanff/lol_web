import Phaser from 'phaser';
import type { NetworkClient } from './network';
import type { ActionKey,SkillKey,SummonerSlot } from './protocol';
import { canCastSummoner,isSummonerSlot,needsSummonerAim } from './summonerUi';
import { summonerCastPayload } from './summonerInput';
import type { GameRenderer } from './renderer';
import { PantheonQInput } from './pantheonQInput';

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
  private viQHoldActive = false;
  private viQPressedAt = 0;
  private pantheonQ = new PantheonQInput();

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
    this.viQHoldActive=false;
    this.viQPressedAt=0;
    this.pantheonQ.reset();
  }

  syncSnapshot():void {
    const me=this.renderer.getLocalPlayer();
    this.pantheonQ.observe(!!me?.skills.Q.active,!!me?.alive&&me.championId==='pantheon');
  }

  private startPantheonQ():void {
    const me=this.renderer.getLocalPlayer();
    if(!this.inGame||!this.net.connected||!me?.alive||me.championId!=='pantheon'||me.skills.Q.active||me.skills.Q.rank<=0||me.skills.Q.cd>0||me.mp<me.skills.Q.manaCost||!this.pantheonQ.start())return;
    this.renderer.attackMoveMode=false;
    const w=this.renderer.screenToWorld(this.renderer.mouseScreenX,this.renderer.mouseScreenY);
    this.net.send({type:'cast_start',skill:'Q',targetX:w.x,targetY:w.y});
  }

  private releasePantheonQ():void {
    if(!this.pantheonQ.release()||!this.inGame||!this.net.connected)return;
    const w=this.renderer.screenToWorld(this.renderer.mouseScreenX,this.renderer.mouseScreenY);
    this.net.send({type:'cast_release',skill:'Q',targetX:w.x,targetY:w.y});
  }

  private isTyping(): boolean {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName.toLowerCase();
    return (tag==='input'&&!['checkbox','radio','button','range'].includes((el as HTMLInputElement).type))||tag==='textarea'||(el as HTMLElement).isContentEditable;
  }

  private bind(): void {
    const input=this.scene.input;
    input.mouse?.disableContextMenu();
    input.on('gameover',()=>{this.renderer.mouseInCanvas=true;});
    input.on('gameout',()=>{this.renderer.mouseInCanvas=false;this.draggingMinimap=false;});
    input.on('pointermove',(e:Phaser.Input.Pointer)=>{
      this.renderer.mouseInCanvas = true;
      this.renderer.mouseScreenX = e.x;
      this.renderer.mouseScreenY = e.y;
      if (!this.inGame) return;

      if (this.draggingMinimap) {
        this.renderer.panCameraByMinimap(e.x, e.y);
        return;
      }

      const me = this.renderer.getLocalPlayer();
      if (me&&(me.viQCharge?.active||me.championId==='pantheon'&&this.pantheonQ.holding)) {
        const w = this.renderer.screenToWorld(e.x, e.y);
        this.net.send({ type: 'cast_aim', targetX: w.x, targetY: w.y });
      }
    });

    input.on('pointerdown',(e:Phaser.Input.Pointer)=>{
      if (!this.inGame) return;
      this.renderer.mouseInCanvas=true;
      this.renderer.mouseScreenX=e.x;this.renderer.mouseScreenY=e.y;
      const w = this.renderer.screenToWorld(e.x, e.y);

      if (e.button === 0) {
        // Minimap click pan
        if (this.renderer.panCameraByMinimap(e.x, e.y)) {
          this.draggingMinimap = true;
          this.cb.onCameraLockChange(false);
          return;
        }
        if(this.cb.onTrainingPlacement?.(w.x,w.y)){this.renderer.aimedSkill=null;this.renderer.attackMoveMode=false;return;}
        // Explicit aimed cast: Shift+skill, then left click to confirm.
        if (this.renderer.aimedSkill) {
          const skill=this.renderer.aimedSkill;this.renderer.aimedSkill=null;
          this.triggerSkill(skill);return;
        }
        // Release Vi Q if charging (tap-twice support)
        const me = this.renderer.getLocalPlayer();
        if (me && me.viQCharge && me.viQCharge.active) {
          this.viQHoldActive = false;
          this.net.send({ type: 'cast_release', skill: 'Q', targetX: w.x, targetY: w.y });
          return;
        }
        // Attack-move mode
        if (this.renderer.attackMoveMode) {
          this.renderer.attackMoveMode = false;
          const enemy = this.renderer.findEnemyAt(w.x, w.y);
          if (enemy) {
            this.net.send({ type: 'attack', targetId: enemy.id });
          } else {
            this.net.send({ type: 'attack_move', x: w.x, y: w.y });
          }
          this.renderer.addRipple(w.x, w.y, 'attack');
          return;
        }
      }

      if (e.button === 2) {
        this.cb.onCancelTrainingPlacement?.();
        if(this.renderer.aimedSkill){this.renderer.aimedSkill=null;return;}
        const r=this.renderer.minimapRect;
        if(e.x>=r.x&&e.x<=r.x+r.w&&e.y>=r.y&&e.y<=r.y+r.h)return;
        this.renderer.attackMoveMode = false;
        const enemy = this.renderer.findEnemyAt(w.x, w.y);
        if (enemy) {
          this.net.send({ type: 'attack', targetId: enemy.id });
          this.renderer.addRipple(w.x, w.y, 'attack');
        } else {
          this.net.send({ type: 'move', x: w.x, y: w.y });
          this.renderer.addRipple(w.x, w.y, 'move');
        }
      }
    });

    input.on('pointerup',()=>{this.draggingMinimap=false;});
    input.on('pointerupoutside',()=>{this.draggingMinimap=false;});

    input.keyboard!.on('keydown',(e:KeyboardEvent)=>{
      if (!this.inGame || this.isTyping()) return;
      const key = e.key.toLowerCase();

      if (key === 'tab') {
        e.preventDefault();
        this.cb.onToggleScoreboard(true);
        return;
      }

      if (e.repeat && key !== ' ') return;
      this.keysDown.add(key);

      if (key === ' ') {
        e.preventDefault();
        this.renderer.centerCameraOnPlayer();
        return;
      }

      if (key === 'y') {
        this.renderer.camLocked = !this.renderer.camLocked;
        this.cb.onCameraLockChange(this.renderer.camLocked);
        return;
      }

      if (key === 's') {
        this.net.send({ type: 'stop' });
        return;
      }

      if (key === 'a') {
        this.renderer.attackMoveMode = !this.renderer.attackMoveMode;
        return;
      }

      if (key === 'escape') {
        this.cb.onCancelTrainingPlacement?.();
        this.renderer.aimedSkill=null;
        this.renderer.attackMoveMode = false;
        return;
      }

      if(key==='d'||key==='f'){
        if(e.ctrlKey||e.metaKey||e.altKey)return;
        e.preventDefault();
        const slot=key.toUpperCase() as SummonerSlot;
        if(e.shiftKey)this.armSummoner(slot);
        else{this.renderer.aimedSkill=null;this.triggerSummoner(slot);}
        return;
      }
      const skillMap: Record<string, SkillKey> = { q: 'Q', w: 'W', e: 'E', r: 'R' };
      const skill = skillMap[key];
      if (skill) {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          this.net.send({ type: 'level_up', skill });
          return;
        }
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
        else this.triggerSkill(skill);
      }
    });

    input.keyboard!.on('keyup',(e:KeyboardEvent)=>{
      const key = e.key.toLowerCase();
      this.keysDown.delete(key);

      if (key === 'tab' && this.inGame) {
        e.preventDefault();
        this.cb.onToggleScoreboard(false);
        return;
      }

      if(key==='q'&&this.pantheonQ.holding)this.releasePantheonQ();
      if (key === 'q' && this.inGame && this.viQHoldActive) {
        if (performance.now() - this.viQPressedAt > 140) {
          const w = this.renderer.screenToWorld(this.renderer.mouseScreenX, this.renderer.mouseScreenY);
          this.net.send({ type: 'cast_release', skill: 'Q', targetX: w.x, targetY: w.y });
        }
        this.viQHoldActive = false;
      }
    });
    this.scene.game.events.on(Phaser.Core.Events.BLUR,()=>{this.releasePantheonQ();this.keysDown.clear();this.viQHoldActive=false;this.draggingMinimap=false;this.renderer.attackMoveMode=false;this.renderer.aimedSkill=null;this.cb.onToggleScoreboard(false);});
  }

  clickSkill(skill:ActionKey):void {
    if(isSummonerSlot(skill))this.armSummoner(skill);
    else this.triggerSkill(skill);
  }

  private armSummoner(slot:SummonerSlot):void {
    const me=this.renderer.getLocalPlayer(),spell=me?.summonerSpells?.[slot];
    if(!this.inGame||!this.net.connected||!me?.alive||!spell||!canCastSummoner(spell))return;
    if(needsSummonerAim(spell)){
      this.renderer.aimedSkill=this.renderer.aimedSkill===slot?null:slot;
      this.renderer.attackMoveMode=false;
    }else{
      this.renderer.aimedSkill=null;
      this.triggerSummoner(slot);
    }
  }

  private triggerSummoner(slot:SummonerSlot):void {
    if(!this.inGame||!this.net.connected)return;
    const me=this.renderer.getLocalPlayer();if(!me?.alive)return;
    const point=this.renderer.screenToWorld(this.renderer.mouseScreenX,this.renderer.mouseScreenY);
    const cast=summonerCastPayload(slot,me.summonerSpells?.[slot],point,this.renderer.findEnemyAt(point.x,point.y));
    if(cast)this.net.send(cast);
  }

  triggerSkill(skill: ActionKey): void {
    if(isSummonerSlot(skill)){this.triggerSummoner(skill);return;}
    if(!this.inGame||!this.net.connected)return;
    const me = this.renderer.getLocalPlayer();
    if (!me || !me.alive) return;
    const w = this.renderer.screenToWorld(this.renderer.mouseScreenX, this.renderer.mouseScreenY);

    if (skill === 'Q' && me.championId === 'vi') {
      if (me.viQCharge && me.viQCharge.active) {
        this.viQHoldActive = false;
        this.net.send({ type: 'cast_release', skill: 'Q', targetX: w.x, targetY: w.y });
      } else {
        this.viQHoldActive = true;
        this.viQPressedAt=performance.now();
        this.net.send({ type: 'cast_start', skill: 'Q', targetX: w.x, targetY: w.y });
      }
      return;
    }

    if(skill==='Q'&&me.championId==='pantheon'&&(this.pantheonQ.holding||me.skills.Q.active))return;
    const enemy = this.renderer.findEnemyAt(w.x, w.y);
    const shield=(me.championId==='annie'||me.championId==='morgana')&&skill==='E',leeW=me.championId==='leesin'&&skill==='W';
    const shieldTarget=shield?this.renderer.findAllyAt(w.x,w.y):leeW?this.renderer.findAllyUnitAt(w.x,w.y):undefined;
    const leeQ=me.championId==='leesin'&&skill==='Q',mark=leeQ?me.skills.Q.markedCast:undefined;
    const akaliR=me.championId==='akali'&&skill==='R',akaliR2=akaliR&&!!me.skills.R.active;
    this.net.send({
      type: 'cast',
      skill,
      ...(me.championId==='syndra'&&skill==='W'?{castPhase:me.skills.W.heldKind?'throw':'pickup'}:leeQ?{castPhase:mark?'lee_q2':'lee_q1'}:akaliR?{castPhase:akaliR2?'akali_r2':'akali_r1'}:{}),
      targetX: w.x,
      targetY: w.y,
      targetId: akaliR2?undefined:mark?.targetId??(shield||leeW?shieldTarget?.id:enemy?.id),
    });
  }
}
