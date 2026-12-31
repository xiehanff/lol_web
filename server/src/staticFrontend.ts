import type {IncomingMessage,ServerResponse} from 'node:http';
import {createReadStream,existsSync,statSync} from 'node:fs';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {GAME_VERSION} from './gameVersion.js';

export const frontendRoot=fileURLToPath(new URL('../../client/dist/',import.meta.url));
const mime:Record<string,string>={
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.webp':'image/webp',
  '.woff2':'font/woff2','.wasm':'application/wasm',
};
function encodingCandidates(header:string|undefined):('br'|'gzip')[]{
  const qualities=new Map<string,number>();
  for(const part of (header??'').toLowerCase().split(',')){
    const [name,...params]=part.trim().split(';');
    const q=params.find(p=>/^\s*q\s*=/.test(p));
    const quality=q===undefined?1:Number(q.split('=')[1]?.trim());
    qualities.set(name.trim(),Number.isFinite(quality)&&quality>=0&&quality<=1?quality:0);
  }
  const q=(kind:string)=>qualities.get(kind)??qualities.get('*')??0;
  return (['br','gzip'] as const).filter(kind=>q(kind)>0).sort((a,b)=>q(b)-q(a));
}
function matchesEntityTag(header:string|undefined,etag:string):boolean{
  return header?.trim()==='*'||(header?.match(/(?:W\/)?"[^"]*"/g)??[]).some(tag=>tag.replace(/^W\//,'')===etag.replace(/^W\//,''));
}
export function frontendBuilt():boolean{return existsSync(resolve(frontendRoot,'index.html'));}

export function serveFrontend(req:IncomingMessage,res:ServerResponse,root=frontendRoot):void{
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return;}
  let path:string,url:URL;
  try{url=new URL(req.url??'/','http://localhost');path=decodeURIComponent(url.pathname);}catch{res.writeHead(400);res.end();return;}
  const base=resolve(root),file=resolve(base,'.'+(path==='/'?'/index.html':path));
  if(file!==base&&!file.startsWith(base+sep)){res.writeHead(403);res.end();return;}
  let size:number,modified:number;
  try{const stat=statSync(file);if(!stat.isFile())throw Error();size=stat.size;modified=stat.mtimeMs;}catch{res.writeHead(404);res.end('Not Found');return;}
  const art=file.startsWith(resolve(base,'art')+sep);
  const cached=file.startsWith(resolve(base,'assets')+sep)||art&&url.searchParams.get('build')===GAME_VERSION&&!!url.searchParams.get('rev');
  const cacheControl=cached?'public, max-age=31536000, immutable':'no-cache';
  const etag=art?'W/"'+size.toString(16)+'-'+modified.toString(16)+'"':undefined;
  if(etag&&matchesEntityTag(req.headers['if-none-match'],etag)){res.writeHead(304,{'Cache-Control':cacheControl,ETag:etag});res.end();return;}
  let served=file,encoding:string|undefined;
  const vary=/\.(js|css)$/.test(file);
  if(vary)for(const candidate of encodingCandidates(req.headers['accept-encoding'])){
    const compressed=file+(candidate==='br'?'.br':'.gz');
    try{const stat=statSync(compressed);if(!stat.isFile())continue;served=compressed;size=stat.size;encoding=candidate;break;}catch{/* uncompressed fallback */}
  }
  res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Content-Length':size,
    ...(vary?{Vary:'Accept-Encoding'}:{}),...(encoding?{'Content-Encoding':encoding}:{}),
    'Cache-Control':cacheControl,...(etag?{ETag:etag}:{}),'X-Content-Type-Options':'nosniff'});
  if(req.method==='HEAD'){res.end();return;}
  const stream=createReadStream(served);
  stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
}
