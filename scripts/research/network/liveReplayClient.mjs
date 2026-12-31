import {SnapshotReceiver} from './snapshotDelta.mjs';
import {expandPacket} from './compactDelta.mjs';
const mode=new URLSearchParams(location.search).get('mode');
const decoder=new SnapshotReceiver();
const report={rows:[],last:null,error:null,ready:false};
window.__replay=report;
const ws=new WebSocket('ws://'+location.host+'/snapshot?id=0');
ws.binaryType='arraybuffer';
ws.onopen=()=>{report.ready=true;};
ws.onerror=()=>{report.error='WebSocket error';};
ws.onmessage=event=>{
  try{
    const arrived=Date.now(),start=performance.now();
    let value=typeof event.data==='string'?JSON.parse(event.data):MessagePack.decode(new Uint8Array(event.data));
    if(mode.includes('compact'))value=expandPacket(value);
    if(mode.startsWith('delta'))value=decoder.receive(value);
    if(!value)throw Error('unreconstructable snapshot');
    report.rows.push({tick:value.tick,arrival:arrived,decodeMs:performance.now()-start});
    report.last=value;
  }catch(e){report.error=String(e);}
};
