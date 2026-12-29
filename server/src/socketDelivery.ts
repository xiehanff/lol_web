import {WebSocket} from 'ws';
import type {Socket} from 'node:net';

export const SNAPSHOT_BUFFER_LIMIT=96*1024;
export const SOCKET_BUFFER_LIMIT=512*1024;
interface SocketCounters {snapshotSent:number;snapshotSkipped:number;jsonBytes:number;maxBufferedBytes:number;sendFailures:number;hardDisconnects:number;}
const counters=new WeakMap<WebSocket,SocketCounters>();
type Transport=Pick<Socket,'bytesWritten'|'bytesRead'>;
const transports=new WeakMap<WebSocket,{socket:Transport;written:number;read:number}>();
/** Public TCP socket supplied by HTTP upgrade, counters include compressed WS framing. */
export function registerSocketTransport(ws:WebSocket,socket:Transport):void{transports.set(ws,{socket,written:socket.bytesWritten,read:socket.bytesRead});}
const create=():SocketCounters=>({snapshotSent:0,snapshotSkipped:0,jsonBytes:0,maxBufferedBytes:0,sendFailures:0,hardDisconnects:0});
function get(ws:WebSocket):SocketCounters{let c=counters.get(ws);if(!c){c=create();counters.set(ws,c);}return c;}
export function takeSocketMetrics(ws:WebSocket):SocketCounters&{bufferedBytes:number;wireBytes:number|null;wireReceivedBytes:number|null}{
  const c=get(ws);counters.set(ws,create());const t=transports.get(ws);
  const wireBytes=t?Math.max(0,t.socket.bytesWritten-t.written):null,wireReceivedBytes=t?Math.max(0,t.socket.bytesRead-t.read):null;
  if(t){t.written=t.socket.bytesWritten;t.read=t.socket.bytesRead;}
  return {...c,bufferedBytes:ws.bufferedAmount??0,wireBytes,wireReceivedBytes};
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
    // A resume token must not enter the cross-frame compression dictionary.
    ws.send(json,{compress:kind!=='lobby_welcome'});c.jsonBytes+=Buffer.byteLength(json);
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
