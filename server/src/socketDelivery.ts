import {WebSocket} from 'ws';

export const SNAPSHOT_BUFFER_LIMIT=96*1024;
export const SOCKET_BUFFER_LIMIT=512*1024;
interface SocketCounters {snapshotSent:number;snapshotSkipped:number;jsonBytes:number;maxBufferedBytes:number;sendFailures:number;hardDisconnects:number;}
const counters=new WeakMap<WebSocket,SocketCounters>();
const create=():SocketCounters=>({snapshotSent:0,snapshotSkipped:0,jsonBytes:0,maxBufferedBytes:0,sendFailures:0,hardDisconnects:0});
function get(ws:WebSocket):SocketCounters{let c=counters.get(ws);if(!c){c=create();counters.set(ws,c);}return c;}
export function takeSocketMetrics(ws:WebSocket):SocketCounters&{bufferedBytes:number}{
  const c=get(ws);counters.set(ws,create());return {...c,bufferedBytes:ws.bufferedAmount??0};
}
function checkBuffer(ws:WebSocket,c:SocketCounters):number{
  const buffer=ws.bufferedAmount??0;c.maxBufferedBytes=Math.max(c.maxBufferedBytes,buffer);
  if(buffer>=SOCKET_BUFFER_LIMIT){c.hardDisconnects++;try{ws.terminate();}catch{/* detached */}}
  return buffer;
}
export function canSendSnapshot(ws:WebSocket):boolean{
  if(ws.readyState!==WebSocket.OPEN)return false;
  const c=get(ws),buffer=checkBuffer(ws,c);
  if(buffer>=SNAPSHOT_BUFFER_LIMIT){c.snapshotSkipped++;return false;}
  return true;
}
export function sendRawPacket(ws:WebSocket,json:string,kind?:string):boolean{
  if(ws.readyState!==WebSocket.OPEN)return false;
  const c=get(ws),buffer=checkBuffer(ws,c);
  if(buffer>=SOCKET_BUFFER_LIMIT){if(kind==='snapshot')c.snapshotSkipped++;return false;}
  if(kind==='snapshot'&&buffer>=SNAPSHOT_BUFFER_LIMIT){c.snapshotSkipped++;return false;}
  try{
    ws.send(json);c.jsonBytes+=Buffer.byteLength(json);
    c.maxBufferedBytes=Math.max(c.maxBufferedBytes,ws.bufferedAmount??0);
    if(kind==='snapshot')c.snapshotSent++;
    return true;
  }catch{c.sendFailures++;return false;}
}
/** State frames are disposable; critical messages preserve order or force reconnect. */
export function sendPacket(ws:WebSocket,obj:unknown):boolean{
  if(ws.readyState!==WebSocket.OPEN)return false;
  const kind=(obj as {type?:string}|null)?.type;
  try{return sendRawPacket(ws,JSON.stringify(obj),kind);}
  catch{get(ws).sendFailures++;return false;}
}
