export class PantheonQInput {
  private phase:'idle'|'pending'|'active'='idle';
  get holding():boolean{return this.phase!=='idle';}

  start():boolean {
    if(this.holding)return false;
    this.phase='pending';
    return true;
  }

  observe(active:boolean,canHold:boolean):void {
    if(!canHold){this.reset();return;}
    // Pending input cannot assume the next snapshot acknowledges the start:
    // a very quick tap can arrive before any authoritative charge update.
    if(this.phase==='pending'&&active)this.phase='active';
    else if(this.phase==='active'&&!active)this.phase='idle';
  }

  release():boolean {
    if(!this.holding)return false;
    this.reset();
    return true;
  }

  reset():void{this.phase='idle';}
}
