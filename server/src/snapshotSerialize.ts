import type {SnapshotPlayer,SnapshotSkillState} from './protocol.js';

export function remoteSkillSnapshot(s:SnapshotSkillState):SnapshotSkillState{
  const out:SnapshotSkillState={rank:s.rank,cd:0,maxCd:0,manaCost:0,canLevelUp:false};
  if(s.active){
    out.active=true;
    if(s.activeTimer!==undefined)out.activeTimer=s.activeTimer;
    if(s.activeDuration!==undefined)out.activeDuration=s.activeDuration;
    if(s.geometry!==undefined)out.geometry=s.geometry;
    if(s.chargeRatio!==undefined)out.chargeRatio=s.chargeRatio;
  }
  if(s.aimAngle!==undefined)out.aimAngle=s.aimAngle;
  if(s.charges!==undefined)out.charges=s.charges;
  if(s.maxCharges!==undefined)out.maxCharges=s.maxCharges;
  if(s.heldKind!==undefined)out.heldKind=s.heldKind;
  return out;
}

export function remotePlayerSnapshot(base:SnapshotPlayer,remoteSummoners:SnapshotPlayer['summonerSpells']):SnapshotPlayer{
  const {skills}=base;
  return {
    ...base,
    summonerSpells:remoteSummoners,
    skills:{
      Q:remoteSkillSnapshot(skills.Q),
      W:remoteSkillSnapshot(skills.W),
      E:remoteSkillSnapshot(skills.E),
      R:remoteSkillSnapshot(skills.R),
      passiveCd:0,
      passiveMaxCd:0,
      passiveActive:!!skills.passiveActive,
      ...(skills.passiveStacks!==undefined?{passiveStacks:skills.passiveStacks}:{}),
      ...(skills.passiveMaxStacks!==undefined?{passiveMaxStacks:skills.passiveMaxStacks}:{}),
    },
  };
}
