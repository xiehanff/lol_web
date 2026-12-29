import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {registerSocketTransport,takeSocketMetrics,sendPacket} from '../src/socketDelivery.js';

test('transport telemetry measures compressed TCP deltas per connection, not JSON length',()=>{
  const ws={readyState:WebSocket.OPEN,bufferedAmount:0,send(){}} as unknown as WebSocket;
  const tcp={bytesWritten:1000,bytesRead:200};registerSocketTransport(ws,tcp);
  sendPacket(ws,{type:'snapshot',data:'x'.repeat(200)});tcp.bytesWritten+=25;tcp.bytesRead+=17;
  const a=takeSocketMetrics(ws);assert.equal(a.wireBytes,25);assert.equal(a.wireReceivedBytes,17);assert.ok(a.jsonBytes>200);
  tcp.bytesWritten+=11;assert.equal(takeSocketMetrics(ws).wireBytes,11);assert.equal(takeSocketMetrics(ws).wireBytes,0);
});
test('authentication welcome never enters persistent deflate dictionary',()=>{
  const flags:boolean[]=[];const ws={readyState:WebSocket.OPEN,bufferedAmount:0,send(_json:string,opts:{compress:boolean}){flags.push(opts.compress);}} as unknown as WebSocket;
  sendPacket(ws,{type:'lobby_welcome',resumeToken:'test'});sendPacket(ws,{type:'snapshot'});
  assert.deepEqual(flags,[false,true]);
});
