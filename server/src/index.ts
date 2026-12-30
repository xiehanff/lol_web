import http from 'node:http';
import {GAME_VERSION} from './gameVersion.js';
import {getLanIps,lanGameUrls} from './lanAddresses.js';
import { WebSocketServer } from 'ws';
import { LobbyCoordinator } from './lobbyCoordinator.js';
import {bindLobbySocket} from './lobbyTransport.js';
import {frontendBuilt,serveFrontend} from './staticFrontend.js';
import {lanCompression} from './wsOptions.js';
import {registerSocketTransport} from './socketDelivery.js';
import {DiagnosticLog} from './diagnosticLog.js';
import {ServerDiagnostics} from './serverDiagnostics.js';
import {MAX_PAYLOAD} from './packetValidation.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const production=process.env.NODE_ENV==='production';
if(production&&!frontendBuilt()){console.error('Production frontend missing; run pnpm build first.');process.exit(1);}

import {isTrainingPeer} from './training.js';
const devToolsEnabled=process.env.LOL_WEB_TRAINING==='1'&&process.env.NODE_ENV!=='production';
const logger=new DiagnosticLog(process.env.LOL_WEB_LOG_DIR||undefined);
const artLab=!production&&HOST==='127.0.0.1'&&process.env.LOL_WEB_ART_LAB==='1';
const lobby = new LobbyCoordinator(devToolsEnabled,()=>performance.now(),logger.log,artLab);
const diagnostics=new ServerDiagnostics(lobby,logger.log);
lobby.start();diagnostics.start();

const server = http.createServer((req, res) => {
  if(!production){
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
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
        version:GAME_VERSION,
        port: PORT,
        lanIps,
        players: lobby.playerCount,rooms:lobby.roomCount,network:lobby.networkMetrics,
        devToolsEnabled,mode:production?'prd':'dev',
        matchState: 'lobby',
        time: 0,
      })
    );
    return;
  }

  if(production){serveFrontend(req,res);return;}
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('LOL Pixel ARAM WebSocket Server is running.\n');
});

const wss = new WebSocketServer({server,maxPayload:MAX_PAYLOAD,perMessageDeflate:lanCompression});
wss.on('connection',(ws,req)=>{
  registerSocketTransport(ws,req.socket);
  bindLobbySocket(lobby,ws,devToolsEnabled&&isTrainingPeer(req.socket.remoteAddress,req.headers.origin));
});

server.listen(PORT, HOST, () => {
  logger.log('server_started',{port:PORT,version:GAME_VERSION,mode:production?'prd':'dev',pid:process.pid});
  const ips = getLanIps();
  console.log('===============================================');
  console.log('  嚎哭深渊 · 像素大乱斗 v'+GAME_VERSION+' 服务器已启动');
  if(production){
    console.log(`  本机游戏: http://localhost:${PORT}`);
    const urls=lanGameUrls(PORT,HOST,ips);
    for(const url of urls)console.log(`  局域网游戏地址（发给玩家）: ${url}`);
    if(!urls.length)console.log('  没有可用的局域网地址（仅本机监听或未连接局域网）');
  }else{
    console.log(`  本地 WebSocket: ws://localhost:${PORT}`);
    for(const url of lanGameUrls(5173,HOST,ips))console.log(`  局域网 DEV 前端（需启动 Vite）: ${url}`);
  }
  console.log(`  健康检查: http://localhost:${PORT}/health`);
  console.log(`  性能日志: ${logger.directory}`);
  console.log('  日志分析: pnpm logs:analyze --minutes 30');
  if(artLab)console.log('  美术验收: 已启用 art-lab 模式（独立本机环境）');
  else console.log('  美术验收: pnpm art:lab（独立本机环境）');
  console.log('===============================================');
});

let stopping=false;
async function shutdown(exitCode=0){
  if(stopping)return;stopping=true;
  diagnostics.stop();logger.log('server_stopped',{exitCode});
  lobby.stop();wss.close();server.close();
  const timeout=setTimeout(()=>process.exit(exitCode),2000);timeout.unref();
  await logger.close();clearTimeout(timeout);process.exit(exitCode);
}
process.on('SIGINT',()=>void shutdown());
process.on('SIGTERM',()=>void shutdown());

// Do not continue authoritative simulation after an uncaught process failure.
function fatal(error:unknown){
  logger.log('server_fatal',{errorType:error instanceof Error?error.name:'unknown',
    stackFrames:error instanceof Error?error.stack?.split('\n').filter(line=>/^\s+at /.test(line)).slice(0,8):undefined},'error');
  console.error('Fatal server error; see diagnostics log.');void shutdown(1);
}
process.on('uncaughtException',fatal);
process.on('unhandledRejection',fatal);
