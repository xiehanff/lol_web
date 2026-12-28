import {WebSocket} from 'ws';

export const SNAPSHOT_BUFFER_LIMIT=256*1024;
export const SOCKET_BUFFER_LIMIT=2*1024*1024;
/** State frames are disposable; critical messages preserve order or force reconnect. */
export function sendPacket(ws:WebSocket,obj:unknown):boolean{
  if(ws.readyState!==WebSocket.OPEN)return false;
  const buffer=ws.bufferedAmount??0,kind=(obj as {type?:string}|null)?.type;
  if(buffer>=SOCKET_BUFFER_LIMIT){try{ws.terminate();}catch{/* detached */}return false;}
  if(kind==='snapshot'&&buffer>=SNAPSHOT_BUFFER_LIMIT)return false;
  try{ws.send(JSON.stringify(obj));return true;}catch{return false;}
}
