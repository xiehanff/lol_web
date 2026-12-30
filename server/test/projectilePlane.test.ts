import test from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {abilitySnapshot,launchLine,updateAbilityRuntime} from '../src/heroRuntime.js';
import {projectileEnds} from '../src/projectileTimeline.js';
import {freeProjectileRay,PROJECTILE_HEIGHT} from '../src/projectilePlane.js';
function join(room:GameRoom,team:'blue'|'red'){
 const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
 room.handleMessage(id,JSON.stringify({type:'join',username:id,championId:'lux',team}));
 const p=room.players.get(id)!;p.x=3400;p.y=580;return p;
}
test('a close pointer commits a single authority ray: beyond-pointer hit remains on the center ray, not an offset muzzle ray',()=>{
 const room=new GameRoom(),p=join(room,'blue'),onRay=join(room,'red'),offRay=join(room,'red');
 const angle=-Math.PI/2,aim=70,range=300;
 const ray=freeProjectileRay(p,'lux_q',angle,aim,range)!;
 onRay.x=ray.x+ray.dx*160;onRay.y=ray.y+ray.dy*160;
 offRay.x=p.x+80;offRay.y=onRay.y;
 // Move the second target farther off the actual ray while keeping the same forward distance.
 onRay.x=ray.x+ray.dx*255;onRay.y=ray.y+ray.dy*255;offRay.y=onRay.y;
 const hits:string[]=[];
 launchLine(room,p,{tx:p.x,ty:p.y-aim,range,radius:5,speed:1000,visual:'lux_q',onHit(t){hits.push(t.id);}});
 const initial=abilitySnapshot(room,'blue').projectiles[0];
 assert.equal(initial.visualHeight,PROJECTILE_HEIGHT);
 assert.equal(initial.x,p.x);assert.equal(initial.y,p.y);
 assert.ok(Math.abs((p.x-initial.x)*initial.vy-(p.y-aim-initial.y)*initial.vx)<1e-6);
 for(let i=0;i<20;i++){
  updateAbilityRuntime(room,.02);
  const shot=abilitySnapshot(room,'blue').projectiles[0];
  if(shot)assert.ok(Math.abs((shot.x-initial.x)*initial.vy-(shot.y-initial.y)*initial.vx)<1e-5);
 }
 assert.deepEqual(hits,[onRay.id]);
 const end=projectileEnds(room)[0];assert.ok(end);assert.equal(end.visualHeight,PROJECTILE_HEIGHT);
 assert.ok(Math.abs(Math.hypot(end.x-p.x,end.y-p.y)-range)<1e-7);
});
test('huge aim distances remain finite; near weapon clicks never reverse',()=>{
 for(const d of [Infinity,1e308,0,1,20])for(const angle of [0,Math.PI/2,-Math.PI/2,Math.PI]){
  const ray=freeProjectileRay({x:1000,y:580},'leona_e',angle,d,448.5)!;
  assert.ok([ray.dx,ray.dy,ray.length].every(Number.isFinite));
  assert.ok(ray.dx*Math.cos(angle)+ray.dy*Math.sin(angle)>0);
 }
});
