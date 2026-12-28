import type {WebSocket} from 'ws';
import {resourceTypeOf} from './champions.js';
import {VI_E} from './champions.js';
import {THEME_COLORS} from './constants.js';
import {computeStats} from './combatStats.js';
import {clampToBridge,checkTerrainCollision} from './physics.js';
import {createPlayerEntity} from './roomLifecycle.js';
import type {DevCommand} from './protocol.js';
import type {GameRoom} from './gameRoom.js';
import type {PlayerEntity} from './types.js';

export const TRAINING_DUMMY_HP=10000,TRAINING_DUMMY_RADIUS=30,TRAINING_DUMMY_RESPAWN=2;
const MAX_DUMMIES_PER_PLAYER=20,MAX_DUMMIES_PER_ROOM=40;
const dummySocket={readyState:3,send(){}} as unknown as WebSocket;

export function isTrainingPeer(remote:string|undefined,origin:string|undefined):boolean{
  if(!remote||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote)||!origin)return false;
  if(process.env.LOL_TRAINING_ORIGIN===origin)return true;
  return ['http://localhost:5173','http://127.0.0.1:5173','http://[::1]:5173'].includes(origin);
}
export function refreshTrainingResources(p:PlayerEntity):void{
  if(!p.devTraining||!p.alive)return;
  if(p.devTraining.noCooldown){
    p.cooldowns.Q=0;p.cooldowns.W=0;p.cooldowns.E=0;p.cooldowns.R=0;
    if(p.championId==='vayne')p.vayneQWaitingCd=false;
    // Preserve cast locks, pending projectiles and recast stages.
    if(p.championId==='vi'){p.viERechargeTimer=0;p.viECharges=VI_E.maxCharges;}
  }
  if(p.devTraining.infiniteResource)p.mp=p.stats.maxMp;
}
function setLevel(ctx:GameRoom,p:PlayerEntity,level:number,maxSkills=false):void{
  if(!Number.isInteger(level)||level<3||level>18)return;
  if(level<p.level)p.ranks={Q:1,W:1,E:1,R:0};
  if(maxSkills)p.ranks={Q:5,W:5,E:5,R:3};
  p.level=level;p.xp=0;
  p.skillPoints=Math.max(0,level-Object.values(p.ranks).reduce((sum,n)=>sum+n,0));
  computeStats(p,ctx);
  if(p.alive){p.hp=p.stats.maxHp;if(resourceTypeOf(p.championId)!=='rage'||p.devTraining?.infiniteResource)p.mp=p.stats.maxMp;}
}
export function clearTrainingDummies(ctx:GameRoom,ownerId:string):void{
  for(const [id,p] of ctx.players)if(p.trainingDummy?.ownerId===ownerId)ctx.players.delete(id);
}
function spawnDummy(ctx:GameRoom,p:PlayerEntity,x:number,y:number):void{
  if(!Number.isFinite(x)||!Number.isFinite(y))return;
  const dummies=[...ctx.players.values()].filter(p=>p.trainingDummy);
  if(dummies.length>=MAX_DUMMIES_PER_ROOM||dummies.filter(d=>d.trainingDummy!.ownerId===p.id).length>=MAX_DUMMIES_PER_PLAYER)return;
  const pos=clampToBridge(ctx,x,y,TRAINING_DUMMY_RADIUS+.1);
  if(checkTerrainCollision(ctx,pos.x,pos.y,TRAINING_DUMMY_RADIUS))return;
  const team=p.team==='blue'?'red':'blue',color=THEME_COLORS.find(c=>c.id===(team==='blue'?'azure':'crimson'))!;
  const dummy=createPlayerEntity('dummy_'+ctx.nextEntityId++,dummySocket,color);
  dummy.trainingDummy={ownerId:p.id,...pos};dummy.team=team;dummy.joined=true;dummy.alive=true;
  dummy.username='训练假人';dummy.championName='假人';dummy.radius=TRAINING_DUMMY_RADIUS;dummy.x=pos.x;dummy.y=pos.y;
  computeStats(dummy,ctx);dummy.hp=dummy.stats.maxHp;dummy.mp=0;
  ctx.players.set(dummy.id,dummy);
}
export function handleDevCommand(ctx:GameRoom,p:PlayerEntity,msg:DevCommand):void{
  if(!ctx.devToolsEnabled||!p.devTraining||!p.joined||p.trainingDummy||ctx.matchState==='ended')return;
  switch(msg.type){
    case 'dev_level':setLevel(ctx,p,msg.level);break;
    case 'dev_max_skills':setLevel(ctx,p,18,true);break;
    case 'dev_options':
      if(typeof msg.noCooldown!=='boolean'||typeof msg.infiniteResource!=='boolean')return;
      p.devTraining={noCooldown:msg.noCooldown,infiniteResource:msg.infiniteResource};refreshTrainingResources(p);break;
    case 'dev_restore':if(p.alive){p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;}break;
    case 'dev_dummy':spawnDummy(ctx,p,msg.x,msg.y);break;
    case 'dev_clear_dummies':clearTrainingDummies(ctx,p.id);break;
  }
}
