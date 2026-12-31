import {decodeTestFrame} from './snapshotWire.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WebSocket} from 'ws';
import type {ChampionId} from '../src/champions.js';
import type {PlayerEntity} from '../src/types.js';
import {GameRoom} from '../src/gameRoom.js';
import {computeStats} from '../src/combat.js';
import {DT,LANE_Y} from '../src/constants.js';
import {MALPHITE_P} from '../src/champions.js';
import blitzConfig from '../src/config/blitzcrank.json' with {type:'json'};

function makeRoom(){
  const room=new GameRoom();room.nextWaveTime=1e6;
  const frames:any[]=[];
  const join=(hero:ChampionId,team:'blue'|'red',x:number,y=LANE_Y)=>{
    const ws={readyState:1,send(raw:string){try{const v=decodeTestFrame(this,raw);if(v.type==='snapshot')frames.push(v);}catch{}}} as unknown as WebSocket;
    const id=room.handleConnect(ws);room.handleMessage(id,JSON.stringify({type:'join',username:hero,championId:hero,team}));
    const p=room.players.get(id)!;assert.equal(p.championId,hero);
    p.x=x;p.y=y;p.level=6;p.ranks={Q:1,W:1,E:1,R:1};computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
    return p;
  };
  const step=(seconds:number)=>{for(let i=0;i<Math.ceil(seconds/DT);i++)room.step(DT);};
  const attack=(a:PlayerEntity,b:PlayerEntity)=>room.handleMessage(a.id,JSON.stringify({type:'attack',targetId:b.id}));
  const stop=(p:PlayerEntity)=>room.handleMessage(p.id,JSON.stringify({type:'move',x:p.x,y:p.y}));
  const cast=(p:PlayerEntity,key:string,t:PlayerEntity)=>room.handleMessage(p.id,JSON.stringify({type:'cast',skill:key,targetX:t.x,targetY:t.y,targetId:t.id}));
  const visuals=()=>frames.flatMap(s=>s.effects??[]).map((e:any)=>e.visual??e.kind);
  return {room,frames,join,step,attack,stop,cast,visuals};
}

test('Blitz P low HP barrier triggers from actual opposing player auto attack',()=>{
  const {join,step,attack,stop,visuals}=makeRoom();
  const p=join('blitzcrank','blue',3000),enemy=join('garen','red',3070);
  p.hp=p.stats.maxHp*blitzConfig.skills.P.params.thresholdPct+1;
  step(.1);const hp=p.hp;attack(enemy,p);step(.7);stop(enemy);step(.1);
  const shield=p.shields.filter(s=>!s.magicOnly).reduce((n,s)=>n+s.amount,0);
  assert.ok(p.heroState.barrierCd>0&&shield>0&&visuals().includes('blitzcrank_p'));
  assert.ok(p.hp>=hp-1);
  console.log(JSON.stringify({hero:'blitzcrank',hpBefore:hp,hpAfter:p.hp,shield,cd:p.heroState.barrierCd,visuals:[...new Set(visuals())]}));
});

test('Malphite P initial shield takes real attacks, breaks, then reforms after no combat',()=>{
  const {join,step,attack,stop,visuals}=makeRoom();
  const p=join('malphite','blue',3000),enemy=join('garen','red',3070);
  step(.1);const amount=()=>p.shields.filter(s=>s.source==='malphite_p').reduce((n,s)=>n+s.amount,0);
  const full=amount();assert.ok(full>0);
  const hp=p.hp;attack(enemy,p);let damaged=full;
  for(let i=0;i<180&&amount()>0;i++){step(DT);damaged=Math.min(damaged,amount());}
  assert.ok(damaged<full&&amount()===0);stop(enemy);step(.1);
  const after=p.hp;const delay=MALPHITE_P.getRechargeTime(p.level);step(delay+.5);
  assert.equal(amount(),full);
  console.log(JSON.stringify({hero:'malphite',shieldBefore:full,shieldBroken:damaged,shieldReformed:amount(),hpBefore:hp,hpAfterAttack:after,delay,visuals:[...new Set(visuals())]}));
});

test('Maokai P heals health that was lost to genuine enemy basic attack',()=>{
  const {join,step,attack,stop,visuals,frames}=makeRoom();
  const p=join('maokai','blue',3000),enemy=join('garen','red',3070);
  step(.1);const full=p.hp;attack(enemy,p);step(1.2);stop(enemy);step(.1);
  const before=p.hp;assert.ok(before<full);
  attack(p,enemy);step(.55);stop(p);step(.1);
  const healText=frames.flatMap(s=>s.effects??[]).filter((e:any)=>e.kind==='text'&&/^\+\d+$/.test(e.text??''));
  assert.ok(p.hp>before&&p.heroState.sapCooldown>0&&healText.length>0);
  console.log(JSON.stringify({hero:'maokai',hpBeforeEnemy:full,hpAfterEnemy:before,hpAfterOwnAttack:p.hp,heal:p.hp-before,healText:healText.map((e:any)=>e.text),cd:p.heroState.sapCooldown,visuals:[...new Set(visuals())]}));
});

test('Leona P mark released by actual allied player auto attack',()=>{
  const {join,step,attack,stop,cast,visuals}=makeRoom();
  const p=join('leona','blue',3000),enemy=join('vayne','red',3070),ally=join('garen','blue',3070,LANE_Y+65);
  step(.1);cast(p,'Q',enemy);attack(p,enemy);step(.55);stop(p);step(.1);
  assert.ok(p.heroMarks.has(enemy.id));
  const hp=enemy.hp;attack(ally,enemy);step(.65);stop(ally);step(.1);
  assert.ok(enemy.hp<hp&&!p.heroMarks.has(enemy.id)&&visuals().includes('leona_p'));
  console.log(JSON.stringify({hero:'leona',targetHpBeforeAlly:hp,targetHpAfterAlly:enemy.hp,damage:hp-enemy.hp,markConsumed:!p.heroMarks.has(enemy.id),visuals:[...new Set(visuals())]}));
});
