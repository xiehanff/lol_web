import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const map=new Map(),dirs=['right','down-right','down','down-left','left','up-left','up','up-right'];
for(const path of process.argv.slice(2))for(const row of JSON.parse(readFileSync(path,'utf8')))map.set(row.mode+'/'+row.name,row);
let count=0,max=0;
for(const mode of ['webgl','canvas']){
 for(const dir of dirs)for(const d of [150,285]){
  const key=mode+'/lux-R-'+dir+'-'+d,r=map.get(key);
  assert.ok(r?.pass&&r.hit&&r.paintFrames>0&&r.warningFrames>0&&!r.errors?.length,key);
  assert.ok(r.cursorError<2&&r.previewError<2&&r.warningError<2&&r.anchorError<3,key);
  max=Math.max(max,r.cursorError);count++;
 }
 for(const dir of ['right','down','left','up'])for(const skill of ['Q','R']){
  const key=mode+'/malphite-'+skill+'-'+dir+'-'+(skill==='Q'?210:225),r=map.get(key);
  assert.ok(r?.pass&&r.hit&&!r.errors?.length,key);
  if(skill==='Q')assert.ok(Math.abs(r.speed-650)<2&&r.height===40&&r.anchorError<4&&r.nativeFrames>1,key);
  else assert.ok(r.impactError<5&&r.landingPose&&r.dashFrames>2&&r.wakeFrames>0&&r.wakeError<.01&&r.rockFrames>=50&&r.knockup,key);
  count++;
 }
}
console.log(count+'/'+count+' required real cases, max cursor error='+max.toFixed(6));
