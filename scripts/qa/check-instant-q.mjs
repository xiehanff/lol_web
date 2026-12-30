// Fails closed: an event-coordinate-only screenshot is not acceptable.
// Require real transformed paint calls, real correct atlas pose, four
// directions and both rendering backends for every applicable Q variant.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const reports=process.argv.slice(2).flatMap(path=>JSON.parse(readFileSync(path,'utf8')));
const variants=['pantheonTap','pantheonThrow','swain','swainR'],dirs=['right','down','left','up'],modes=['webgl','canvas'];
for(const variant of variants)for(const dir of dirs)for(const mode of modes){
 const r=reports.find(x=>x.variant===variant&&x.dir===dir&&x.mode===mode);
 assert.ok(r,`Missing real scene ${variant}/${dir}/${mode}`);
 assert.ok(r.matchingPoseFrames>0&&r.paintFrames>=3&&r.capture>=3);
 assert.ok(r.maxStartError<=1&&r.maxEndError<=1&&r.errors.length===0&&r.closed===0);
 if(variant!=='pantheonThrow'){
  assert.equal(r.paintedRays,r.bolts);assert.ok(r.centerAngleError<.02&&r.fanAngleError<.02);
 }
 if(variant.startsWith('swain'))assert.ok(r.maxPaintDeviation<=9);
 if(variant==='pantheonTap')assert.ok(r.nativeCount>=5&&r.nativeError<=1);
 assert.equal(r.bolts,variant.startsWith('swain')?5:1);
}
console.log('32/32 required real instantaneous/throw cases verified');
