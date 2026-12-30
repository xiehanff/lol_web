// Read-only geometry trace installed only in a disposable frozen checkout.
// Captures the actual Canvas paint calls after coordinate transforms, not a
// reimplementation of the line helper or a simulated effect.
import assert from 'node:assert/strict';
import {access,readFile,realpath,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=await realpath(process.argv[2]??'.');
assert.notEqual(root,await realpath(new URL('../../',import.meta.url)),'refusing live checkout');
assert.equal(await access(resolve(root,'.git')).then(()=>true,()=>false),false,'expected disposable copy without .git');
const effects=resolve(root,'client/src/renderEffects.ts'),actors=resolve(root,'client/src/renderActors.ts');
const source=await readFile(effects,'utf8'),marker='  const p=1-v.life/v.maxLife,alpha=1-p;';
assert.equal(source.split(marker).length,2,'instant painter changed; update QA trace');
assert.ok(!source.includes('__instantTrace'),'already instrumented');
const endMarker='    ctx.beginPath();ctx.arc(v.x,v.y,v.radius*(.25+p*.75),0,Math.PI*2);ctx.stroke();\n  }\n  ctx.restore();';
assert.equal(source.split(endMarker).length,2,'instant painter return changed; update QA trace');
const trace=`  const instantQA=window as any;
  let instantRecord:any;
  if(instantQA.__instantTrace&&['pantheon_q','swain_q','swain_r_q'].includes(v.visual??'')){
    const real=ctx,inv=real.getTransform().inverse(),operations:any[]=[];
    const point=(x:number,y:number)=>{const p=inv.transformPoint(real.getTransform().transformPoint({x,y}));return{x:p.x,y:p.y};};
    ctx=new Proxy(real,{get(target,key){
      const value=Reflect.get(target,key,target);
      if(typeof value!=='function')return value;
      return (...args:any[])=>{
        if(key==='beginPath'||key==='stroke')operations.push({kind:key});
        if(key==='moveTo'||key==='lineTo')operations.push({kind:key,point:point(args[0],args[1])});
        if(key==='fillRect'&&args[2]>0&&args[3]>0)operations.push({kind:key,start:point(args[0],args[1]+args[3]/2),end:point(args[0]+args[2],args[1]+args[3]/2)});
        return value.apply(target,args);
      };
    },set(target,key,value){return Reflect.set(target,key,value,target);}});
    // Commit only after the entire painter completes. A native collection
    // that falls back after an unsupported call must not count as paint.
    instantRecord={time:performance.now(),event:{visual:v.visual,x:v.x,y:v.y,x2:v.x2,y2:v.y2,angle:v.angle,life:v.life,radius:v.radius},operations};
  }
`;
const effectsNext=source.replace(marker,trace+marker).replace(endMarker,endMarker+"\n  if(instantRecord){instantQA.__instantTrace.push(instantRecord);if(instantQA.__instantTrace.length>6000)instantQA.__instantTrace.shift();}");
const actorSource=await readFile(actors,'utf8'),actorMarker='    ctx.save();\n\n    drawAnnieReadyAura';
assert.equal(actorSource.split(actorMarker).length,2);
const actorsNext=actorSource.replace(actorMarker,`    const poseQA=window as any;
    if(poseQA.__poseTrace&&isMe&&['pantheon','swain'].includes(p.championId)){
      poseQA.__poseTrace.push({time:performance.now(),pose:frame,direction:spriteDirection,active:!!p.skills.R.active,anim:p.anim,x:ip.x,y:ip.y,width:sprite.width/density,col:sprite.source?sprite.source.x/sprite.source.size:null});
      if(poseQA.__poseTrace.length>6000)poseQA.__poseTrace.shift();
    }
`+actorMarker);
const fx=resolve(root,'client/src/fx/fxSystem.ts'),fxSource=await readFile(fx,'utf8');
const emitMarker="      if(!baked||e.kind==='hero_line'||e.kind==='malphite_r_impact'||e.visual==='malphite_q_hit')for(const emission of impactBurst(e))this.emit(emission,bounds);";
assert.equal(fxSource.split(emitMarker).length,2,'native emission branch changed; update QA trace');
assert.ok(!fxSource.includes('__nativeQTrace'),'already instrumented');
const fxNext=fxSource.replace(emitMarker,`      if(!baked||e.kind==='hero_line'||e.kind==='malphite_r_impact'||e.visual==='malphite_q_hit')for(const emission of impactBurst(e)){
        const nativeQ=window as any;
        if(nativeQ.__nativeQTrace&&e.visual==='pantheon_q')nativeQ.__nativeQTrace.push({event:e,emission});
        this.emit(emission,bounds);
      }`);
await Promise.all([writeFile(effects,effectsNext),writeFile(actors,actorsNext),writeFile(fx,fxNext)]);
console.log('Instrumented actual paint, actor poses and native particle emission:',root);
