import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanPolygon,intersectPolygon,isConvexPolygon} from '../src/paintPolygon';

const rect=(l:number,t:number,r:number,b:number)=>[{x:l,y:t},{x:r,y:t},{x:r,y:b},{x:l,y:b}];
const area=(p:readonly {x:number;y:number}[])=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.y-a.y*b.x;},0)/2);

test('full-circle closing point and repeated corners are removed',()=>{
  const p=rect(0,0,10,10);
  assert.deepEqual(cleanPolygon([p[0],p[0],...p.slice(1),p[0]]),p);
  assert.ok(isConvexPolygon(p));
});
test('clipping is independent of clockwise or counterclockwise ordering',()=>{
  const source=rect(0,0,10,10),clip=rect(5,5,15,15);
  for(const polygon of [clip,clip.slice().reverse()]){
    const cut=intersectPolygon(source,polygon);
    assert.equal(area(cut),25);
    assert.ok(cut.every(p=>p.x>=5&&p.y>=5&&p.x<=10&&p.y<=10));
  }
});
test('nested mask stays bounded; disjoint region emits no pixels',()=>{
  const large=rect(0,0,10,10),small=rect(2,3,4,7);
  assert.equal(area(intersectPolygon(small,large)),8);
  assert.equal(intersectPolygon(large,rect(20,20,30,30)).length,0);
});
test('concave clip is deliberately rejected rather than rendering wrong geometry',()=>{
  assert.equal(isConvexPolygon([{x:0,y:0},{x:10,y:0},{x:5,y:4},{x:10,y:10},{x:0,y:10}]),false);
});
