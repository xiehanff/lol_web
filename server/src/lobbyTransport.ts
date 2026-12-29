import type {WebSocket} from 'ws';
import type {LobbyCoordinator} from './lobbyCoordinator.js';

/** Keep event binding in one place so integration tests exercise the real transport. */
export function bindLobbySocket(lobby:LobbyCoordinator,ws:WebSocket,devAllowed=false):void{
  lobby.attach(ws,devAllowed);
  ws.on('message',(data,isBinary)=>{if(!isBinary)lobby.message(ws,data.toString());});
  ws.on('pong',()=>lobby.pong(ws));
  ws.on('close',code=>lobby.detach(ws,code));
  ws.on('error',()=>{lobby.detach(ws);try{ws.terminate();}catch{/* closed */}});
}
