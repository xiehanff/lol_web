import type {WebSocket} from 'ws';
import type {ChampionId} from './champions.js';
import type {CombatUnit,GameRoomContext,ProjectileEntity} from './types.js';
import type {ProjectileLaunch,SnapshotProjectile,Team} from './protocol.js';
const RETAIN_TICKS=14,MAX_ENDS=512;
const terminal=new WeakMap<GameRoomContext,SnapshotProjectile[]>();
const sentEnds=new WeakMap<GameRoomContext,WeakMap<WebSocket,Map<string,number>>>();
const hiddenLaunchTeam=new WeakMap<ProjectileLaunch,Team>();
export function projectileLaunch(room:GameRoomContext,x:number,y:number,fromCaster:boolean,facing?:number,distance?:number,championId?:ChampionId,targetKind?:ProjectileLaunch['targetKind'],owner?:CombatUnit|null,deferred=false):ProjectileLaunch{
  // Shots created before updateProjectiles/updateAbilityRuntime advance during
  // room.tick; shots spawned inside updateAbilityRuntime begin moving next tick.
  const launch:ProjectileLaunch={tick:deferred?room.tick:Math.max(0,room.tick-1),x,y,fromCaster,facing,distance,championId,targetKind};
  if(fromCaster&&owner?.kind==='player')protectLaunchVisibility(room,launch,owner);
  return launch;
}
/** A homing return can also reveal a caster who hid after the outward shot. */
export function protectLaunchVisibility(room:GameRoomContext,launch:ProjectileLaunch,owner:CombatUnit):void{
  if(owner.kind==='player'){
    const enemy:Team=owner.team==='blue'?'red':'blue';
    if(!room.isEnemyVisibleToTeam(owner,enemy,true))hiddenLaunchTeam.set(launch,enemy);
  }
}
/** A return's relative visual origin can reconstruct a hidden launch; retain
 * that initial fog restriction just as for the original projectile. */
export function inheritLaunchVisibility(next:ProjectileLaunch,previous:ProjectileLaunch):void{
  const hidden=hiddenLaunchTeam.get(previous);if(hidden)hiddenLaunchTeam.set(next,hidden);
}
export function projectileForTeam(pr:SnapshotProjectile,viewerTeam:Team,matchEnded=false):SnapshotProjectile{
  if(matchEnded||!pr.launch||hiddenLaunchTeam.get(pr.launch)!==viewerTeam)return pr;
  const {launch:_hidden,...visible}=pr;
  return visible;
}
export function snapshotProjectile(pr:ProjectileEntity):SnapshotProjectile{
  return {id:pr.id,kind:pr.kind,visual:pr.visual,ownerId:pr.ownerId,team:pr.team,ownerColor:pr.ownerColor,
    x:Number(pr.x.toFixed(2)),y:Number(pr.y.toFixed(2)),vx:Math.round(pr.vx),vy:Math.round(pr.vy),radius:pr.radius,visualHeight:pr.visualHeight,launch:pr.visualLaunch};
}
export function recordProjectileEnd(room:GameRoomContext,pr:SnapshotProjectile,x=pr.x,y=pr.y):void{
  const list=terminal.get(room)??[];
  list.push({...pr,x,y,endedAtTick:room.tick});
  terminal.set(room,list.filter(v=>room.tick-(v.endedAtTick??room.tick)<=RETAIN_TICKS).slice(-MAX_ENDS));
}
export function projectileEnds(room:GameRoomContext):SnapshotProjectile[]{
  const list=(terminal.get(room)??[]).filter(v=>room.tick-(v.endedAtTick??room.tick)<=RETAIN_TICKS);
  terminal.set(room,list);return list;
}
/** A live socket is ordered/reliable. Keep terminal events until the actual
 * snapshot enqueue succeeds; skipped snapshots or a new socket get the backlog. */
export function pendingProjectileEnds(room:GameRoomContext,ws:WebSocket,ends:SnapshotProjectile[]):SnapshotProjectile[]{
  const seen=sentEnds.get(room)?.get(ws);if(!seen)return ends;
  for(const [id,tick] of seen)if(room.tick-tick>RETAIN_TICKS)seen.delete(id);
  return ends.filter(p=>!seen.has(p.id));
}
export function markProjectileEndsSent(room:GameRoomContext,ws:WebSocket,ends:SnapshotProjectile[]):void{
  if(!ends.length)return;let peers=sentEnds.get(room);if(!peers){peers=new WeakMap();sentEnds.set(room,peers);}
  let seen=peers.get(ws);if(!seen){seen=new Map();peers.set(ws,seen);}
  for(const p of ends)seen.set(p.id,p.endedAtTick??room.tick);
}
export function clearProjectileTimeline(room:GameRoomContext):void{terminal.delete(room);sentEnds.delete(room);}
