// Read-only browser diagnostics for the frozen Talon acceptance candidate.
// Never instrument the live checkout or manufacture authority state.
import assert from 'node:assert/strict';
import {access,readFile,realpath,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=await realpath(process.argv[2]??'.');
assert.match(root,/^\/(private\/)?tmp\//,'frozen QA copy only');
assert.notEqual(root,await realpath(new URL('../../',import.meta.url)));
assert.equal(await access(resolve(root,'.git')).then(()=>true,()=>false),false);
const edits=[];
async function add(file,marker,replace){
 const path=resolve(root,'client/src',file),source=await readFile(path,'utf8');
 assert.equal(source.split(marker).length,2,'painter changed: '+file);
 assert.ok(!source.includes('__talonQA'),'already instrumented: '+file);
 edits.push([path,source.replace(marker,replace)]);
}
await add('renderFrame.ts',
 '    const pointer=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);',
 `    const pointer=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);
    const talonQA=(window as any).__talonQA;
    if(talonQA&&me?.championId==='talon'){
      const ip=owner.interp.get(me.id)??me;
      talonQA.camera={tick:snapshot.tick,x:ip.x,y:ip.y,originX,originY,zoom:owner.zoom};
    }`);
await add('renderActors.ts',
 '    else paintBattleSprite(ctx,sprite,spriteX,spriteY,spriteW,spriteH);',
 `    else paintBattleSprite(ctx,sprite,spriteX,spriteY,spriteW,spriteH);
    const talonQA=(window as any).__talonQA;
    if(talonQA&&isMe&&p.championId==='talon'){
      talonQA.poses.push({tick:owner.snapshot?.tick,time:performance.now(),x:ip.x,y:ip.y,pose:frame,direction:spriteDirection,
        anim:p.anim,source:sprite.source?{column:sprite.source.x/sprite.source.size,row:sprite.source.y/sprite.source.size}:null,
        spriteX,spriteY,spriteW,spriteH,alpha:ctx.globalAlpha});
      if(talonQA.poses.length>12000)talonQA.poses.shift();
    }`);
await add('renderProjectile.ts','  ctx.restore();\n}',`  ctx.restore();
  const talonQA=(window as any).__talonQA;
  if(talonQA&&pr.visual?.startsWith('talon_')){
    talonQA.projectiles.push({tick:owner.snapshot?.tick,time:performance.now(),id:pr.id,visual:pr.visual,x:pr.x,y:pr.y,vx:pr.vx,vy:pr.vy});
    if(talonQA.projectiles.length>30000)talonQA.projectiles.shift();
  }
}`);
// Record the status painter after its real call, not just a snapshot flag.
const actorEdit=edits.find(([p])=>p.endsWith('/renderActors.ts'));
const statusMarker='    drawCombatStatuses(ctx,p.statuses,baseX,baseY-46,owner.animClock);';
assert.equal(actorEdit[1].split(statusMarker).length,2);
actorEdit[1]=actorEdit[1].replace(statusMarker,statusMarker+`
    const statusQA=(window as any).__talonQA;
    if(statusQA&&p.statuses?.length)statusQA.statuses.push({tick:owner.snapshot?.tick,id:p.id,x:baseX,y:baseY-46,statuses:p.statuses});`);
await add('fx/talonBladeLayer.ts',
 '      .setDisplaySize(pose.size,pose.size).setAlpha(1).setVisible(true);',
 `      .setDisplaySize(pose.size,pose.size).setAlpha(1).setVisible(true);
    const node=slot.node as any;
    node.__talonBladeMeta={id,frame:pose.frame};
    if(!node.__talonBladeHook){
      node.__talonBladeHook=true;
      for(const method of ['renderCanvas','renderWebGL']){
        const original=node[method];
        node[method]=function(...args:any[]){
          const result=original.apply(this,args),qa=(window as any).__talonQA,meta=this.__talonBladeMeta;
          if(qa&&this.visible&&meta){
            const parked=meta.id.startsWith('z:'),[skill,phase]=String(meta.frame).split('-');
            const record={tick:qa.camera?.tick,time:performance.now(),id:meta.id.slice(2),
              frame:this.frame.name,visual:parked?'talon_'+skill+'_blade':'talon_'+skill+'_'+phase,
              x:this.x,y:this.y,rotation:this.rotation,width:this.displayWidth,height:this.displayHeight,method};
            qa.projectiles.push(record);
            if(qa.projectiles.length>30000)qa.projectiles.shift();
          }
          return result;
        };
      }
    }`);
await Promise.all(edits.map(([path,s])=>writeFile(path,s)));
console.log('Talon actual camera, actor sprite and completed projectile painter probes installed:',root);
