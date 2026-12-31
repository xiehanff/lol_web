import type { SnapshotSkillState, SkillKey, CCType } from './protocol.js';
import type { CombatUnit, ComputedStats, GameRoomContext, PlayerEntity, MinionEntity, StructureEntity } from './types.js';

export type PlayerOrder='move'|'attack'|'attack_move'|'stop';
export interface HeroKit {
  cast(room:GameRoomContext,p:PlayerEntity,skill:SkillKey,tx:number,ty:number,rIdx:number,targetId?:string):boolean;
  reset?(p:PlayerEntity):void;
  onLeaveCombat?(room:GameRoomContext,p:PlayerEntity):void;
  /** Called when hard control or silence is successfully applied, even below one tick. */
  onCastInterrupted?(room:GameRoomContext,p:PlayerEntity):void;
  tick?(room:GameRoomContext,p:PlayerEntity,dt:number):void;
  modifyStats?(p:PlayerEntity,stats:ComputedStats):void;
  prepareAttack?(room:GameRoomContext,p:PlayerEntity,target:CombatUnit):boolean;
  onAttack?(room:GameRoomContext,p:PlayerEntity,target:CombatUnit):{damage?:number;resolveDamage?:(target:CombatUnit)=>number;onHit?:(target:CombatUnit,dealt:number)=>void;visual?:string;projectileRadius?:number;projectileSpeed?:number}|void;
  canAttack?(p:PlayerEntity):boolean;
  canMove?(p:PlayerEntity):boolean;
  canReceiveOrders?(p:PlayerEntity):boolean;
  onOrder?(p:PlayerEntity,order:PlayerOrder):void;
  untargetable?(p:PlayerEntity):boolean;
  canCastWhileControlled?(p:PlayerEntity,skill:SkillKey):boolean;
  requiresMobility?(p:PlayerEntity,skill:SkillKey):boolean;
  minHealth?(p:PlayerEntity):number;
  onAttackHit?(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,critical:boolean):void;
  onAllyDamage?(room:GameRoomContext,p:PlayerEntity,attacker:PlayerEntity,target:CombatUnit,amount:number,sourceTag:string,basicAttackHit:boolean):void;
  onNearbyCast?(room:GameRoomContext,p:PlayerEntity,caster:PlayerEntity,skill:SkillKey):void;
  onStructureTakedown?(room:GameRoomContext,p:PlayerEntity,turret:StructureEntity,event:'turretKill'|'turretAssist'):void;
  modifyCCDuration?(p:PlayerEntity,type:Exclude<CCType,null>,duration:number):number;
  onTakedown?(room:GameRoomContext,p:PlayerEntity,victim:PlayerEntity,event:'kill'|'assist'):void;
  onMinionKill?(room:GameRoomContext,p:PlayerEntity,victim:MinionEntity):void;
  modifyOutgoingDamage?(room:GameRoomContext,p:PlayerEntity,target:CombatUnit,amount:number,sourceTag:string,dmgType:'physical'|'magic'|'true'):number;
  beforeDamage?(room:GameRoomContext,p:PlayerEntity,amount:number,attacker:CombatUnit|null,sourceTag:string,dmgType:'physical'|'magic'|'true'):number;
  afterDamage?(room:GameRoomContext,p:PlayerEntity,attacker:CombatUnit|null,amount:number,sourceTag:string):void;
  passive?(p:PlayerEntity):{cd:number;maxCd:number;active:boolean;stacks?:number;maxStacks?:number;timer?:number;bonusDamage?:number;bonusRange?:number};
  skillState?(p:PlayerEntity,skill:SkillKey):Partial<SnapshotSkillState>;
}
