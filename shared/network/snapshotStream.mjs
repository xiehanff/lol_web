import {SnapshotReceiver} from './snapshotDelta.mjs';

// A connection-scoped reader shared by the game and acceptance harnesses.
// Critical events are delivered as-is even without a usable state baseline.
// Recent terminal positions also accompany the next valid state for zone
// playback; do not mutate the codec's immutable baseline.
export class SnapshotStream {
  decoder=new SnapshotReceiver();
  ends=new Map();
  lastEventTick=-1;
  eventEpoch=-1;
  reset(){
    this.decoder.reset();this.ends.clear();this.lastEventTick=-1;this.eventEpoch=-1;
  }
  receive(wire){
    if(Array.isArray(wire)){
      if(Number.isSafeInteger(wire[1])&&wire[1]<this.eventEpoch)return;
      const state=this.decoder.receive(wire);
      if(!state)return;
      if(this.decoder.epoch>this.eventEpoch){this.ends.clear();this.lastEventTick=-1;this.eventEpoch=this.decoder.epoch;}
      const ends=[];
      for(const [id,p] of this.ends){
        if(p.endedAtTick<=state.tick){
          this.ends.delete(id);
          if(state.tick-p.endedAtTick<=14)ends.push(p);
        }
      }
      return ends.length?{...state,projectileEnds:ends}:state;
    }
    if(!wire||typeof wire!=='object')return;
    if(wire.type==='lobby_welcome'||wire.type==='welcome'||wire.type==='room_state'&&(!wire.room||(wire.room.status==='waiting'||wire.room.status==='loading')))this.reset();
    if(wire.type==='snapshot')return; // not a supported wire format
    if(wire.type==='battle_effects'){
      if(!Number.isSafeInteger(wire.epoch)||wire.epoch<this.decoder.epoch||wire.epoch<this.eventEpoch||!Number.isSafeInteger(wire.tick))return;
      if(wire.epoch>this.eventEpoch){this.ends.clear();this.lastEventTick=-1;this.eventEpoch=wire.epoch;}
      if(wire.tick<this.lastEventTick)return;
      this.lastEventTick=wire.tick;
      for(const [id,p] of this.ends)if(wire.tick-p.endedAtTick>14)this.ends.delete(id);
      for(const p of wire.projectileEnds??[])if(Number.isSafeInteger(p.endedAtTick))this.ends.set(p.id,p);
    }
    return wire;
  }
}
