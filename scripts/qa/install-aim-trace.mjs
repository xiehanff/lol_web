// Instrument only a frozen disposable QA checkout, never the running game.
import assert from 'node:assert/strict';
import {access,readFile,realpath,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=await realpath(process.argv[2]??'.');
assert.notEqual(root,await realpath(new URL('../../',import.meta.url)),'refusing live checkout');
assert.equal(await access(resolve(root,'.git')).then(()=>true,()=>false),false,'expected disposable copy without .git');
const file=resolve(root,'client/src/renderFrame.ts'),source=await readFile(file,'utf8');
assert.ok(!source.includes('__aimTrace'),'already instrumented');
const boundary='    owner.fx.update(dt,view,';
assert.equal(source.split(boundary).length,2,'render frame entry changed; update QA trace');
const trace=`    // Frozen QA-only diagnostic: capture the actual rendered frame, not a fake player.
    const qa=window as any;
    if(qa.__aimTrace){
      const point=(p:{x:number;y:number})=>({x:(p.x+owner.renderOriginX)*owner.zoom,y:(p.y+owner.renderOriginY)*owner.zoom});
      qa.__aimTrace.push({tick:snapshot.tick,time:performance.now(),zoom:owner.zoom,pointer:point(pointer),mouse:{x:owner.mouseScreenX,y:owner.mouseScreenY},me:me?point(owner.interp.get(me.id)??me):null,beams:owner.activeVfx.filter(v=>v.visual==='lucian_q').map(v=>{const l=lucianQVisualLine(v);return l?{start:point(l.start),end:point(l.end),muzzle:point(l.muzzle)}:null;}),projectiles:displayedProjectiles.filter(p=>p.ownerId===me?.id).map(p=>({id:p.id,visual:p.visual,point:point(p),launch:p.launch,world:{x:p.x,y:p.y},velocity:{x:p.vx,y:p.vy}}))});
      if(qa.__aimTrace.length>500)qa.__aimTrace.shift();
    }
`;
await writeFile(file,"import {lucianQVisualLine} from './lucianV2Art';\n"+source.replace(boundary,trace+boundary));
console.log('Instrumented frozen QA copy:',root);
