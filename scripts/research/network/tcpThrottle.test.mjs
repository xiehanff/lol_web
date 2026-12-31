import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,createConnection} from 'node:net';
import {createThrottle} from './tcpThrottle.mjs';

test('rate-limited TCP proxy preserves ordered bytes and leaves reverse traffic intact',async()=>{
 const target=createServer(socket=>socket.pipe(socket));
 await new Promise(resolve=>target.listen(0,'127.0.0.1',resolve));
 const proxy=await createThrottle(target.address().port,400);
 const client=createConnection({host:'127.0.0.1',port:proxy.port});
 const expected=Buffer.from(Array.from({length:6400},(_,i)=>i%251));
 try{
  const received=await new Promise((resolve,reject)=>{
   const pieces=[];let n=0;
   const timer=setTimeout(()=>reject(Error('proxy timeout')),3000);
   client.on('data',piece=>{pieces.push(piece);n+=piece.length;if(n>=expected.length){clearTimeout(timer);resolve(Buffer.concat(pieces));}});
   client.on('error',reject);client.write(expected);
  });
  assert.deepEqual(received,expected);
  assert.equal(proxy.metrics.forwardedBytes,expected.length);
 }finally{client.destroy();await proxy.close();await new Promise(resolve=>target.close(resolve));}
});
