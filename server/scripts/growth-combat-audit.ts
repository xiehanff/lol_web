// Deterministic level-growth benchmark. Uses the real GameRoom combat loop,
// unmodified skill cooldowns/resources and a same-level stationary opponent.
// Not a PvP win-rate simulation: positioning/targeting skill is held constant.
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=process.argv[2]??fileURLToPath(new URL('../..',import.meta.url));
const load=(path:string)=>import(pathToFileURL(resolve(root,'server/src',path)).href);
const {GameRoom}=await load('gameRoom.ts'),{computeStats,applyDamage}=await load('combat.ts');
const {executeCast}=await load('skills.ts'),{DT,LANE_Y}=await load('constants.ts');
const {levelAttackSpeedBonus}=await load('champions.ts');
const ids=['akali','annie','ashe','blitzcrank','garen','leesin','lux','missfortune','morgana','pantheon','swain','talon','vi','xinzhao'] as const;
type Hero=typeof ids[number];type Skill='Q'|'W'|'E'|'R';
const priorities:Record<Hero,Skill[]>={
  akali:['E','Q','R','W'],annie:['Q','W','R','E'],ashe:['Q','W','R','E'],blitzcrank:['Q','E','R','W'],
  garen:['Q','E','R','W'],leesin:['Q','E','W','R'],lux:['Q','E','R','W'],
  missfortune:['W','Q','R','E'],morgana:['Q','W','R','E'],pantheon:['W','Q','E','R'],
  swain:['R','E','Q','W'],talon:['E','Q','W','R'],vi:['E','R','Q','W'],xinzhao:['E','Q','W','R'],
};
const levels=[6,11,16,18] as const;
const ranks=(level:number)=>level===6?{Q:3,W:1,E:1,R:1}:level===11?{Q:5,W:3,E:1,R:2}:level===16?{Q:5,W:5,E:3,R:3}:{Q:5,W:5,E:5,R:3};
function setup(room:any,id:string,level:number,team:string,x:number){
  const ws={readyState:1,send(){}};
  const pid=room.handleConnect(ws);
  room.handleMessage(pid,JSON.stringify({type:'join',username:id,championId:id,team}));
  const p=room.players.get(pid);
  p.level=level;p.ranks=ranks(level);p.x=x;p.y=LANE_Y;p.xp=0;p.critProgress=0;
  computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  return p;
}
function simulate(id:Hero,level:number,lead:boolean){
  const room=new GameRoom(),p=setup(room,id,level,'blue',3000),target=setup(room,'leona',level,'red',3095);
  room.structures.clear();room.minions.clear();room.relics=[];room.nextWaveTime=Infinity;
  // No auto retaliation; simulate identical level-scaled physical/magic pressure so
  // shielding/healing effects may take place, while avoiding arbitrary enemy
  // cast or movement choices. Count first kill/death, not repeated respawns.
  if(lead){p.kills=9;p.deaths=1;p.assists=5;p.cs=120;p.turretKills=2;p.turretAssists=1;}
  else{p.kills=1;p.deaths=9;p.assists=2;p.cs=60;}
  computeStats(p,room);p.hp=p.stats.maxHp;p.mp=p.stats.maxMp;
  // Opponent has same level and neutral farm, independent of attacker record.
  target.cs=80;computeStats(target,room);target.hp=target.stats.maxHp;
  const start={...p.stats},startHp=p.hp,initialTargetHp=target.hp;
  let attacks=0,viChargeTick=-1,steps=0,hitDamage=0;
  const accepted:Record<string,number>={};
  const fire=room.firePlayerAutoAttack.bind(room);
  room.firePlayerAutoAttack=(owner:any,victim:any,flag:boolean)=>{if(owner.id===p.id)attacks++;fire(owner,victim,flag);};
  const cast=(skill:Skill)=>{
    const ok=executeCast(room,p,skill,target.x,target.y,target.id);
    if(ok)accepted[skill]=(accepted[skill]??0)+1;
    return ok;
  };
  const cmd=(o:object)=>room.handleMessage(p.id,JSON.stringify(o));
  for(let tick=0;tick<360;tick++){
    if(!p.alive||!target.alive)break;
    if(tick>0&&tick%30===0){const raw=45+level*8;hitDamage+=applyDamage(room,target,p,raw/2,'physical','aa');hitDamage+=applyDamage(room,target,p,raw/2,'magic','skill');}
    // Explicit skill use, including charge/release. No cooldown clearing,
    // resource refill, stat injection or false hits.
    if(id==='vi'&&viChargeTick>=0&&tick-viChargeTick>=22){
      cmd({type:'cast_release',skill:'Q',targetX:target.x,targetY:target.y});
      if(!p.viQCharging){accepted.Q=(accepted.Q??0)+1;viChargeTick=-1;}
    }
    if(tick%9===0&&viChargeTick<0){
      for(const skill of priorities[id]){
        if(id==='vi'&&skill==='Q'){
          if(p.cooldowns.Q<=0&&!p.viQCharging){
            cmd({type:'cast_start',skill:'Q',targetX:target.x,targetY:target.y});
            if(p.viQCharging){viChargeTick=tick;break;}
          }
          continue;
        }
        if(id==='garen'&&skill==='R'&&target.hp>target.stats.maxHp*.5)continue;
        // Do not repeatedly cancel Garen's spin or close Swain's aura early.
        if(id==='garen'&&skill==='E'&&(p.heroState.spinRemaining??0)>0)continue;
        if(id==='pantheon'&&skill==='E'&&room.buildSkillState(p,'E').active)continue;
        if(id==='swain'&&skill==='R'&&room.buildSkillState(p,'R').active)continue;
        if(id==='talon'&&skill==='R'&&room.buildSkillState(p,'R').active)continue;
        if(cast(skill))break;
      }
    }
    if(tick%30===0&&viChargeTick<0&&!(id==='missfortune'&&room.buildSkillState(p,'R').active))cmd({type:'attack',targetId:target.id});
    room.step(DT,false);steps++;
  }
  return {id,level,record:lead?'9-1':'1-9',seconds:+(steps*DT).toFixed(2),damage:p.damageDealt,targetHpLost:Math.round(initialTargetHp-target.hp),hpRemainingPct:+(p.hp/p.stats.maxHp).toFixed(3),incoming:Math.round(hitDamage),hpStart:startHp,attackSpeed:+start.as.toFixed(3),levelAttackSpeedBonus:levelAttackSpeedBonus(id,level),attacks,accepted,mpRemaining:Math.round(p.mp),killed:!target.alive,died:!p.alive};
}
console.log(JSON.stringify(ids.flatMap(id=>levels.flatMap(level=>[false,true].map(lead=>simulate(id,level,lead))))));
