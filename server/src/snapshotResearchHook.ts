import type {WebSocket} from 'ws';
import type {GameRoom} from './gameRoom.js';
import type {SnapshotMessage,SnapshotMinion} from './protocol.js';

/** Opt-in, per-instance research interception, after the normal viewer-specific
 * fog/marks filtering. Only an isolated benchmark installs it; server entry
 * points never do. Do not mutate DTOs: safe shared references are intentional. */
export interface SnapshotSink {
  beginTick?(tick:number):void;
  commonCollections?(collections:readonly (readonly object[])[]):void;
  collectionView?(view:SnapshotMinion[],base:SnapshotMinion[],overlays:number[]):void;
  send(ws:WebSocket,dto:SnapshotMessage):boolean;
}
const sinks=new WeakMap<GameRoom,SnapshotSink>();
export function installSnapshotResearchSink(room:GameRoom,sink:SnapshotSink):()=>void{
  if(sinks.has(room))throw Error('Snapshot research sink already installed');
  sinks.set(room,sink);return ()=>{if(sinks.get(room)===sink)sinks.delete(room);};
}
export function snapshotResearchSink(room:GameRoom):SnapshotSink|undefined{return sinks.get(room);}
