type ChargeSource='keyboard'|'pointer';

export class ChargeHoldInput {
  private phase:'idle'|'pending'|'active'='idle';
  private startSeq?:number;
  source:ChargeSource|null=null;
  get holding():boolean{return this.phase!=='idle';}

  start(source:ChargeSource='keyboard'):boolean {
    if(this.holding)return false;
    this.phase='pending';this.source=source;
    return true;
  }

  takeKeyboard():void{if(this.holding)this.source='keyboard';}

  sent(seq:number|undefined):void{
    if(seq===undefined)this.reset();
    else this.startSeq=seq;
  }

  observe(active:boolean,canHold:boolean,ack?:number):void {
    if(!canHold){this.reset();return;}
    // A pending start is not rejected until the server has consumed its input.
    if(this.phase==='pending'){
      if(this.startSeq!==undefined&&(ack??0)<this.startSeq)return;
      if(active)this.phase='active';
      else if(this.startSeq!==undefined)this.reset();
    }else if(this.phase==='active'&&!active)this.reset();
  }

  release(source?:ChargeSource):boolean {
    if(!this.holding||source&&this.source!==source)return false;
    this.reset();
    return true;
  }

  reset():void{this.phase='idle';this.source=null;this.startSeq=undefined;}
}
