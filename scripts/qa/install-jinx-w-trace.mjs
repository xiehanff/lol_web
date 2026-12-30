// Actual actor/guide painter diagnostics, only in a disposable QA checkout.
import assert from 'node:assert/strict';
import {access,readFile,realpath,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=await realpath(process.argv[2]??'.');
assert.notEqual(root,await realpath(new URL('../../',import.meta.url)),'refusing live checkout');
assert.equal(await access(resolve(root,'.git')).then(()=>true,()=>false),false,'expected disposable copy without .git');
async function patch(path,needle,insert){
 const file=resolve(root,path),source=await readFile(file,'utf8');
 assert.equal(source.split(needle).length,2,'QA painter changed');
 await writeFile(file,source.replace(needle,insert+needle));
}
await patch('client/src/jinxWArt.ts','  const points=segment.points;', '  if((window as any).__jinxGuides)(window as any).__jinxGuides.push({time:performance.now(),start:segment.start,end:segment.end,remaining:w.activeTimer});\n');
await patch('client/src/renderActors.ts','    if(p.dashKind&&!spin&&!rapidFire)drawDashSprite', "    if((window as any).__jinxActors&&p.championId==='jinx'&&!p.trainingDummy)(window as any).__jinxActors.push({time:performance.now(),frame,spriteDirection,spriteX,spriteY,spriteW,spriteH,ip:{x:ip.x,y:ip.y},anim:p.anim,tick:owner.snapshot?.tick,aimAngle:p.skills.W.aimAngle});\n");
