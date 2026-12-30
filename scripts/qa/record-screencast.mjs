// Retain actual composited frames, not generated geometry or a fixed-rate GIF.
// Metadata contains the browser's own capture timestamp (seconds).
import {mkdir,writeFile} from 'node:fs/promises';
export async function recordScreencast(page,enabled){
 if(!enabled)return {stop:async()=>null};
 const cdp=await page.context().newCDPSession(page);
 const frames=[];let overflow=false;
 cdp.on('Page.screencastFrame',msg=>{
  void cdp.send('Page.screencastFrameAck',{sessionId:msg.sessionId}).catch(()=>{});
  if(frames.length>=360){overflow=true;return;}
  frames.push({data:msg.data,timestamp:msg.metadata.timestamp??Date.now()/1000});
 });
 await cdp.send('Page.startScreencast',{format:'jpeg',quality:65,maxWidth:1440,maxHeight:900,everyNthFrame:1});
 return {async stop(dir){
  await cdp.send('Page.stopScreencast');await cdp.detach();
  await mkdir(dir,{recursive:true});
  const times=frames.map((f,i)=>({file:String(i).padStart(4,'0')+'.jpg',timestamp:f.timestamp}));
  await Promise.all(frames.map((f,i)=>writeFile(dir+'/'+times[i].file,Buffer.from(f.data,'base64'))));
  const gaps=times.slice(1).map((f,i)=>(f.timestamp-times[i].timestamp)*1000);
  const summary={frames:times.length,overflow,maxGapMs:Math.max(0,...gaps),durationMs:times.length?(times.at(-1).timestamp-times[0].timestamp)*1000:0,times};
  await writeFile(dir+'/frames.json',JSON.stringify(summary,null,2));
  return summary;
 }};
}
