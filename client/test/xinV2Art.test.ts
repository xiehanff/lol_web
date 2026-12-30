import assert from 'node:assert/strict';
import test from 'node:test';
import {isXinImpact,xinBurst} from '../src/fx/fxPresets.ts';
import type {VfxEvent} from '../src/protocol.ts';
import {validHeroV2Manifest,heroV2Column} from '../src/heroV2Manifest.ts';
import manifest from '../src/heroV2Manifests/xinzhao.json' with {type:'json'};

test('Xin V2 particles never prefire the delayed thrust and remain within authority line',()=>{
  const e:VfxEvent={kind:'hero_line',visual:'xinzhao_w',x:10,y:20,x2:340,y2:20,radius:15,color:'#eee',telegraph:true};
  assert.equal(isXinImpact(e),false);assert.deepEqual(xinBurst(e),[]);
  const burst=xinBurst({...e,telegraph:false});assert.equal(burst.length,5);
  assert.ok(burst.every(p=>p.x>=10&&p.x<=340&&p.y===-20));
});
test('Xin distinct V2 walk frames and second thrust map to separate drawings',()=>{
  assert.ok(validHeroV2Manifest(manifest as never));
  assert.notEqual(heroV2Column(manifest as never,'castW'),heroV2Column(manifest as never,'castWThrust'));
});

test('Xin second thrust paints from actual authored spear and preserves the authority direction',async()=>{
  const {xinThrustAnchor,drawXinV2Burst}=await import('../src/xinV2Effects.ts');
  for(const angle of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    const calls:Array<[PropertyKey,...unknown[]]>=[];
    const ctx=new Proxy({} as CanvasRenderingContext2D,{
      get(_target,key){return (...args:unknown[])=>{
        calls.push([key,...args]);
        if(key==='createLinearGradient')return {addColorStop(){}};
      };},
    });
    const o={x:500,y:600},target={x2:o.x+Math.cos(angle)*330,y2:o.y+Math.sin(angle)*330};
    assert.equal(drawXinV2Burst(ctx,{...o,...target,kind:'hero_line',visual:'xinzhao_w',radius:15},.2),true);
    const tip=xinThrustAnchor(angle);
    const lead=Math.max(0,Math.min(329,tip.x*Math.cos(angle)+(tip.y+40)*Math.sin(angle)));
    const translations=calls.filter(c=>c[0]==='translate');
    assert.deepEqual(translations[0],['translate',o.x,o.y]);
    const [,x,y]=translations[1] as [string,number,number];
    assert.ok(Math.abs(x*Math.sin(angle)-(y+40)*Math.cos(angle))<1e-6);
    assert.ok(Math.abs(Number(calls.find(c=>c[0]==='rotate')?.[1])-angle)<.01);
    assert.deepEqual(calls.find(c=>c[0]==='moveTo'),['moveTo',0,0]);
    assert.equal(calls.some(c=>c[0]==='fillRect'),false);
  }
});
