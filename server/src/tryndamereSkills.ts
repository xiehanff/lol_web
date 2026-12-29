import hero from './config/tryndamere.json' with {type:'json'};
import {applyCC,applyDamage,applyHeal,applyAttackDamageReduction} from './combat.js';
import {beginCast,dashToPoint,direction,enemiesInRadius,lineTargets} from './heroRuntime.js';
import type {HeroKit} from './heroKit.js';
import type {PlayerEntity} from './types.js';

const {P:{params:P},Q:{params:Q},W:{params:W},E:{params:E},R:{params:R}}=hero.skills;
const state=(p:PlayerEntity,key:string):number=>p.heroState[key]??0;
const fade=(n:number,dt:number):number=>Math.max(0,n-dt);

function gainRage(p:PlayerEntity,amount:number):void{
  if(!p.alive)return;
  p.mp=Math.min(hero.baseStats.mp,p.mp+amount);
  p.heroState.rageDelay=P.decayDelay;
}

export const tryndamereKit:HeroKit={
  reset(p){p.mp=0;},
  cast(room,p,skill,tx,ty,rank){
    switch(skill){
      case 'Q':{
        if(!beginCast(p,skill,Q.mana,Q.cd[rank]))return false;
        const heal=Q.healBase[rank]+p.mp*Q.healPerRage[rank];
        p.mp=0;
        applyHeal(room,p,heal);
        room.emitEffect({kind:'hero_area',visual:'tryndamere_q',x:p.x,y:p.y,radius:p.radius,color:'#86efac'},{subjectId:p.id});
        return true;
      }
      case 'W':{
        if(!beginCast(p,skill,W.mana,W.cd[rank]))return false;
        for(const t of enemiesInRadius(room,p,p.x,p.y,W.radius)){
          if(t.kind!=='player')continue;
          applyAttackDamageReduction(t,W.adReduction[rank],W.duration);
          const away=direction(p,t.x,t.y);
          if(Math.cos(t.facing)*away.dx+Math.sin(t.facing)*away.dy>0){
            applyCC(room,t,'slow',W.duration,W.slowPct[rank],p.id);
          }
        }
        room.emitEffect({kind:'hero_area',visual:'tryndamere_w',x:p.x,y:p.y,radius:W.radius,color:'#fde68a'});
        return true;
      }
      case 'E':{
        if(p.rootRemaining>0||p.ccHardRemaining>0||p.charm||p.dash||p.knockback)return false;
        if(!beginCast(p,skill,E.mana,E.cd[rank]))return false;
        const damage=E.damage[rank]+p.stats.bonusAd*E.bonusAdRatio;
        const hit=new Set<string>();
        const sweep=(x:number,y:number,x2:number,y2:number)=>{
          const distance=Math.hypot(x2-x,y2-y),origin={...p,x,y};
          for(const t of lineTargets(room,origin,x2,y2,distance,E.corridorRadius)){
            if(hit.has(t.id)||!t.alive)continue;
            hit.add(t.id);
            applyDamage(room,p,t,damage,'physical','skill');
          }
        };
        return dashToPoint(room,p,tx,ty,E.range,E.speed,()=>{
          // A stationary cast still hits point-blank units; set avoids duplicates.
          sweep(p.x,p.y,p.x,p.y);
          room.emitEffect({kind:'hero_area',visual:'tryndamere_e',x:p.x,y:p.y,radius:E.corridorRadius,color:p.themeColor.light});
        },sweep);
      }
      case 'R':
        if(!beginCast(p,skill,R.mana,R.cd[rank]))return false;
        p.heroState.undyingRemaining=R.duration;
        gainRage(p,R.rageGain[rank]);
        room.emitEffect({kind:'hero_area',visual:'tryndamere_r',x:p.x,y:p.y,radius:p.radius,color:'#fb923c'},{subjectId:p.id});
        return true;
      default:return false;
    }
  },
  tick(_room,p,dt){
    const delay=state(p,'rageDelay');
    p.heroState.rageDelay=fade(delay,dt);
    p.mp=fade(p.mp,Math.max(0,dt-delay)*P.decayPerSecond);
    p.heroState.undyingRemaining=fade(state(p,'undyingRemaining'),dt);
  },
  modifyStats(p,stats){
    stats.critChancePct=Math.min(1,stats.critChancePct+P.critAtFullRage*p.mp/hero.baseStats.mp);
    if(p.ranks.Q>0){
      const rank=p.ranks.Q-1;
      const bonus=Q.bonusAd[rank]+Q.missingHpAd[rank]*Math.max(0,1-p.hp/stats.maxHp);
      stats.bonusAd+=bonus;stats.ad+=bonus;
    }
  },
  onAttackHit(_room,p,target,critical){
    if(target.kind==='structure')return;
    gainRage(p,P.rageOnAttack+(critical?P.rageOnCrit:0));
    if(critical)p.cooldowns.E=fade(p.cooldowns.E,target.kind==='player'?E.championCritRefund:E.critRefund);
  },
  onMinionKill(_room,p){gainRage(p,P.rageOnKill);},
  onTakedown(_room,p,_victim,event){if(event==='kill')gainRage(p,P.rageOnKill);},
  canCastWhileControlled(_p,skill){return skill==='R';},
  minHealth(p){return state(p,'undyingRemaining')>0?R.healthFloor:0;},
  afterDamage(_room,p){if(!p.alive){p.heroState.undyingRemaining=0;p.mp=0;}},
  passive(p){return{cd:state(p,'rageDelay'),maxCd:P.decayDelay,active:p.mp>=hero.baseStats.mp,stacks:Math.floor(p.mp),maxStacks:hero.baseStats.mp};},
  skillState(p,skill){
    const timer=skill==='R'?state(p,'undyingRemaining'):0;
    return{active:p.alive&&timer>0,activeTimer:timer,activeDuration:R.duration};
  },
};
