export class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  private suspended=false;
  private resumePending=false;
  private generation=0;
  reset():void{this.generation++;}
  setSuspended(hidden:boolean):void{this.suspended=hidden;this.reset();}
  private beepLater(delay:number,freq:number,endFreq:number,dur:number,type:OscillatorType,gain:number):void{
    const generation=this.generation;
    setTimeout(()=>{if(generation===this.generation)this.beep(freq,endFreq,dur,type,gain);},delay);
  }

  private ensure(): AudioContext | null {
    if (this.muted||this.suspended||(typeof document!=='undefined'&&document.hidden)) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'running') return this.ctx;
    if(this.ctx.state!=='closed'&&!this.resumePending){
      this.resumePending=true;
      void this.ctx.resume().catch(()=>{}).finally(()=>{this.resumePending=false;});
    }
    return null;
  }

  private beep(freq: number, endFreq: number, dur: number, type: OscillatorType, gain = 0.08): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  playHit(): void {
    this.beep(220, 90, 0.07, 'square', 0.04);
  }
  playTumble(): void {
    this.beep(360, 620, 0.1, 'triangle', 0.06);
  }
  playVayneW(): void {
    this.beep(680, 1280, 0.14, 'sine', 0.09);
    this.beepLater(50,980,1560,.12,'triangle',.07);
  }
  playWallSlam(): void {
    this.beep(180, 52, 0.24, 'sawtooth', 0.11);
  }
  playRockSlam(): void {
    this.beep(150, 38, 0.34, 'sawtooth', 0.13);
  }
  playViPunch(): void {
    this.beep(240, 70, 0.16, 'square', 0.1);
  }
  playViW(): void {
    this.beep(320, 110, 0.18, 'sawtooth', 0.09);
    this.beep(820, 440, 0.12, 'square', 0.05);
  }
  playShield(): void {
    this.beep(420, 760, 0.15, 'sine', 0.06);
  }
  playKill(): void {
    this.beep(440, 660, 0.12, 'square', 0.08);
    this.beepLater(110,660,880,.18,'square',.08);
  }
  playLevelUp(): void {
    this.beep(523, 659, 0.1, 'triangle', 0.07);
    this.beepLater(90,659,1046,.2,'triangle',.08);
  }
}
