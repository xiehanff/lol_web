export type ChampionId = 'vayne' | 'malphite' | 'vi' | 'blitzcrank' | 'lux' | 'ashe' | 'annie' | 'xinzhao' | 'garen' | 'leesin' | 'swain' | 'ahri' | 'lucian' | 'missfortune' | 'jinx' | 'tryndamere' | 'pantheon' | 'syndra' | 'veigar' | 'akali' | 'masteryi' | 'maokai' | 'leona' | 'morgana' | 'braum' | 'talon' | 'janna' | 'ezreal';

export interface ChampionStatsDef {
  id: ChampionId;
  name: string;
  title: string;
  range: number;
  radius: number;
  ms: number;
  hp: number;
  hpPerLv: number;
  mp: number;
  mpPerLv: number;
  hpRegen: number;
  hpRegenPerLv: number;
  mpRegen: number;
  mpRegenPerLv: number;
  ad: number;
  adPerLv: number;
  as: number;
  asPerLvPct: number; // e.g. 0.033 = 3.3% per level
  armor: number;
  armorPerLv: number;
  mr: number;
  mrPerLv: number;
  lateGrowth?: {afterLevel:number;hpPerLevel:number;armorPerLevel:number;mrPerLevel:number};
}

// Sole source of hero balance. Mechanics live in combat.ts / skills.ts.
import sharedBalance from './config/champions.json' with {type:'json'};
import vayne from './config/vayne.json' with {type:'json'};
import malphite from './config/malphite.json' with {type:'json'};
import vi from './config/vi.json' with {type:'json'};
import blitzcrank from './config/blitzcrank.json' with {type:'json'};
import lux from './config/lux.json' with {type:'json'};
import ashe from './config/ashe.json' with {type:'json'};
import annie from './config/annie.json' with {type:'json'};
import xinzhao from './config/xinzhao.json' with {type:'json'};
import garen from './config/garen.json' with {type:'json'};
import leesin from './config/leesin.json' with {type:'json'};
import swain from './config/swain.json' with {type:'json'};
import ahri from './config/ahri.json' with {type:'json'};
import lucian from './config/lucian.json' with {type:'json'};
import missfortune from './config/missfortune.json' with {type:'json'};
import jinx from './config/jinx.json' with {type:'json'};
import tryndamere from './config/tryndamere.json' with {type:'json'};
import pantheon from './config/pantheon.json' with {type:'json'};
import syndra from './config/syndra.json' with {type:'json'};
import veigar from './config/veigar.json' with {type:'json'};
import akali from './config/akali.json' with {type:'json'};
import masteryi from './config/masteryi.json' with {type:'json'};
import maokai from './config/maokai.json' with {type:'json'};
import leona from './config/leona.json' with {type:'json'};
import morgana from './config/morgana.json' with {type:'json'};
import braum from './config/braum.json' with {type:'json'};
import talon from './config/talon.json' with {type:'json'};
import janna from './config/janna.json' with {type:'json'};
import ezreal from './config/ezreal.json' with {type:'json'};
const balance={...sharedBalance,champions:{vayne,malphite,vi,blitzcrank,lux,ashe,annie,xinzhao,garen,leesin,swain,ahri,lucian,missfortune,jinx,tryndamere,pantheon,syndra,veigar,akali,masteryi,maokai,leona,morgana,braum,talon,janna,ezreal}};
export function isChampionId(id:unknown):id is ChampionId{
  return typeof id==='string'&&Object.hasOwn(balance.champions,id);
}
type GenericSkill={geometryKind?:SkillGeometry['kind'];params:Record<string,number|number[]>};
function genericSkill(id:ChampionId,key:'P'|'Q'|'W'|'E'|'R'):GenericSkill{
  return balance.champions[id].skills[key] as GenericSkill;
}
export function skillNumber(id:ChampionId,key:'Q'|'W'|'E'|'R',param:string,rankIndex:number):number{
  const v=genericSkill(id,key).params[param];return Array.isArray(v)?v[rankIndex]??0:v??0;
}

const v=balance.champions.vayne;
const m=balance.champions.malphite;
const i=balance.champions.vi;
export const COMBAT_TUNING=balance.shared;
export const WORLD_COMBAT=balance.world;
export const MINION_BALANCE=balance.minions;
export const MINION_WAVES=balance.minionWaves;
export const CANNON_FARM_MULTIPLIER=balance.progression.cannonFarmMultiplier;
export const FARM_GROWTH=balance.progression.perMinionKill;
export const GROWTH_WEIGHTS=balance.progression.eventWeights;
export const KILL_ASSIST_WINDOW=balance.progression.killAssistWindow;
export const LEVEL_UP_MANA_RESTORE_PCT=balance.progression.levelUpManaRestorePct;
export const TAKEDOWN_MANA_RESTORE_PCT=balance.progression.takedownManaRestorePct;
export const MULTIKILL_WINDOW_SECONDS=balance.progression.multiKillWindowSeconds;
export const RECENT_ATTACK_WINDOW_SECONDS=balance.progression.recentAttackWindowSeconds;
export const GROWTH_CAPS=balance.progression.combatCaps;
export function growthOf(id:ChampionId){return balance.champions[id].growth;}
export const XP_REWARDS=balance.progression.experience;
export const XP_TO_NEXT:Record<number,number>=balance.progression.xpToNext;

