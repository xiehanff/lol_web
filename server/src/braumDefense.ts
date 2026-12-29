import config from './config/braum.json' with {type:'json'};
import type {CombatUnit,GameRoomContext,PlayerEntity} from './types.js';
import type {Team} from './protocol.js';

const E=config.skills.E.params;
const minFrontDot=Math.cos(E.coneHalfAngleDeg*Math.PI/180);
const directions=new WeakMap<PlayerEntity,{x:number;y:number}>();
const active=(p:PlayerEntity)=>p.championId==='braum'&&p.joined&&p.alive&&(p.heroState.braumERemaining??0)>0;
const facing=(p:PlayerEntity)=>({x:Math.cos(p.heroState.braumEAngle),y:Math.sin(p.heroState.braumEAngle)});

/** Evaluate the direction the projectile actually arrived from, not where its
 * owner happens to stand at impact. Scope it to this single damage callback. */
export function withProjectileDirection<T>(target:CombatUnit,dx:number,dy:number,fn:()=>T):T{
  if(target.kind!=='player'||!active(target)||Math.hypot(dx,dy)<=1e-6)return fn();
  const old=directions.get(target);
  directions.set(target,{x:-dx,y:-dy});
  try{return fn();}finally{if(old)directions.set(target,old);else directions.delete(target);}
}
export function reduceBraumDamage(room:GameRoomContext,p:PlayerEntity,amount:number,attacker:CombatUnit|null,sourceTag:string,dmgType:string):number{
  if(!active(p)||dmgType==='true'||sourceTag==='turret'||attacker?.kind==='structure'||attacker?.team===p.team)return amount;
  const f=facing(p),d=directions.get(p)??(attacker?{x:attacker.x-p.x,y:attacker.y-p.y}:null);
  if(!d)return amount;
  const length=Math.hypot(d.x,d.y);
  if(length<=1e-6||(d.x*f.x+d.y*f.y)/length<minFrontDot)return amount;
  const first=p.heroState.braumEFirst===1;
  p.heroState.braumEFirst=0;
  if(first)room.emitEffect({kind:'text',x:p.x,y:p.y-52,text:'坚不可摧',color:'#a5e6ff'},{subjectId:p.id});
  return first?0:amount*(1-(E.damageReduction[p.heroState.braumERank]??0));
}

export interface ProjectileIntercept {target:PlayerEntity;distance:number}

/** Swept contact against the shield's finite front face (slab + endpoint caps).
 * Contact must occur before any original target, and never retroactively catch a shot behind it. */
export function findBraumIntercept(room:GameRoomContext,team:Team,x:number,y:number,dx:number,dy:number,length:number,radius:number):ProjectileIntercept|undefined{
  const dirLen=Math.hypot(dx,dy);
  if(dirLen<=1e-9||length<0)return undefined;
  const ndx=dx/dirLen,ndy=dy/dirLen;
  const sOff=E.shieldOffset,halfW=E.shieldHalfWidth;
  let best:ProjectileIntercept|undefined;
  for(const p of room.players.values()){
    if(!active(p)||p.team===team)continue;
    const f=facing(p),tx=-f.y,ty=f.x;
    const vu=ndx*f.x+ndy*f.y,vv=ndx*tx+ndy*ty;
    if(vu> -minFrontDot)continue;
    const ox=x-p.x,oy=y-p.y;
    const u0=ox*f.x+oy*f.y,v0=ox*tx+oy*ty;
    if(u0<sOff-radius)continue;
    let hit=Infinity;
    // 1. Flat front/back slab: u in [sOff - r, sOff + r], v in [-halfW, +halfW]
    const tuMin=(sOff+radius-u0)/vu,tuMax=(sOff-radius-u0)/vu;
    let tvMin=-Infinity,tvMax=Infinity;
    if(Math.abs(vv)<=1e-9){
      if(Math.abs(v0)>halfW)tvMin=Infinity;
    }else{
      const tv1=(-halfW-v0)/vv,tv2=(halfW-v0)/vv;
      tvMin=Math.min(tv1,tv2);tvMax=Math.max(tv1,tv2);
    }
    const enter=Math.max(0,tuMin,tvMin),exit=Math.min(length,tuMax,tvMax);
    if(enter<=exit+1e-9)hit=Math.min(hit,Math.max(0,enter));
    // 2. Two endpoint cap circles: (sOff, ±halfW) with radius `radius`
    for(const ev of [-halfW,halfW]){
      const du=u0-sOff,dv=v0-ev;
      const c=du*du+dv*dv-radius*radius;
      if(c<=0){hit=0;break;}
      const b=du*vu+dv*vv;
      if(b>=0)continue;
      const disc=b*b-c;
      if(disc>=-1e-12){
        const t=-b-Math.sqrt(Math.max(0,disc));
        if(t>=0&&t<=length+1e-9)hit=Math.min(hit,Math.min(length,Math.max(0,t)));
      }
    }
    if(hit>length)continue;
    if(!best||hit<best.distance||hit===best.distance&&p.id<best.target.id)best={target:p,distance:hit};
  }
  return best;
}

export function emitBraumBlock(room:GameRoomContext,x:number,y:number,radius:number):void{
  room.emitEffect({kind:'hero_area',visual:'braum_e',x,y,radius,color:'#a5e6ff'});
}
