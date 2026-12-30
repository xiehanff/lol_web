import config from './config/veigar.json' with {type:'json'};
import {positionDiscontinuityEpoch} from './positionDiscontinuity.js';
import type {HeroKit} from './heroKit.js';
import type {GameRoomContext,PlayerEntity,CombatUnit} from './types.js';
import {applyDamage,applyCC} from './combat.js';
import {beginCast,direction,groundPoint,enemiesInRadius,enemyTarget,launchLine,launchHoming,addZone} from './heroRuntime.js';

const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=config.skills;
type Point={x:number;y:number};
function artCast(room:GameRoomContext,p:PlayerEntity,skill:number,tx:number,ty:number){p.heroState.veigarArtCode=skill;p.heroState.veigarArtUntil=room.time+.26;p.heroState.veigarArtFacing=direction(p,tx,ty).angle;}
function stackCount(p:PlayerEntity){return p.heroMatchState.veigarStacks??0;}
function gain(p:PlayerEntity,n:number){
  p.heroMatchState.veigarStacks=stackCount(p)+n;
  p.stats.skillAmpPct+=n*P.skillAmpPerStack;
}
function hit(room:GameRoomContext,p:PlayerEntity,t:CombatUnit,amount:number,q=false){
  applyDamage(room,p,t,amount,'magic','skill');
  if(t.kind==='player')gain(p,P.championHit);
  if(q&&t.kind==='minion'&&!t.summon&&!t.alive)gain(p,P.qLastHit);
}
// The entire swept body, not just its final position, is tested against the annulus.
// Inner and outer radii include the unit radius so crossing the rim cannot tunnel in a large tick.
function touchesRim(a:Point,b:Point,center:Point,radius:number,body:number){
  const ax=a.x-center.x,ay=a.y-center.y,bx=b.x-center.x,by=b.y-center.y;
  const dx=bx-ax,dy=by-ay,lenSq=dx*dx+dy*dy;
  const t=lenSq>0?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/lenSq)):0;
  const nearest=Math.hypot(ax+dx*t,ay+dy*t);
  const farthest=Math.max(Math.hypot(ax,ay),Math.hypot(bx,by));
  return nearest<=radius+body&&farthest>=Math.max(0,radius-body);
}
function castCage(room:GameRoomContext,p:PlayerEntity,pos:Point,r:number){
  let prev=new Map<string,Point&{epoch:number}>();const stunned=new Set<string>();
  const scan=()=>{
    const next=new Map<string,Point&{epoch:number}>();
    for(const t of room.getTeamUnits(p.team==='blue'?'red':'blue')){
      if(!t.alive||t.kind==='structure')continue;
      const epoch=t.kind==='player'?positionDiscontinuityEpoch(t):0;
      const before=prev.get(t.id);
      const a=before?.epoch===epoch?before:t;
      if(!stunned.has(t.id)&&touchesRim(a,t,pos,E.radius,t.radius+E.edgeWidth)){
        if(applyCC(room,t,'stun',E.stunDuration[r],0,p.id)){
          stunned.add(t.id);if(t.kind==='player')gain(p,P.championHit);
        }
      }
      next.set(t.id,{x:t.x,y:t.y,epoch});
    }
    prev=next; // Removed/dead/untargetable units cannot carry a stale segment across scans.
  };
  scan();
  addZone(room,p,{...pos,radius:E.radius,duration:E.duration,visual:'veigar_e_cage',onTick:scan});
}
export const veigarKit:HeroKit={
  passive(p){const n=stackCount(p);return {cd:0,maxCd:0,active:n>=P.displayTarget,stacks:n,maxStacks:Math.max(n,P.displayTarget)};},
  modifyStats(p,stats){stats.skillAmpPct+=stackCount(p)*P.skillAmpPerStack;},
  onTakedown(_room,p){gain(p,P.championTakedown);},
  cast(room,p,skill,tx,ty,r,id){
    if(skill==='Q'){
      if(!beginCast(p,'Q',Q.mana[r],Q.cd[r]))return false;
      artCast(room,p,1,tx,ty);
      launchLine(room,p,{tx,ty,range:Q.range,radius:Q.corridorRadius,speed:Q.speed,maxHits:Q.maxHits,visual:'veigar_q',onHit(t){hit(room,p,t,Q.damage[r],true);}});
      return true;
    }
    if(skill==='W'){
      if(!beginCast(p,'W',W.mana[r],W.cd[r]))return false;
      artCast(room,p,2,tx,ty);
      const pos=groundPoint(room,p,tx,ty,W.range);
      addZone(room,p,{...pos,radius:W.radius,duration:W.delay,visual:'veigar_w_warning',onEnd(){
        room.emitEffect({kind:'hero_area',visual:'veigar_w',...pos,radius:W.radius,color:'#7a45d7'});
        for(const t of enemiesInRadius(room,p,pos.x,pos.y,W.radius))hit(room,p,t,W.damage[r]);
      }});return true;
    }
    if(skill==='E'){
      if(!beginCast(p,'E',E.mana[r],E.cd[r]))return false;
      artCast(room,p,3,tx,ty);
      const pos=groundPoint(room,p,tx,ty,E.range);
      addZone(room,p,{...pos,radius:E.radius,duration:E.delay,visual:'veigar_e_warning',onEnd(){castCage(room,p,pos,r);}});
      return true;
    }
    if(skill==='R'){
      if(p.cooldowns.R>0||p.mp<R.mana||!id||room.getUnit(id)?.kind!=='player')return false;
      const target=enemyTarget(room,p,id,R.range,'R');
      if(!target||target.kind!=='player'||!beginCast(p,'R',R.mana,R.cd[r]))return false;
      artCast(room,p,4,target.x,target.y);
      const missing=Math.max(0,1-target.hp/target.stats.maxHp);
      const multiplier=1+R.maxBonusPct*Math.min(1,missing/R.missingHpForMax);
      launchHoming(room,p,target,{speed:R.speed,radius:R.missileRadius,visual:'veigar_r',damage:R.damage[r]*multiplier,dmgType:'magic',onHit(t){if(t.kind==='player')gain(p,P.championHit);}});
      return true;
    }
    return false;
  }
};
