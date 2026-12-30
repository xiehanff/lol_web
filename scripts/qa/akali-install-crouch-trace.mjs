// Attach read-only paint and pose probes ONLY to a frozen QA checkout.
import assert from 'node:assert/strict';
import {access,readFile,realpath,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const root=await realpath(process.argv[2]??'.');
assert.notEqual(root,await realpath(new URL('../../',import.meta.url)),'refusing live checkout');
assert.equal(await access(resolve(root,'.git')).then(()=>true,()=>false),false,'expected frozen copy');
execFileSync(process.execPath,[new URL('install-aim-trace.mjs',import.meta.url).pathname,root],{stdio:'inherit'});
async function insert(file,marker,trace){
 const path=resolve(root,'client/src',file),text=await readFile(path,'utf8');
 assert.equal(text.split(marker).length,2);await writeFile(path,text.replace(marker,trace+marker));
}
await insert("renderActors.ts","    ctx.save();\n\n    drawAnnieReadyAura",`    const qa=window as any;
    if(qa.__akaliPose&&isMe&&p.championId==='akali'){
      qa.__akaliPose.push({time:performance.now(),pose:frame,direction:spriteDirection,passive:empowered,anim:p.anim,x:ip.x,y:ip.y,width:sprite.width/density,col:sprite.source?sprite.source.x/sprite.source.size:null});
      if(qa.__akaliPose.length>3000)qa.__akaliPose.shift();
    }
`);
await insert("renderEffects.ts","  const p=1-v.life/v.maxLife,alpha=1-p;",`  const qa=window as any;
  if(qa.__akaliFx&&v.visual==='akali_q'){
    const real=ctx,inv=real.getTransform().inverse(),operations:any[]=[];
    const point=(x:number,y:number)=>{const p=inv.transformPoint(real.getTransform().transformPoint({x,y}));return{x:p.x,y:p.y};};
    ctx=new Proxy(real,{get(target,key){
      const value=Reflect.get(target,key,target);
      if(typeof value!=='function')return value;
      return (...args:any[])=>{
        if(key==='moveTo'||key==='lineTo'||key==='arc')operations.push({kind:key,point:point(args[0],args[1]),args});
        return value.apply(target,args);
      };
    },set(target,key,value){return Reflect.set(target,key,value,target);}});
    qa.__akaliFx.push({time:performance.now(),event:{visual:v.visual,x:v.x,y:v.y,angle:v.angle,radius:v.radius},operations});
    if(qa.__akaliFx.length>2000)qa.__akaliFx.shift();
  }
`);
