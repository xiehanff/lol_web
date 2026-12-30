// Applies only to a private frozen QA checkout. Hooks the native Phaser Image
// renderer, not a second test renderer or a prediction of what should be drawn.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]??'');
assert.ok(root.startsWith('/tmp/')||root.startsWith('/private/tmp/'),'frozen QA only');
const file=resolve(root,'client/src/fx/pixelEffectLayer.ts');
let s=readFileSync(file,'utf8');
const marker='return{node,cue,age:0,frame:null};';
assert.ok(s.includes(marker));
s=s.replace(marker,`const qa=node as any;
    if(!qa.__pixelHook){
      qa.__pixelHook=true;
      for(const method of ['renderCanvas','renderWebGL']){
        const old=qa[method];qa[method]=function(...args:any[]){
          const result=old.apply(this,args);
          const w=window as any, list=w.__pixelTrace;
          if(list&&this.visible&&this.texture.key===KEY){
            list.push({frame:this.frame.name,x:this.x,y:this.y,originX:this.originX,originY:this.originY,
              displayWidth:this.displayWidth,displayHeight:this.displayHeight,rotation:this.rotation,
              cue:qa.__pixelCue,projectile:w.__pixelProjectiles?.find((p:any)=>Math.hypot(p.x-this.x,p.y-this.y)<.001),method,at:performance.now()});
            if(list.length>8000)list.shift();
          }
          return result;
        };
      }
    }
    return{node,cue,age:0,frame:null};`);
s=s.replace('return true;\n  }\n  private burst','(s.node as any).__pixelCue={...c};return true;\n  }\n  private burst');
writeFileSync(file,s);
const frame=resolve(root,'client/src/renderFrame.ts');
let r=readFileSync(frame,'utf8');const needle='owner.fx.update(dt,view,';
assert.ok(r.includes(needle));
r=r.replace(needle,`const qc=window as any;if(qc.__pixelTrace){
      const me=owner.getLocalPlayer();
      if(me)qc.__pixelView={playerX:me.x,playerY:me.y,originX:view.left,originY:view.top,zoom:owner.cameraZoom};
      qc.__pixelProjectiles=displayedProjectiles.map(p=>({id:p.id,visual:p.visual,x:p.x,y:p.y,vx:p.vx,vy:p.vy}));
    }
    owner.fx.update(dt,view,`);
 // Camera is already recorded via the actual viewport; get the zoom from its span.
r=r.replace('zoom:owner.cameraZoom','zoom:window.innerWidth/(view.right-view.left)');
writeFileSync(frame,r);
