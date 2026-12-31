// Install read-only actual painter traces ONLY into a disposable checkout.
// --life-fixture adds deterministic server combat damage/control to the
// isolated training restore button; never use it in the production game.
import assert from 'node:assert/strict';
import {access,readFile,realpath,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=await realpath(process.argv[2]);assert.ok(root.startsWith('/tmp/')||root.startsWith('/private/tmp/'));
assert.equal(await access(resolve(root,'.git')).then(()=>true,()=>false),false);
async function insert(file,marker,replacement){
 const path=resolve(root,file),s=await readFile(path,'utf8');assert.equal(s.split(marker).length,2,'QA marker '+file);
 await writeFile(path,s.replace(marker,replacement));
}
if(process.argv.includes('--life-fixture')){
 const file='server/src/training.ts';
 await insert(file,"import {computeStats} from './combatStats.js';","import {computeStats} from './combatStats.js';\nimport {applyCC,applyDamage} from './combat.js';\nconst qaYiLife=new WeakMap<object,number>();");
 await insert(file,"case 'dev_restore':if(p.alive){p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;}break;",`case 'dev_restore':{
   if(p.championId!=='masteryi'||!p.alive)break;
   const target=[...ctx.players.values()].find(t=>t.trainingDummy);
   if(!target)break;
   const phase=qaYiLife.get(p)??0;qaYiLife.set(p,phase+1);
   if(phase===0)applyCC(ctx,p,'stun',1.25,0,target.id);
   else applyDamage(ctx,target,p,p.hp+p.stats.maxHp+10000,'true','skill');
   break;
 }`);
}
const actors='client/src/renderActors.ts',s=await readFile(resolve(root,actors),'utf8');
if(!s.includes('__yiPaint')){
 const marker="    if(meditationLift)drawYiMeditationShell(ctx,'back',spriteX,spriteY,spriteW,spriteH,owner.animClock);";
 await insert(actors,marker,`    const qa=window as any;
    if(qa.__yiPaint&&isMe){
      qa.__yiPaint.push({time:performance.now(),pose:frame,direction:spriteDirection,groundX:ip.x,groundY:ip.y,spriteX,spriteY,spriteW,spriteH,lift:meditationLift,activeW:!!p.skills.W.active,activeR:!!p.skills.R.active,activeE:!!p.skills.E.active,col:'source' in sprite&&sprite.source?sprite.source.x/sprite.source.size:null,anim:p.anim});
      if(qa.__yiPaint.length>3000)qa.__yiPaint.shift();
    }
`+marker);
 await insert('client/src/renderFrame.ts','    owner.fx.update(dt,view,',"    const qa=window as any;if(qa.__yiCamera)qa.__yiCamera={zoom:owner.zoom,originX,originY,me:me?{x:me.x,y:me.y}:null};\n    owner.fx.update(dt,view,");
 const shell="  ctx.drawImage(shellTexture(layer),x+(spriteWidth-w)/2,y+(spriteHeight-h)/2,w,h);";
 await insert('client/src/yiMeditationArt.ts',shell,shell+"\n  const qa=window as any;if(qa.__yiShell){qa.__yiShell.push({time:performance.now(),layer,x,y,w,h});if(qa.__yiShell.length>3000)qa.__yiShell.shift();}");
 const glow="  ctx.drawImage(image,col*SIZE,row*SIZE,SIZE,SIZE,x,y,w,h);ctx.restore();";
 await insert('client/src/yiBladeGlow.ts',glow,glow+"\n  const qa=window as any;if(qa.__yiGlow)qa.__yiGlow.push({time:performance.now(),col,row,x,y});");
}
console.log('Yi QA trace prepared (private checkout only)');
