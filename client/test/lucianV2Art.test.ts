import test from 'node:test';
import assert from 'node:assert/strict';
import {drawLucianV2Burst,drawLucianV2Projectile,lucianQVisualLine} from '../src/lucianV2Art';
import {muzzleAnchor} from '../src/projectileMuzzle';
import {fxTheme} from '../src/skillFxTheme';
import type {ActiveVfx} from '../src/renderer';
import type {SnapshotProjectile} from '../src/protocol';

function recorder(){
  const calls:{op:string,args:unknown[]}[]=[];
  const colors:string[]=[];
  const ctx=new Proxy({globalAlpha:1} as CanvasRenderingContext2D,{
    get(t,k){if(k in t)return Reflect.get(t,k);return(...args:unknown[])=>calls.push({op:String(k),args});},
    set(t,k,v){if(k==='fillStyle'||k==='strokeStyle')colors.push(String(v));return Reflect.set(t,k,v);},
  });
  return {ctx,calls,colors};
}
const line:ActiveVfx={kind:'hero_line',visual:'lucian_q',x:100,y:100,x2:515,y2:100,radius:14,color:'#fff',life:.2,maxLife:.35};
test('Lucian Q line starts at each authored cast muzzle and ends at torso height, without moving game geometry',()=>{
  for(const [dx,dy] of [[415,0],[-415,0],[0,415],[0,-415]]){
    const v={...line,x2:line.x+dx,y2:line.y+dy},copy={...v};
    const a=muzzleAnchor('lucian',dx,dy,'lucian_q',false,'lucian_q'),p=lucianQVisualLine(v)!;
    assert.deepEqual(p.start,{x:100+a.x,y:100+a.y});
    assert.ok(a.y< -40&&Math.abs(a.x)>=30);
    assert.deepEqual(p.end,{x:v.x2,y:v.y2-40});
    assert.deepEqual(v,copy);
    const r=recorder();assert.equal(drawLucianV2Burst(r.ctx,v,0),true);
    assert.deepEqual(r.calls.find(c=>c.op==='translate')?.args,[p.start.x,p.start.y]);
    assert.ok(r.colors.includes(fxTheme('lucian').core));
  }
  assert.equal(lucianQVisualLine({x:0,y:0,x2:0,y2:0}),undefined);
});
test('Lucian R draws a compact five-drop cyan rain, not a giant full-radius beam',()=>{
  const p:SnapshotProjectile={id:'proj_1',kind:'hero_skillshot',ownerId:'p',team:'blue',ownerColor:'#fff',visual:'lucian_r',x:0,y:0,vx:1550,vy:0,radius:23.8};
  const r=recorder(),before={...p};
  assert.equal(drawLucianV2Projectile(r.ctx,p,0),true);
  assert.deepEqual(p,before);
  assert.equal(r.calls.filter(c=>c.op==='closePath').length,5);
  assert.equal(r.calls.some(c=>c.op==='stroke'||c.op==='fillRect'),false);
  const coordinates=r.calls.filter(c=>['moveTo','lineTo'].includes(c.op)).flatMap(c=>c.args as number[]);
  assert.ok(coordinates.every(n=>Math.abs(n)<85));
  assert.ok(r.colors.includes('#36cbd0')&&r.colors.includes('#d8ffff'));
  assert.ok(!r.colors.includes('#f5d395'));
});

test('new R projectile starts at the muzzle without drawing its later wake behind the hero',()=>{
  const launch={tick:1,x:100,y:100,fromCaster:true,facing:0,distance:650,championId:'lucian' as const};
  const anchor=muzzleAnchor('lucian',1,0,'proj_1',true,'lucian_r');
  const p:SnapshotProjectile={id:'proj_1',kind:'hero_skillshot',ownerId:'p',team:'blue',ownerColor:'#fff',visual:'lucian_r',x:launch.x+anchor.x,y:launch.y+anchor.y,vx:1550,vy:0,radius:23.8,launch};
  const r=recorder();assert.ok(drawLucianV2Projectile(r.ctx,p,0));assert.equal(r.calls.filter(c=>c.op==='closePath').length,1);
});