export const CHAMPIONS=Object.fromEntries(Object.entries(balance.champions).map(([id,c])=>[
  id,{id,name:c.name,title:c.title,...c.baseStats,range:c.basicAttack.range,ad:c.basicAttack.ad,adPerLv:c.basicAttack.adPerLv,as:c.basicAttack.as,asPerLvPct:c.basicAttack.asPerLvPct},
])) as Record<ChampionId,ChampionStatsDef>;
export interface BasicAttackDef{range:number;ad:number;adPerLv:number;as:number;asPerLvPct:number;asGrowthExponent?:number;windupMax:number;windupFactor:number;animationSeconds:number;windupTolerance:number;projectile?:{speed:number;radius:number;empoweredRadius:number}|null;}
export function basicAttackOf(id:ChampionId):BasicAttackDef{return balance.champions[id].basicAttack;}
export type ResourceType='mana'|'energy'|'rage'|'none';
export function resourceTypeOf(id:ChampionId):ResourceType{const hero=balance.champions[id];if(hero.baseStats.mp<=0)return 'none';if('resourceType' in hero&&(hero.resourceType==='rage'||hero.resourceType==='energy'))return hero.resourceType;return id==='leesin'?'energy':'mana';}
export function levelAttackSpeedBonus(id:ChampionId,level:number):number{
  const atk=basicAttackOf(id),exponent=atk.asGrowthExponent??1;
  return atk.asPerLvPct*17*Math.pow(Math.max(0,Math.min(17,level-1))/17,exponent);
}

export const VAYNE_P=v.skills.P.params;
export const VAYNE_Q=v.skills.Q.params;
export const VAYNE_W=v.skills.W.params;
export const VAYNE_E=v.skills.E.params;
export const VAYNE_R=v.skills.R.params;
const granite=m.skills.P.params;
export const MALPHITE_P={...granite,getRechargeTime(level:number){
  return level>=granite.levelHigh?granite.rechargeAtLevel13:level>=granite.levelMiddle?granite.rechargeAtLevel7:granite.rechargeAtLevel1;
}};
export const MALPHITE_Q=m.skills.Q.params;
export const MALPHITE_W={...m.skills.W.params,coneHalfAngle:m.skills.W.params.coneHalfAngleDeg*Math.PI/180};
export const MALPHITE_E=m.skills.E.params;
export const MALPHITE_R=m.skills.R.params;
const shield=i.skills.P.params;
export const VI_P={...shield,getCd(level:number){
  const ratio=Math.max(0,Math.min(1,(level-1)/(shield.maxLevel-1)));
  return shield.cooldownAtLevel1+(shield.cooldownAtMaxLevel-shield.cooldownAtLevel1)*ratio;
}};
export const VI_Q=i.skills.Q.params;
export const VI_W=i.skills.W.params;
export const VI_E={...i.skills.E.params,coneHalfAngle:i.skills.E.params.coneHalfAngleDeg*Math.PI/180};
export const VI_R=i.skills.R.params;

