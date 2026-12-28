import type { NetworkClient } from './network';
import type { SkillKey } from './protocol';
import type { GameRenderer } from './renderer';

export interface InputCallbacks {
  onToggleScoreboard: (visible: boolean) => void;
  onCameraLockChange: (locked: boolean) => void;
}

export class InputController {
  private canvas: HTMLCanvasElement;
  private net: NetworkClient;
  private renderer: GameRenderer;
  private cb: InputCallbacks;
  public inGame = false;
  public keysDown = new Set<string>();
  private draggingMinimap = false;
  private viQHoldActive = false;
  private viQPressedAt = 0;

  constructor(
    canvas: HTMLCanvasElement,
    net: NetworkClient,
    renderer: GameRenderer,
    cb: InputCallbacks
  ) {
    this.canvas = canvas;
    this.net = net;
    this.renderer = renderer;
    this.cb = cb;
    this.bind();
  }

  private isTyping(): boolean {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || (el as HTMLElement).isContentEditable;
  }

  private bind(): void {
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('mouseenter', () => { this.renderer.mouseInCanvas = true; });
    this.canvas.addEventListener('mouseleave', () => { this.renderer.mouseInCanvas = false; });
    this.canvas.addEventListener('mousemove', (e) => {
      this.renderer.mouseInCanvas = true;
      this.renderer.mouseScreenX = e.clientX;
      this.renderer.mouseScreenY = e.clientY;
      if (!this.inGame) return;

      if (this.draggingMinimap) {
        this.renderer.panCameraByMinimap(e.clientX, e.clientY);
        return;
      }

      const me = this.renderer.getLocalPlayer();
      if (me && me.viQCharge && me.viQCharge.active) {
        const w = this.renderer.screenToWorld(e.clientX, e.clientY);
        this.net.send({ type: 'cast_aim', targetX: w.x, targetY: w.y });
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.inGame) return;
      this.renderer.mouseScreenX=e.clientX;this.renderer.mouseScreenY=e.clientY;
      const w = this.renderer.screenToWorld(e.clientX, e.clientY);

      if (e.button === 0) {
        // Minimap click pan
        if (this.renderer.panCameraByMinimap(e.clientX, e.clientY)) {
          this.draggingMinimap = true;
          this.cb.onCameraLockChange(false);
          return;
        }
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
        if(this.renderer.aimedSkill){this.renderer.aimedSkill=null;return;}
        const r=this.renderer.minimapRect;
        if(e.clientX>=r.x&&e.clientX<=r.x+r.w&&e.clientY>=r.y&&e.clientY<=r.y+r.h)return;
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

    window.addEventListener('mouseup', () => {
      this.draggingMinimap = false;
    });

    window.addEventListener('keydown', (e) => {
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
        this.renderer.aimedSkill=null;
        this.renderer.attackMoveMode = false;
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
        this.triggerSkill(skill);
      }
    });

    window.addEventListener('keyup', (e) => {
      const key = e.key.toLowerCase();
      this.keysDown.delete(key);

      if (key === 'tab' && this.inGame) {
        e.preventDefault();
        this.cb.onToggleScoreboard(false);
        return;
      }

      if (key === 'q' && this.inGame && this.viQHoldActive) {
        if (performance.now() - this.viQPressedAt > 140) {
          const w = this.renderer.screenToWorld(this.renderer.mouseScreenX, this.renderer.mouseScreenY);
          this.net.send({ type: 'cast_release', skill: 'Q', targetX: w.x, targetY: w.y });
        }
        this.viQHoldActive = false;
      }
    });
    window.addEventListener('blur',()=>{this.keysDown.clear();this.viQHoldActive=false;this.draggingMinimap=false;this.renderer.attackMoveMode=false;this.renderer.aimedSkill=null;this.cb.onToggleScoreboard(false);});
  }

  triggerSkill(skill: SkillKey): void {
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

    const enemy = this.renderer.findEnemyAt(w.x, w.y);
    this.net.send({
      type: 'cast',
      skill,
      targetX: w.x,
      targetY: w.y,
      targetId: enemy?.id,
    });
  }
}
