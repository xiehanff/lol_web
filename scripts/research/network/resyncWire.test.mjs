import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import {SnapshotSender,SnapshotReceiver,TickDiffCache} from './snapshotDelta.mjs';
import {DeltaJsonCache,serializeDeltaJson} from './deltaJson.mjs';

const {WebSocket,WebSocketServer}=createRequire(new URL('../../../server/package.json',import.meta.url))('ws');
const snapshot=tick=>({type:'snapshot',tick,time:tick/30,players:[{id:'p_1',x:tick,skills:{Q:{rank:1,cd:1-tick/30}}}],effects:[],minions:[],structures:[],projectiles:[],relics:[]});
async function until(check){
  for(let i=0;i<100;i++){if(check())return;await sleep(10);}
  throw Error('WebSocket test timed out');
}
test('real WebSocket: missing application delta requests an immediate keyframe; reliable events survive',async()=>{
  const server=new WebSocketServer({host:'127.0.0.1',port:0});
  await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
  const sender=new SnapshotSender(60);sender.reset(7);
  const receiver=new SnapshotReceiver(),received=[],events=[],requests=[],state=[],errors=[];
  let socket;
  server.on('connection',ws=>{
    socket=ws;
    ws.on('message',data=>{
      const req=JSON.parse(data.toString());
      if(req.type==='snapshot_resync'&&req.epoch===7){
        requests.push(req);sender.forceKeyframe(req.epoch);
      }
    });
  });
  const client=new WebSocket('ws://127.0.0.1:'+server.address().port);
  client.on('message',raw=>{
    try{
      const msg=JSON.parse(raw.toString());
      if(msg.type==='battle_effects'){events.push(...msg.effects.map(e=>e.id));return;}
      received.push(msg);
      if(msg[2]===2)return; // simulate receiver-side state loss, not actual TCP loss
      const next=receiver.receive(msg);
      if(next)state.push(next);
      const req=receiver.takeKeyframeRequest();
      if(req)client.send(JSON.stringify({type:'snapshot_resync',...req}));
    }catch(e){errors.push(String(e));}
  });
  try{
    await until(()=>socket&&client.readyState===WebSocket.OPEN);
    const send=(tick)=>{
      socket.send(JSON.stringify({type:'battle_effects',tick,effects:[{id:tick}]}));
      const p=sender.prepare(snapshot(tick),new TickDiffCache());
      socket.send(serializeDeltaJson(p.packet,new DeltaJsonCache()));p.commit();return p.packet;
    };
    send(1);await until(()=>state.length===1);
    send(2);const stale=send(3);
    await until(()=>requests.length===1);
    const recovery=send(4);
    assert.equal(recovery[0],'K'); // no passive 60-tick wait
    await until(()=>state.length===2);
    assert.deepEqual(state,[snapshot(1),snapshot(4)]);
    socket.send(JSON.stringify(stale));await until(()=>received.length===5);
    send(5);await until(()=>state.length===3);
    assert.deepEqual(state.at(-1),snapshot(5));
    assert.deepEqual(events,[1,2,3,4,5]);
    assert.equal(requests.length,1);assert.deepEqual(errors,[]);
  }finally{
    client.terminate();for(const ws of server.clients)ws.terminate();
    await new Promise(resolve=>server.close(resolve));
  }
});
