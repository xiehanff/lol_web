import type {SnapshotBase,SnapshotReceiver} from './snapshotDelta.mjs';
export class SnapshotStream<T extends SnapshotBase,Message> {
  decoder:SnapshotReceiver<T>;
  reset():void;
  receive(wire:unknown):T|Message|undefined;
}
