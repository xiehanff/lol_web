import {SnapshotStream} from '../../shared/network/snapshotStream.mjs';
const streams=new WeakMap();
export function decodeObservedFrame(ws,payload){
  let reader=streams.get(ws);
  if(!reader){reader=new SnapshotStream();streams.set(ws,reader);}
  return reader.receive(JSON.parse(String(payload)))??{};
}