// Fail at startup rather than silently generating NaN/undefined combat stats.
function validateNumbers(value:unknown,path:string):void{
  if(typeof value==='number'){
    if(!Number.isFinite(value)||value<0)throw new Error(`Invalid balance number: ${path}`);
    return;
  }
  if(value===null&&path.endsWith('.projectile'))return;
  if(value&&typeof value==='object'){
    for(const [key,item] of Object.entries(value))validateNumbers(item,`${path}.${key}`);
    return;
  }
  throw new Error(`Expected numeric balance field: ${path}`);
}
validateNumbers(balance.shared,'shared');
validateNumbers(balance.world,'world');
if(WORLD_COMBAT.turretCombat.projectileSpeed<=0||WORLD_COMBAT.turretCombat.projectileRadius<=0||WORLD_COMBAT.minionAi.minSlowMultiplier<=0||WORLD_COMBAT.minionAi.minSlowMultiplier>1)throw new Error('Invalid world combat config');
validateNumbers(balance.minions,'minions');
validateNumbers(MINION_WAVES,'minionWaves');
if(![MINION_WAVES.meleeCount,MINION_WAVES.casterCount,MINION_WAVES.cannonEvery].every(n=>Number.isInteger(n)&&n>0)||CANNON_FARM_MULTIPLIER<1)throw new Error('Invalid minion wave configuration');
for(const [kind,m] of Object.entries(balance.minions)){
  if(m.radius<=0||m.hp<=0||m.as<=0||m.animationSeconds<=0)throw new Error('Invalid minion stats: '+kind);
}
validateNumbers(balance.progression,'progression');
if(!(GROWTH_WEIGHTS.kill>GROWTH_WEIGHTS.turretKill&&GROWTH_WEIGHTS.turretKill>GROWTH_WEIGHTS.assist&&GROWTH_WEIGHTS.assist>GROWTH_WEIGHTS.turretAssist&&GROWTH_WEIGHTS.turretAssist>0))throw new Error('Invalid growth reward order');
const POSITIVE_PARAM_KEY=/(Spacing|Interval|Tick|tickSeconds|Duration|duration|Speed|speed|Count|count|Waves|waves|Spheres|Range|range|RechargeCd|rechargeCd|Threshold|threshold|ForMax|MaxDistance|DecaySeconds|MaxStacks|CorridorRadius|corridorRadius|BranchRadius|branchRadius|Delay|delay)$/;
export function validateSkillParams(id:string,key:string,params:Record<string,number|number[]>):void{
  validateNumbers(params,`${id}.${key}.params`);
  for(const [field,val] of Object.entries(params)){
    if(Array.isArray(val)&&val.length!==(key==='R'?3:5))throw new Error(`Invalid rank table: ${id}.${key}.${field}`);
    if(POSITIVE_PARAM_KEY.test(field)){
      const values=Array.isArray(val)?val:[val];
      if(values.some(n=>typeof n!=='number'||n<=0))throw new Error(`Expected positive balance field: ${id}.${key}.params.${field}`);
    }
  }
  const num=(name:string)=>typeof params[name]==='number'?params[name] as number:undefined;
  const spacing=num('fissureSpacing'),range=num('range');
  if(spacing!==undefined&&range!==undefined&&range/spacing>64)throw new Error(`Too many segments: ${id}.${key}.params.fissureSpacing`);
  const duration=num('duration'),firstWaveDelay=num('firstWaveDelay');
  if(duration!==undefined&&firstWaveDelay!==undefined&&duration<=firstWaveDelay)throw new Error(`Invalid wave timing: ${id}.${key}`);
  const tap=num('tapThreshold'),charge=num('chargeSeconds');
  if(tap!==undefined&&charge!==undefined&&charge<=tap)throw new Error(`Invalid charge timing: ${id}.${key}`);
}
export function validateLateGrowth(id:string,value:unknown):void{
  if(!value||typeof value!=='object')throw new Error('Invalid late growth config: '+id);
  const g=value as Record<string,unknown>;
  if(typeof g.afterLevel!=='number'||!Number.isInteger(g.afterLevel)||g.afterLevel<1||g.afterLevel>=18)
    throw new Error('Invalid late growth threshold: '+id);
  for(const field of ['hpPerLevel','armorPerLevel','mrPerLevel']){
    const n=g[field];
    if(typeof n!=='number'||!Number.isFinite(n)||n<0)throw new Error(`Invalid late growth field: ${id}.${field}`);
  }
}
for(const [id,hero] of Object.entries(balance.champions)){
  validateNumbers(hero.baseStats,`${id}.baseStats`);validateNumbers(hero.basicAttack,`${id}.basicAttack`);validateNumbers(hero.growth,`${id}.growth`);
  if(hero.baseStats.hp<=0||hero.basicAttack.as<=0||hero.baseStats.radius<=0||hero.basicAttack.animationSeconds<=0)throw new Error(`Invalid base stats: ${id}`);
  if('lateGrowth' in hero.baseStats)validateLateGrowth(id,hero.baseStats.lateGrowth);
  for(const [key,skill] of Object.entries(hero.skills)){
    validateSkillParams(id,key,skill.params as Record<string,number|number[]>);
  }
}
if(VI_Q.minDist>VI_Q.maxDist||VI_Q.maxPowerTime<=0||VI_Q.maxPowerTime>VI_Q.maxChargeTime||VI_Q.dashSpeed<=0||VAYNE_Q.dashSpeed<=0||MALPHITE_R.dashSpeed<=0||VI_R.chaseSpeed<=0||VI_P.maxLevel<=1||VI_E.maxCharges<1)throw new Error('Invalid skill geometry/timing');

