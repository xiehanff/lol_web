import {SnapshotStream} from '../../shared/network/snapshotStream.mjs';
import type {SnapshotMessage,VfxEvent} from '../src/protocol.js';
type Message={type:string;tick?:number;effects?:VfxEvent[];[key:string]:any};
const readers=new WeakMap<object,{stream:SnapshotStream<SnapshotMessage,Message>;effects:VfxEvent[];tick:number}>();
export function decodeTestFrame(socket:object,raw:unknown):any{
  let r=readers.get(socket);
  if(!r){r={stream:new SnapshotStream(),effects:[],tick:-1};readers.set(socket,r);}
  const msg=r.stream.receive(JSON.parse(String(raw)));
  if(msg?.type==='battle_effects'){r.effects=msg.effects??[];r.tick=msg.tick??-1;}
  if(msg?.type==='snapshot'&&msg.tick===r.tick)return {...msg,effects:r.effects};
  return msg??{};
}
