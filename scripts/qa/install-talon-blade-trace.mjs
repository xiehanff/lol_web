// Frozen-copy-only instrumentation of actual authored texture rendering.
import assert from 'node:assert/strict';
import {access,readFile,realpath,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=await realpath(process.argv[2]??'.');
assert.match(root,/^\/(private\/)?tmp\//);
assert.equal(await access(resolve(root,'.git')).then(()=>true,()=>false),false);
async function insert(file,marker,replacement){
  const path=resolve(root,'client/src',file),source=await readFile(path,'utf8');
  assert.equal(source.split(marker).length,2,'missing marker '+file);
  await writeFile(path,source.replace(marker,replacement));
}
await insert('fx/talonBladeLayer.ts',
  '    this.ensureReady();if(!this.ready)return;',
  `    const qa=(window as any).__talonBladeQA;
    if(qa){
      qa.current={time:performance.now(),spinClock:this.spinClock,moving:projectiles.filter(p=>p.visual?.startsWith('talon_')).map(p=>({...p})),
        parked:zones.filter(z=>z.visual==='talon_w_blade'||z.visual==='talon_r_blade').map(z=>({...z})),draws:[]};
      qa.frames.push(qa.current);if(qa.frames.length>1800)qa.frames.shift();
    }
    if(new URLSearchParams(location.search).get('bladeFallback')==='1')return;
    this.ensureReady();if(!this.ready)return;`);
await insert('fx/talonBladeLayer.ts',
  '      .setDisplaySize(pose.size,pose.size).setAlpha(1).setVisible(true);',
  `      .setDisplaySize(pose.size,pose.size).setAlpha(1).setVisible(true);
    const qa=(window as any).__talonBladeQA;
    if(qa?.current)qa.current.draws.push({id,frame:slot.node.frame.name,x:slot.node.x,y:slot.node.y,angle:slot.node.rotation,
      size:slot.node.displayWidth,visible:slot.node.visible,texture:slot.node.texture.key,native:true});`);
await insert('talonEffects.ts',
  '  ctx.restore();return true;',
  `  const qa=(window as any).__talonBladeQA;
  if(qa?.current)qa.current.draws.push({...pose,visible:true,texture:art.src,native:false});
  ctx.restore();return true;`);
await insert('renderFrame.ts',
  '    const pointer=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);',
  `    const pointer=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);
    const bladeQA=(window as any).__talonBladeQA;
    if(bladeQA&&me?.championId==='talon'){
      const ip=owner.interp.get(me.id)??me;
      bladeQA.camera={x:ip.x,y:ip.y,originX,originY,zoom:owner.zoom,tick:snapshot.tick,playbackTick:owner.positionInterpolator.playbackTick};
    }`);
console.log('Talon authored native/Canvas blade probes installed:',root);
