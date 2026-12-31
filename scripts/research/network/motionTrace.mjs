// Paired trace and server-only sidecar; never guess discontinuities from
// distance or from post-loss movement packets.
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {MotionSender} from './motionPackets.mjs';

function parseLine(line){
  const separator=line.indexOf('\t');
  assert.ok(separator>0,'invalid motion trace line');
  return {id:line.slice(0,separator),data:JSON.parse(line.slice(separator+1))};
}
function reader(path){
  return createInterface({input:createReadStream(path),crlfDelay:Infinity});
}

export async function* motionTrace(path){
  const snapshots=reader(path),markers=reader(path+'.discontinuities.tsv');
  const entries=markers[Symbol.asyncIterator](),senders=new Map();
  try{
    for await(const line of snapshots){
      const {id,data:snapshot}=parseLine(line),next=await entries.next();
      assert.equal(next.done,false,'missing discontinuity sidecar entry');
      const {id:markerViewer,data:marker}=parseLine(next.value);
      assert.equal(markerViewer,id,'sidecar viewer mismatch');
      assert.equal(marker.tick,snapshot.tick,'sidecar tick mismatch');
      assert.deepEqual(Object.keys(marker.discontinuities).sort(),snapshot.players.map(p=>p.id).sort(),
        'sidecar marker visibility mismatch');
      let sender=senders.get(id);
      if(!sender){sender=new MotionSender();senders.set(id,sender);}
      const frame=sender.observe(1,snapshot,marker.discontinuities);
      yield {id,snapshot,...frame};
    }
    assert.equal((await entries.next()).done,true,'excess discontinuity sidecar entries');
  }finally{snapshots.close();markers.close();}
}
