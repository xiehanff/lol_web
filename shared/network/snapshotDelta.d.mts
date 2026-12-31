export const SNAPSHOT_PROTOCOL_VERSION: 1;
export interface SnapshotBase {type:'snapshot';tick:number}
export type SnapshotPacket<T extends SnapshotBase> =
  ['K',number,number,T] | ['D',number,number,number,unknown];
export function registerCommonCollection(rows:readonly object[]):void;
export function registerCollectionView(view:readonly object[],base:readonly object[],overlays:number[]):void;
export class TickDiffCache {
  collectionHits:number;overlayCollections:number;overlayRowsCompared:number;
  directCommonRows:number;mapsBuilt:number;stableArrays:number;
}
export class SnapshotSender<T extends SnapshotBase> {
  constructor(keyframeTicks?:number);
  epoch:number;
  base:T|undefined;
  reset(epoch:number):void;
  forceKeyframe(epoch?:number):void;
  prepare(snapshot:T,cache?:TickDiffCache):{packet:SnapshotPacket<T>;commit:()=>void};
}
export class SnapshotReceiver<T extends SnapshotBase> {
  epoch:number;
  base:T|undefined;
  lastTick:number;
  needKeyframe:boolean;
  requestEpoch:number;
  reset():void;
  invalidate(epoch?:number):void;
  takeKeyframeRequest():{epoch:number;lastTick:number|null}|undefined;
  receive(packet:unknown):T|undefined;
}
