// Only install into a disposable checkout: report real render coordinates.
import assert from 'node:assert/strict';
import {access,readFile,realpath,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=await realpath(process.argv[2]??'.');
assert.ok(root.startsWith('/tmp/')||root.startsWith('/private/tmp/'));
assert.equal(await access(resolve(root,'.git')).then(()=>true,()=>false),false);
async function insert(file,marker,replacement){
 const path=resolve(root,'client/src',file),s=await readFile(path,'utf8');
 assert.equal(s.split(marker).length,2,'missing QA marker '+file);
 await writeFile(path,s.replace(marker,replacement));
}
await insert('renderFrame.ts','    owner.fx.update(dt,view,',`    const qa=window as any;
    if(qa.__battleFrames){
      qa.__battleFrames.push({tick:snapshot.tick,time:performance.now(),zoom:owner.zoom,originX,originY,pointer,me:me?{x:me.x,y:me.y}:null,projectiles:displayedProjectiles.filter(p=>p.ownerId===me?.id)});
      if(qa.__battleFrames.length>1000)qa.__battleFrames.shift();
    }
    owner.fx.update(dt,view,`);
await insert('renderActors.ts','    const spriteX=ip.x-spriteW/2+',`    const qa=window as any;
    if(qa.__heroPaint&&isMe&&p.championId==='braum'){
      qa.__heroPaint.push({time:performance.now(),x:ip.x,y:ip.y,z:ip.z,pose:frame,direction:spriteDirection,width:spriteW,anim:p.anim,dash:p.dashKind,col:sprite.source?sprite.source.x/sprite.source.size:null});
      if(qa.__heroPaint.length>1000)qa.__heroPaint.shift();
    }
    const spriteX=ip.x-spriteW/2+`);
