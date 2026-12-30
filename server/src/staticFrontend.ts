import type {IncomingMessage,ServerResponse} from 'node:http';
import {createReadStream,existsSync,statSync} from 'node:fs';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';

export const frontendRoot=fileURLToPath(new URL('../../client/dist/',import.meta.url));
const mime:Record<string,string>={
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.webp':'image/webp',
  '.woff2':'font/woff2','.wasm':'application/wasm',
};
export function frontendBuilt():boolean{return existsSync(resolve(frontendRoot,'index.html'));}

export function serveFrontend(req:IncomingMessage,res:ServerResponse,root=frontendRoot):void{
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return;}
  let path:string;
  try{path=decodeURIComponent(new URL(req.url??'/','http://localhost').pathname);}catch{res.writeHead(400);res.end();return;}
  const base=resolve(root),file=resolve(base,'.'+(path==='/'?'/index.html':path));
  if(file!==base&&!file.startsWith(base+sep)){res.writeHead(403);res.end();return;}
  let size:number;
  try{const stat=statSync(file);if(!stat.isFile())throw Error();size=stat.size;}catch{res.writeHead(404);res.end('Not Found');return;}
  const cached=file.startsWith(resolve(base,'assets')+sep);
  res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Content-Length':size,
    'Cache-Control':cached?'public, max-age=31536000, immutable':'no-cache','X-Content-Type-Options':'nosniff'});
  if(req.method==='HEAD'){res.end();return;}
  const stream=createReadStream(file);
  stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
}
