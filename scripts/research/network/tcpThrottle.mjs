// Research-only per-browser TCP bottleneck. Forwards an exact ordered byte
// stream; rate limiting and scheduled downstream pauses, not packet-loss
// emulation. Does not alter system networking or other clients.
import {createServer,createConnection} from 'node:net';
import {performance} from 'node:perf_hooks';
export async function createThrottle(targetPort,kbps,stallMs=0){
  if(!Number.isFinite(kbps)||kbps<=0||!Number.isFinite(stallMs)||stallMs<0||stallMs>=3000)throw Error('invalid throttle bounds');
  const rate=kbps*1000/8,maxTokens=rate*.05;
  const sessions=new Set();
  const metrics={forwardedBytes:0,maxQueuedBytes:0,connections:0};
  const server=createServer(client=>{
    const upstream=createConnection({host:'127.0.0.1',port:targetPort});
    const queue=[];let queued=0,tokens=0,last=performance.now(),started=last,ended=false,canWrite=true;
    metrics.connections++;
    const session={client,upstream,close:()=>{
      clearInterval(timer);client.destroy();upstream.destroy();sessions.delete(session);
    }};
    sessions.add(session);
    client.pipe(upstream); // reverse control traffic is not throttled
    upstream.on('data',chunk=>{
      queue.push(chunk);queued+=chunk.length;upstream.pause();
      metrics.maxQueuedBytes=Math.max(metrics.maxQueuedBytes,queued);
    });
    upstream.on('end',()=>{ended=true;});
    client.on('drain',()=>{canWrite=true;});
    client.on('error',session.close);upstream.on('error',session.close);
    client.on('close',session.close);
    const timer=setInterval(()=>{
      const now=performance.now(),elapsed=now-last;last=now;
      if(stallMs&&((now-started)%3000)>=3000-stallMs){tokens=0;return;}
      tokens=Math.min(maxTokens,tokens+rate*elapsed/1000);
      while(canWrite&&tokens>=1&&queue.length){
        const head=queue[0],n=Math.min(head.length,Math.floor(tokens));
        canWrite=client.write(head.subarray(0,n));
        metrics.forwardedBytes+=n;tokens-=n;queued-=n;
        if(n===head.length)queue.shift();else queue[0]=head.subarray(n);
      }
      if(!queue.length){
        if(ended)client.end();else upstream.resume();
      }
    },10);
    timer.unref();
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  return {port:server.address().port,metrics,close:async()=>{
    for(const s of sessions)s.close();
    await new Promise(resolve=>server.close(resolve));
  }};
}
