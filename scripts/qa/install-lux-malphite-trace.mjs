// Read-only native render traces. Install only in a frozen, disposable checkout.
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
await insert('renderEffects.ts','  const p=1-v.life/v.maxLife,alpha=1-p;',`  const qa=window as any;
  if(qa.__beamPaint&&v.visual==='lux_r'){
    const real=ctx,inv=real.getTransform().inverse(),ops:any[]=[];
    const point=(x:number,y:number)=>{const p=inv.transformPoint(real.getTransform().transformPoint({x,y}));return{x:p.x,y:p.y};};
    ctx=new Proxy(real,{get(target,key){
      const value=Reflect.get(target,key,target);
      if(typeof value!=='function')return value;
      return (...args:any[])=>{
        if(key==='moveTo'||key==='lineTo')ops.push({kind:key,point:point(args[0],args[1])});
        return value.apply(target,args);
      };
    },set(target,key,value){return Reflect.set(target,key,value,target);}});
    qa.__beamPaint.push({time:performance.now(),event:{...v},ops});if(qa.__beamPaint.length>500)qa.__beamPaint.shift();
  }
  const p=1-v.life/v.maxLife,alpha=1-p;`);
await insert('luxV2Indicators.ts',"  const color=skill==='W'?",`  const qa=window as any;
  if(qa.__beamAim&&skill==='R')qa.__beamAim.push({x,y,angle,len,half,time:performance.now()});
  const color=skill==='W'?`);
await insert('renderActors.ts','    const spriteX=ip.x-spriteW/2+',`    const qa=window as any;
    if(qa.__heroPaint&&isMe&&['lux','malphite'].includes(p.championId)){
      qa.__heroPaint.push({time:performance.now(),x:ip.x,y:ip.y,z:ip.z,pose:frame,direction:spriteDirection,width:spriteW,anim:p.anim,dash:p.dashKind,col:sprite.source?sprite.source.x/sprite.source.size:null});
      if(qa.__heroPaint.length>1000)qa.__heroPaint.shift();
    }
    const spriteX=ip.x-spriteW/2+`);
await insert('renderFrame.ts','    owner.fx.update(dt,view,',`    const qa=window as any;
    if(qa.__battleFrames){
      qa.__battleFrames.push({tick:snapshot.tick,time:performance.now(),zoom:owner.zoom,originX,originY,pointer,me:me?{x:me.x,y:me.y}:null,projectiles:displayedProjectiles.filter(p=>p.ownerId===me?.id),vfx:owner.activeVfx.filter(v=>v.visual==='lux_r'||v.kind==='malphite_r_impact')});
      if(qa.__battleFrames.length>1000)qa.__battleFrames.shift();
    }
    owner.fx.update(dt,view,`);
console.log('Installed actual Lux line and Malphite scene traces');

await insert('malphiteV2Effects.ts','  ctx.save();ctx.translate(ip.x,ip.y-39-ip.z);ctx.rotate(angle);',`  const qa=window as any,inv=ctx.getTransform().inverse();
  ctx.save();ctx.translate(ip.x,ip.y-39-ip.z);ctx.rotate(angle);
  if(qa.__rockWake){const a=inv.transformPoint(ctx.getTransform().transformPoint({x:0,y:0}));qa.__rockWake.push({x:a.x,y:a.y,body:{...ip},angle,time:performance.now()});}`);
