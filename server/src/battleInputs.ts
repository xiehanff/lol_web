import type {ClientMessage} from './protocol.js';
import type {WebSocket} from 'ws';
type Input=ClientMessage & {seq?:number};
type Entry={socket:WebSocket;pending:QueuedInput[];received:number;ack:number;receivedCount:number;consumedCount:number;maxQueue:number;maxWaitMs:number;coalesced:number};
type QueuedInput={input:Input;at:number};
const MAX_PENDING=60,PER_TICK=6;
export class BattleInputs {
  private entries=new Map<string,Entry>();
  private turn=0;
  clear(id:string):void{this.entries.delete(id);}
  reset():void{this.entries.clear();this.turn=0;}
  ack(id:string):number{return this.entries.get(id)?.ack??0;}
  enqueue(id:string,socket:WebSocket,input:Input):boolean{
    let entry=this.entries.get(id);
    if(!entry||entry.socket!==socket){entry={socket,pending:[],received:0,ack:0,receivedCount:0,consumedCount:0,maxQueue:0,maxWaitMs:0,coalesced:0};this.entries.set(id,entry);}
    if(input.seq!==undefined&&input.seq<=entry.received)return true;
    const last=entry.pending.at(-1)?.input,queued={input,at:performance.now()};
    // Adjacent aim updates / move destinations within one tick are replaceable.
    // Never coalesce across a cast, stop, attack, or other action.
    if(last?.type===input.type&&(input.type==='move'||input.type==='cast_aim')&&!(last.seq!==undefined&&input.seq===undefined)){
      entry.pending[entry.pending.length-1]=queued;entry.coalesced++;
    }
    else {
      if(entry.pending.length>=MAX_PENDING)return false;
      entry.pending.push(queued);
    }
    entry.receivedCount++;entry.maxQueue=Math.max(entry.maxQueue,entry.pending.length);
    if(input.seq!==undefined)entry.received=input.seq;
    return true;
  }
  takeMetrics(id:string){
    const e=this.entries.get(id);
    if(!e)return {received:0,consumed:0,coalesced:0,queue:0,maxQueue:0,maxWaitMs:0};
    const result={received:e.receivedCount,consumed:e.consumedCount,coalesced:e.coalesced,queue:e.pending.length,
      maxQueue:e.maxQueue,maxWaitMs:Number(e.maxWaitMs.toFixed(2))};
    e.receivedCount=e.consumedCount=e.coalesced=e.maxWaitMs=0;e.maxQueue=e.pending.length;return result;
  }
  drain(valid:(id:string,socket:WebSocket)=>boolean,apply:(id:string,input:Input)=>void):void{
    const ids=[...this.entries.keys()];
    if(!ids.length)return;
    const start=this.turn++%ids.length;
    for(let i=0;i<ids.length;i++){
      const id=ids[(start+i)%ids.length],entry=this.entries.get(id);
      if(!entry)continue;
      if(!valid(id,entry.socket)){this.clear(id);continue;}
      for(let j=0;j<PER_TICK&&entry.pending.length;j++){
        const {input,at}=entry.pending.shift()!;
        entry.consumedCount++;entry.maxWaitMs=Math.max(entry.maxWaitMs,performance.now()-at);
        apply(id,input);
        if(input.seq!==undefined)entry.ack=input.seq;
      }
    }
  }
}
