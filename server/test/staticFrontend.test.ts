import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {serveFrontend} from '../src/staticFrontend.js';
test('production serves only compiled files, caches hashed assets, and supports HEAD',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'lol-prd-'));
 mkdirSync(join(dir,'assets'));writeFileSync(join(dir,'index.html'),'<html>battle</html>');writeFileSync(join(dir,'assets','battle-abcd.js'),'console.log(1)');
 const server=createServer((req,res)=>serveFrontend(req,res,dir));
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));rmSync(dir,{recursive:true,force:true});});
 const root='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const index=await fetch(root);assert.equal(index.status,200);assert.equal(await index.text(),'<html>battle</html>');assert.equal(index.headers.get('cache-control'),'no-cache');
 const asset=await fetch(root+'/assets/battle-abcd.js');assert.equal(asset.status,200);assert.match(asset.headers.get('cache-control')??'',/immutable/);await asset.text();
 const disguised=await fetch(root+'/assets/%2e%2e%2findex.html');
 assert.equal(disguised.status,200);assert.equal(await disguised.text(),'<html>battle</html>');assert.equal(disguised.headers.get('cache-control'),'no-cache');
 const head=await fetch(root+'/assets/battle-abcd.js',{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
 assert.equal((await fetch(root+'/%2e%2e%2foutside')).status,403);
 assert.equal((await fetch(root+'/missing.js')).status,404);
 assert.equal((await fetch(root,{method:'POST'})).status,405);
});

test('versioned art caches safely and built JS negotiates precompressed bytes without runtime compression',async t=>{
 const {gzipSync,brotliCompressSync}=await import('node:zlib');
 const {GAME_VERSION}=await import('../src/gameVersion.js');
 const dir=mkdtempSync(join(tmpdir(),'lol-assets-'));
 mkdirSync(join(dir,'assets'));mkdirSync(join(dir,'art'));
 const js='console.log("test");'.repeat(200);
 writeFileSync(join(dir,'assets','bundle.js'),js);
 writeFileSync(join(dir,'assets','bundle.js.gz'),gzipSync(js));writeFileSync(join(dir,'assets','bundle.js.br'),brotliCompressSync(js));
 writeFileSync(join(dir,'art','unit.webp'),'mock');
 const server=createServer((req,res)=>serveFrontend(req,res,dir));
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));rmSync(dir,{recursive:true,force:true});});
 const root='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const asset=await fetch(root+'/art/unit.webp?rev=1&build='+GAME_VERSION);
 assert.match(asset.headers.get('cache-control')??'',/immutable/);await asset.text();
 const etag=asset.headers.get('etag')!;assert.ok(etag);
 for(const match of [etag,'"unrelated,quoted", '+etag.replace(/^W\//,''),'*']){
   const unchanged=await fetch(root+'/art/unit.webp?rev=1&build='+GAME_VERSION,{headers:{'If-None-Match':match}});
   assert.equal(unchanged.status,304);
 }
 const old=await fetch(root+'/art/unit.webp?rev=1&build=old');assert.equal(old.headers.get('cache-control'),'no-cache');await old.text();
 for(const [header,expected] of [['br, gzip','br'],['br ; q = 0.8, gzip;q=0.5','br'],['br;q=0,gzip;q=1','gzip'],['gzip;q=0,br;q=0',null]] as const){
   const response=await fetch(root+'/assets/bundle.js',{headers:{'Accept-Encoding':header}});
   assert.equal(response.headers.get('content-encoding'),expected);assert.equal(response.headers.get('vary'),'Accept-Encoding');assert.equal(await response.text(),js);
   if(expected)assert.ok(Number(response.headers.get('content-length'))<js.length);
 }
});
