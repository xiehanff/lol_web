import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import {GameRoom} from '../src/gameRoom.js';
import {DT} from '../src/constants.js';
import {executeCast} from '../src/skills.js';
import {abilitySnapshot} from '../src/heroRuntime.js';
import {applyDamage} from '../src/combat.js';
import config from '../src/config/syndra.json' with {type:'json'};

function fixture(distance=350,offset=0){
  const room=new GameRoom();
  const join=(championId:string,team:'blue'|'red',x:number,y:number)=>{
    const id=room.handleConnect({readyState:1,send(){}} as unknown as WebSocket);
    room.handleMessage(id,JSON.stringify({type:'join',username:championId,championId,team}));
    const p=room.players.get(id)!;p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};p.mp=1000;return p;
  };
  const p=join('syndra','blue',2800,550),t=join('vayne','red',2800+distance,550+offset);
  const step=(s:number)=>{for(let i=0;i<Math.ceil(s/DT);i++)room.step(DT);};
  const shots=()=>abilitySnapshot(room,'blue').projectiles.filter(s=>s.visual==='syndra_e_sphere');
  const spheres=()=>abilitySnapshot(room,'blue').zones.filter(z=>z.visual==='syndra_sphere');
  const q=(x=2980,y=550)=>executeCast(room,p,'Q',x,y);
  const e=(x=3000,y=550)=>executeCast(room,p,'E',x,y);
  return {room,p,t,step,shots,spheres,q,e};
}
test('fast Q→E reserves pending sphere and stuns only when real flying sphere hits',()=>{
  const {t,step,shots,spheres,q,e}=fixture();
  const hp=t.hp;assert.ok(q());step(.05);assert.ok(e());
  assert.equal(shots().length,0,'no phantom shot before Q materializes');
  assert.equal(t.ccHardType,null);
  step(.26);assert.equal(shots().length,0);
  step(.12);assert.equal(shots().length,1);assert.equal(spheres().length,0);
  assert.ok(shots()[0].vx>0);assert.ok(Math.abs(shots()[0].vy)<.1);
  step(.28);assert.equal(t.ccHardType,'stun');assert.ok(t.ccHardRemaining>0);assert.ok(t.hp<hp);
  step(.4);assert.equal(spheres().length,1,'pushed sphere returns at real endpoint');
});
test('fast Q→E still uses the E cast direction after caster moves',()=>{
  const {p,t,step,q,e,shots}=fixture();
  assert.ok(q());step(.05);assert.ok(e());p.y+=110;p.x+=25;
  step(.40);assert.equal(shots().length,1);assert.ok(Math.abs(shots()[0].vy)<.001);
  step(.25);assert.equal(t.ccHardType,'stun');
});
for(const c of [
 {name:'out of push range',x:3160,y:550,dist:450,off:0},
 {name:'outside cast cone',x:2900,y:750,dist:350,off:0},
] as const)test('pending Q '+c.name+' cannot be pushed',()=>{
  const {t,step,q,e,shots,spheres}=fixture(c.dist,c.off);
  assert.ok(q(c.x,c.y));step(.05);assert.ok(e());step(.5);
  assert.equal(shots().length,0);assert.equal(spheres().length,1);assert.notEqual(t.ccHardType,'stun');
});
test('fast QE near miss has no stun even when the shot is visible',()=>{
  const {t,step,q,e,shots}=fixture(350,95);assert.ok(q());step(.05);assert.ok(e());
  step(.42);assert.equal(shots().length,1);step(.4);assert.notEqual(t.ccHardType,'stun');
});
test('E before Q cannot retroactively push a future sphere',()=>{
  const {t,step,q,e,shots,spheres}=fixture();assert.ok(e());step(.05);assert.ok(q());step(.5);
  assert.equal(shots().length,0);assert.equal(spheres().length,1);assert.notEqual(t.ccHardType,'stun');
});
test('direct E knockback plus reserved Q sphere does not deal E damage twice',()=>{
  const {p,t,step,q,e}=fixture(200);p.aaCooldown=999;assert.ok(q(2940));step(.05);assert.ok(e());assert.equal(t.ccHardType,'knockback');
  const hp=t.hp;step(.65);assert.equal(t.ccHardType,'stun');assert.ok(t.hp>=hp-.01,'E damage repeated');
});
test('death before pending sphere resolves cannot launch a stale QE',()=>{
  const {room,p,t,step,q,e,shots,spheres}=fixture();
  assert.ok(q());step(.05);assert.ok(e());applyDamage(room,t,p,99999,'true','skill');
  assert.equal(p.alive,false);step(.8);assert.equal(shots().length,0);assert.equal(spheres().length,0);
});
test('one E reserves multiple existing/pending balls but only damages a target once',()=>{
  const {p,t,step,q,e,shots}=fixture();
  assert.ok(q(2920));p.cooldowns.Q=0;assert.ok(q(2980));step(.05);assert.ok(e());step(.42);
  assert.equal(shots().length,2);const before=t.hp;step(.13);assert.equal(t.ccHardType,'stun');const after=t.hp;
  assert.ok(after<before);step(.13);assert.ok(t.hp>=after-.01,'second ball duplicated E damage');
  assert.ok(t.ccHardRemaining<=config.skills.E.params.stunDuration);
});

test('Syndra E reaches the extended cast boundary, preserving Q range and ball travel',()=>{
  const range=config.skills.E.params.range;
  assert.equal(range,324);
  assert.equal(config.skills.E.params.sphereRange,278);
  const {room,p,t,q,e,step,shots}=fixture(430);
  assert.equal(room.buildSkillState(p,'E').geometry?.range,range);
  assert.equal(room.buildSkillState(p,'Q').geometry?.range,370);
  assert.ok(q(p.x+range,p.y));step(.05);assert.ok(e());step(.43);
  assert.equal(shots().length,1);step(.2);assert.equal(t.ccHardType,'stun');
});
test('Syndra direct E reaches its cast edge without hitting targets beyond their radius',()=>{
  const range=config.skills.E.params.range;
  for(const extra of [0,40]){
    const {t,e}=fixture(range+extra);
    assert.ok(e());
    assert.equal(t.ccHardType,extra===0?'knockback':null);
  }
});
