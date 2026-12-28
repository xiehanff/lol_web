import http from 'node:http';
import os from 'node:os';
import { WebSocketServer } from 'ws';
import { LobbyCoordinator } from './lobbyCoordinator.js';
import {bindLobbySocket} from './lobbyTransport.js';
import {MAX_PAYLOAD} from './packetValidation.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';

function getLanIps(): string[] {
  // IP discovery is informational; restricted network environments may deny it.
  let nets: ReturnType<typeof os.networkInterfaces>;
  try { nets = os.networkInterfaces(); } catch { return []; }
  const ips: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const info of nets[name] ?? []) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  return ips;
}

import {isTrainingPeer} from './training.js';
const devToolsEnabled=process.env.LOL_WEB_TRAINING==='1'&&process.env.NODE_ENV!=='production';
const lobby = new LobbyCoordinator(devToolsEnabled);
lobby.start();

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === '/health' || req.url === '/info') {
    const lanIps = getLanIps();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        game: '嚎哭深渊 · 像素大乱斗',
        port: PORT,
        lanIps,
        players: lobby.playerCount,rooms:lobby.roomCount,
        devToolsEnabled,
        matchState: 'lobby',
        time: 0,
      })
    );
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('LOL Pixel ARAM WebSocket Server is running.\n');
});

const wss = new WebSocketServer({server,maxPayload:MAX_PAYLOAD});
wss.on('connection',(ws,req)=>{
  bindLobbySocket(lobby,ws,devToolsEnabled&&isTrainingPeer(req.socket.remoteAddress,req.headers.origin));
});

server.listen(PORT, HOST, () => {
  const ips = getLanIps();
  console.log('===============================================');
  console.log('  嚎哭深渊 · 像素大乱斗 服务器已启动');
  console.log(`  本地 WebSocket: ws://localhost:${PORT}`);
  for (const ip of ips) {
    console.log(`  局域网 WebSocket: ws://${ip}:${PORT}`);
  }
  console.log(`  健康检查: http://localhost:${PORT}/health`);
  console.log('===============================================');
});

process.on('SIGINT', () => {
  lobby.stop();
  wss.close();
  server.close();
  process.exit(0);
});