// UI labels are generated from the same parameters, not duplicated constants.
export function formatBalanceText(template:string,params:Record<string,unknown>):string{
  return template.replace(/\{(pct:)?([A-Za-z0-9_]+)\}/g,(_match,pct:string|undefined,key:string)=>{
    const value=params[key];if(value===undefined)throw new Error(`Missing balance display field: ${key}`);
    const render=(n:unknown)=>typeof n==='number'?String(Number((pct?n*100:n).toFixed(2)))+(pct?'%':''):String(n);
    return Array.isArray(value)?value.map(render).join('/'):render(value);
  });
}
export function getChampionCatalog(){
  return Object.fromEntries(Object.entries(balance.champions).map(([id,hero])=>[id,{
    id,name:hero.name,title:hero.title,role:hero.role,range:hero.basicAttack.range,
    skills:Object.fromEntries(Object.entries(hero.skills).map(([key,s])=>[key,{
      key,name:s.display.name,shortDesc:formatBalanceText(s.display.shortDesc,s.params),
      details:formatBalanceText(s.display.details,s.params),stats:formatBalanceText(s.display.stats,s.params),castType:s.display.castType,
    }])),
  }]));
}

// Check that each UI template points at a valid config field during startup.
getChampionCatalog();

export function canLevelUpSkill(
  level: number,
  ranks: { Q: number; W: number; E: number; R: number },
  skillPoints: number,
  skill: 'Q' | 'W' | 'E' | 'R'
): boolean {
  if (skillPoints <= 0) return false;
  if (skill === 'R') {
    const maxR = level >= 16 ? 3 : level >= 11 ? 2 : level >= 6 ? 1 : 0;
    return ranks.R < maxR;
  }
  const cur = ranks[skill];
  if (cur >= 5) return false;
  // Standard LOL max rank gate per level: ceil(level / 2), capped at 5
  const maxByLv = Math.min(5, Math.ceil(level / 2));
  return cur < maxByLv;
}

export interface SkillGeometry {
  kind: 'target' | 'dash' | 'ground' | 'area' | 'empower' | 'line' | 'cone';
  range: number;
  radius?: number;
  minRange?: number;
  halfAngle?: number;
  bonusRange?: number;
  corridorRadius?: number;
  closeRadius?:number;
  secondaryRange?:number;
  knockbackDistance?:number;
  trapCount?:number;
  trapSpacing?:number;
  innerRadius?:number;
  laneSnapAngleDeg?:number;
  branchRadius?:number;
  branchCount?:number;
  shieldOffset?:number;
  shieldHalfWidth?:number;
  wallMargin?:number;
}

export function getSkillGeometry(champion: ChampionId, skill: 'Q' | 'W' | 'E' | 'R'): SkillGeometry | undefined {
  if (champion === 'vayne') {
    if (skill === 'Q') return { kind: 'dash', range: VAYNE_Q.dashDist };
    if (skill === 'E') return { kind: 'target', range: VAYNE_E.range,knockbackDistance:VAYNE_E.knockbackDist };
  } else if (champion === 'malphite') {
    if (skill === 'Q') return { kind: 'target', range: MALPHITE_Q.range };
    if (skill === 'W') return { kind: 'empower', range: MALPHITE_W.coneLength, halfAngle: MALPHITE_W.coneHalfAngle, bonusRange: MALPHITE_W.bonusRange };
    if (skill === 'E') return { kind: 'area', range: MALPHITE_E.radius };
    if (skill === 'R') return { kind: 'ground', range: MALPHITE_R.range, radius: MALPHITE_R.radius };
  } else if(champion==='vi') {
    if (skill === 'Q') return { kind: 'dash', range: VI_Q.maxDist, minRange: VI_Q.minDist, corridorRadius: VI_Q.corridorRadius };
    if (skill === 'E') return { kind: 'empower', range: VI_E.coneLength, halfAngle: VI_E.coneHalfAngle, bonusRange: VI_E.bonusRange };
    if (skill === 'R') return { kind: 'target', range: VI_R.range, corridorRadius: VI_R.pathHitRadius };
  }else{
    const s=genericSkill(champion,skill),kind=s.geometryKind;
    if(!kind)return undefined;
    const n=(key:string)=>typeof s.params[key]==='number'?s.params[key] as number:undefined;
    return {kind,range:n('range')??n('radius')??basicAttackOf(champion).range,radius:n('radius'),
      corridorRadius:n('corridorRadius'),closeRadius:n('closeRadius'),secondaryRange:n('slashRange')??n('lineRange'),knockbackDistance:n('knockbackDistance'),halfAngle:n('coneHalfAngleDeg')===undefined?undefined:n('coneHalfAngleDeg')!*Math.PI/180,bonusRange:n('bonusRange'),trapCount:n('trapCount'),trapSpacing:n('spacing'),innerRadius:n('innerRadius'),laneSnapAngleDeg:n('laneSnapAngleDeg'),branchRadius:n('branchRadius'),branchCount:n('branchCount'),shieldOffset:n('shieldOffset'),shieldHalfWidth:n('shieldHalfWidth'),...(champion==='braum'&&skill==='R'?{wallMargin:0}:{})};
  }
}
