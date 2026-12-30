import type {PlayerEntity} from './types.js';

// Swept collision needs to distinguish an actual traveled path from a blink.
const epochs=new WeakMap<PlayerEntity,number>();
export function markPositionDiscontinuity(p:PlayerEntity):void{epochs.set(p,(epochs.get(p)??0)+1);}
export function positionDiscontinuityEpoch(p:PlayerEntity):number{return epochs.get(p)??0;}
