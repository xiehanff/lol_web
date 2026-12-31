import type {SnapshotBase,SnapshotPacket} from './snapshotDelta.mjs';
export class DeltaJsonCache {rowHits:number;collectionHits:number;}
export function serializeDeltaJson<T extends SnapshotBase>(packet:SnapshotPacket<T>,cache?:DeltaJsonCache):string;
