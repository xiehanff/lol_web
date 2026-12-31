import type {WebSocket} from 'ws';
import type {SnapshotMessage,SnapshotProjectile,VfxEvent} from './protocol.js';
import {SnapshotSender,TickDiffCache,registerCollectionView,registerCommonCollection} from '../../shared/network/snapshotDelta.mjs';
import {DeltaJsonCache,serializeDeltaJson} from '../../shared/network/deltaJson.mjs';
import {sendPacket,sendRawPacket} from './socketDelivery.js';
import type {SnapshotSink} from './snapshotResearchHook.js';

type Peer={sender:SnapshotSender<SnapshotMessage>;lastRequestAt:number};
const peers=new WeakMap<WebSocket,Peer>();
function peer(ws:WebSocket):Peer{
  let p=peers.get(ws);
  if(!p){p={sender:new SnapshotSender(),lastRequestAt:-Infinity};p.sender.reset(1);peers.set(ws,p);}
  return p;
}
export function resetSnapshotBattle(ws:WebSocket):void{
  const p=peer(ws);p.sender.reset(p.sender.epoch+1);p.lastRequestAt=-Infinity;
}
export function requestSnapshotKeyframe(ws:WebSocket,epoch:number,now:number):void{
  const p=peer(ws);
  if((epoch!==-1&&epoch!==p.sender.epoch)||now-p.lastRequestAt<250)return;
  p.lastRequestAt=now;p.sender.forceKeyframe();
}
/** Critical effects and exact projectile terminals travel independently of the
 * disposable state stream. If reliable enqueue fails, stop that connection. */
export function sendSnapshotEvents(ws:WebSocket,tick:number,effects:VfxEvent[],projectileEnds:SnapshotProjectile[]):boolean{
  if(!effects.length&&!projectileEnds.length)return true;
  if(sendPacket(ws,{type:'battle_effects',epoch:peer(ws).sender.epoch,tick,effects,...(projectileEnds.length?{projectileEnds}:{})}))return true;
  try{ws.terminate();}catch{/* detached */}
  return false;
}
/** One broadcast owns one pair of caches; peer baselines only advance after
 * successful enqueue. No per-room retained tick cache or legacy serializer. */
export function createSnapshotDelivery():SnapshotSink{
  const cache=new TickDiffCache(),wire=new DeltaJsonCache();
  return {
    commonCollections(collections){for(const rows of collections)registerCommonCollection(rows);},
    collectionView:registerCollectionView,
    send(ws,dto){
      const p=peer(ws);
      const prepared=p.sender.prepare(dto,cache);
      if(!sendRawPacket(ws,serializeDeltaJson(prepared.packet,wire),'snapshot'))return false;
      prepared.commit();return true;
    },
  };
}
