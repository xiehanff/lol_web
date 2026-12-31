import {parsePacket,isBattlePacket} from './packetValidation.js';
import {sendBattleJoined} from './roomLifecycle.js';
import {startPantheonQ,aimPantheonQ,isPantheonQCharging} from './pantheonSkills.js';
import {castSummoner,normalizeSummoners} from './summonerSpells.js';
import {heroKitFor} from './heroKits.js';
import { WebSocket } from 'ws';
import {cancelFollow} from './skillFollow.js';
import {clearTrainingDummies,handleDevCommand,refreshTrainingResources} from './training.js';
import {
  CHAMPIONS,
  VI_E,
  canLevelUpSkill,
  isChampionId,
  type ChampionId
} from './champions.js';
import {
  computeStats,
  getStructureInvulnerable
} from './combat.js';
import {
  teamThemeColor
} from './constants.js';
import type {
  ClientMessage,
  LobbyPlayerDTO
} from './protocol.js';
import {
  clampToBridge,
  executeCast,
  releaseViQ
} from './skills.js';

import type { GameRoom } from './gameRoom.js';

export function handleDisconnect(ctx: GameRoom, playerId: string): void {
    ctx.inputs.clear(playerId);
    const leaving=ctx.players.get(playerId);if(leaving)heroKitFor(leaving.championId)?.onLeaveCombat?.(ctx,leaving);
    clearTrainingDummies(ctx,playerId);
    ctx.players.delete(playerId);
    ctx.projectiles=ctx.projectiles.filter(pr=>pr.ownerId!==playerId&&pr.targetId!==playerId);
    for(const p of ctx.players.values()){p.recentDamagers.delete(playerId);p.recentAssistants.delete(playerId);p.recentVictimsDamaged.delete(playerId);}
    ctx.rematchVotes.delete(playerId);
    ctx.broadcastLobby();
  }

export function handleMessage(ctx: GameRoom, playerId: string, raw: string): void {
    const p = ctx.players.get(playerId);
    if (!p) return;
    const packet=parsePacket(raw);
    if(!packet||!isBattlePacket(packet)||p.trainingDummy)return;
    applyBattleMessage(ctx,playerId,packet);
}

export function applyBattleMessage(ctx:GameRoom,playerId:string,msg:ClientMessage):void{
    const p=ctx.players.get(playerId);
    if(!p||p.trainingDummy)return;
    if(msg.type==='dev_level'||msg.type==='dev_max_skills'||msg.type==='dev_options'||msg.type==='dev_restore'||msg.type==='dev_dummy'||msg.type==='dev_clear_dummies'){
      handleDevCommand(ctx,p,msg);return;
    }
    if (msg.type === 'ping') {
      ctx.sendJson(p.ws, { type: 'pong', t: msg.t });
      return;
    }

    if (msg.type === 'change_color') return; // Legacy packet: fixed faction colors.

    if (msg.type === 'join') {
      // Reject duplicate joins during a match; do not reset health/cooldowns or change loadout.
      if(p.joined||ctx.matchState==='ended')return;
      const safeName = String(msg.username ?? '').trim().slice(0, 14) || `召唤师${p.id.slice(2)}`;
      const champId: ChampionId =
        isChampionId(msg.championId)
          ? msg.championId
          : 'vayne';
      p.summoners=normalizeSummoners(msg.summoners);
      p.username = safeName;
      p.championId = champId;
      p.championName = CHAMPIONS[champId].name;
      p.team = msg.team === 'blue' || msg.team === 'red' ? msg.team : ctx.pickAutoTeam();
      p.themeColor = teamThemeColor(p.team);
      const firstJoin = !Array.from(ctx.players.values()).some(other => other.id !== p.id && other.joined&&!other.trainingDummy);
      p.joined = true;

      if (firstJoin) {
        ctx.resetWorld();
      } else {
        ctx.resetPlayerForMatch(p);
      }

      sendBattleJoined(ctx,p);
      ctx.broadcastLobby();
      return;
    }

    if (msg.type === 'rematch') {
      if (ctx.matchState === 'ended' && p.joined) {
        ctx.rematchVotes.add(p.id);
        const joinedCount = Array.from(ctx.players.values()).filter((x) => x.joined&&!x.trainingDummy).length;
        // Start immediately when >= 1/2 or solo player votes
        if (ctx.rematchVotes.size >= Math.max(1, Math.ceil(joinedCount / 2))) {
          ctx.resetWorld();
        }
      }
      return;
    }

    if (!p.joined || ctx.matchState === 'ended') return;

    if (msg.type === 'level_up') {
      if (['Q', 'W', 'E', 'R'].includes(msg.skill) && canLevelUpSkill(p.level, p.ranks, p.skillPoints, msg.skill)) {
        p.ranks[msg.skill] += 1;
        p.skillPoints -= 1;
        if (p.championId === 'vi' && msg.skill === 'E' && p.ranks.E === 1) {
          p.viECharges = VI_E.maxCharges;
        }
        computeStats(p, ctx);
        ctx.emitEffect({
          kind: 'text',
          x: p.x,
          y: p.y - 54,
          text: `${msg.skill} Lv.${p.ranks[msg.skill]}`,
          color: '#fde047',
        },{subjectId:p.id});
      }
      return;
    }

    // Skill points remain spendable while waiting to respawn.
    if (!p.alive || (p.charm&&msg.type!=='cast'&&msg.type!=='cast_summoner'&&!(p.championId==='vi'&&msg.type==='cast_release'))) return;
    if(msg.type==='cast_summoner'){castSummoner(ctx,p,msg.slot,msg.targetX,msg.targetY,msg.targetId);return;}
    const kit=heroKitFor(p.championId);
    if((msg.type==='move'||msg.type==='attack'||msg.type==='attack_move'||msg.type==='stop')&&kit?.canReceiveOrders?.(p)===false)return;

    if (msg.type === 'move') {
      if (!Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
      kit?.onOrder?.(p,'move');
      if(p.dash)p.dash.resumeAttackTargetId=undefined;
      p.resumeAttackOnlyInRange=false;cancelFollow(p);
      p.moveTarget = clampToBridge(ctx, msg.x, msg.y, p.radius);
      p.attackTargetId = null;
      p.attackMoveTarget = null;
      p.pendingCast = null;
      if(p.aaWindup>0){p.animTimer=0;p.anim='idle';}
      p.aaWindup = 0;
      p.aaWindupTargetId = null;
      return;
    }

    if (msg.type === 'attack') {
      const target = ctx.getUnit(msg.targetId);
      if (!target || target.team === p.team || !target.alive || (target.kind==='structure'&&getStructureInvulnerable(ctx,target))) return;
      if (target.kind === 'player' && !ctx.isEnemyVisibleToTeam(target, p.team)) return;
      kit?.onOrder?.(p,'attack');
      if(p.dash)p.dash.resumeAttackTargetId=undefined;
      p.resumeAttackOnlyInRange=false;cancelFollow(p);
      if(p.aaWindupTargetId&&p.aaWindupTargetId!==target.id){p.aaWindup=0;p.aaWindupTargetId=null;p.aaEmpoweredSnapshot=false;p.animTimer=0;p.anim='idle';}
      p.attackTargetId = target.id;
      p.attackMoveTarget = null;
      p.moveTarget = null;
      p.pendingCast = null;
      return;
    }

    if (msg.type === 'attack_move') {
      if (!Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
      kit?.onOrder?.(p,'attack_move');
      if(p.dash)p.dash.resumeAttackTargetId=undefined;
      p.resumeAttackOnlyInRange=false;cancelFollow(p);
      p.attackMoveTarget = clampToBridge(ctx, msg.x, msg.y, p.radius);
      p.moveTarget = clampToBridge(ctx, msg.x, msg.y, p.radius);
      p.attackTargetId = null;
      p.pendingCast = null;
      return;
    }

    if (msg.type === 'stop') {
      kit?.onOrder?.(p,'stop');
      if(p.dash)p.dash.resumeAttackTargetId=undefined;
      p.resumeAttackOnlyInRange=false;cancelFollow(p);
      p.moveTarget = null;
      p.attackTargetId = null;
      p.attackMoveTarget = null;
      p.pendingCast = null;
      if(p.aaWindup>0){p.animTimer=0;p.anim='idle';}
      p.aaWindup = 0;
      p.aaWindupTargetId = null;
      return;
    }

    if (msg.type === 'cast') {
      if(p.championId==='akali'&&msg.skill==='R'){const recast=(p.heroState.akaliR??0)>0;if(msg.castPhase!==(recast?'akali_r2':'akali_r1')||(recast&&msg.targetId!==undefined))return;}
      if(p.championId==='leesin'&&msg.skill==='Q'){const mark=kit?.skillState?.(p,'Q').markedCast;if(msg.castPhase!==(mark?'lee_q2':'lee_q1')||(mark&&msg.targetId!==mark.targetId))return;}
      if(p.championId==='janna'&&msg.skill==='Q'){const charging=!!kit?.skillState?.(p,'Q').active;if(msg.castPhase!==(charging?'janna_q_release':'janna_q_charge'))return;}
      if(p.championId==='syndra'&&msg.skill==='W'){const held=!!kit?.skillState?.(p,'W').heldKind;if(msg.castPhase!==(held?'throw':'pickup'))return;}
      refreshTrainingResources(p);
      executeCast(ctx, p, msg.skill, msg.targetX, msg.targetY, msg.targetId);
      return;
    }

    if (msg.type === 'cast_start') {
      refreshTrainingResources(p);
      if(msg.skill==='Q'&&p.championId==='pantheon'){startPantheonQ(ctx,p,msg.targetX,msg.targetY);}
      else if (msg.skill === 'Q' && p.championId === 'vi') {
        executeCast(ctx, p, 'Q', msg.targetX, msg.targetY);
      }
      return;
    }

    if (msg.type === 'cast_aim') {
      if(p.championId==='pantheon'){aimPantheonQ(p,msg.targetX,msg.targetY);return;}
      if (p.viQCharging && Number.isFinite(msg.targetX) && Number.isFinite(msg.targetY)) {
        p.viQAimX = msg.targetX;
        p.viQAimY = msg.targetY;
        p.facing = Math.atan2(msg.targetY - p.y, msg.targetX - p.x);
      }
      return;
    }

    if (msg.type === 'cast_release') {
      if(msg.skill==='Q'&&p.championId==='pantheon'){if(isPantheonQCharging(p)&&Number.isFinite(msg.targetX)&&Number.isFinite(msg.targetY))executeCast(ctx,p,'Q',msg.targetX,msg.targetY);return;}
      if (msg.skill === 'Q' && p.championId === 'vi' && p.viQCharging) {
        executeCast(ctx,p,'Q',msg.targetX,msg.targetY);
      }
      return;
    }


  }

export function getLobbyPlayers(ctx: GameRoom): LobbyPlayerDTO[] {
    const out: LobbyPlayerDTO[] = [];
    for (const p of ctx.players.values()) {
      if(p.trainingDummy)continue;
      out.push({
        id: p.id,
        username: p.username,
        championId: p.championId,
        championName: p.championName,
        team: p.team,
        themeColor: p.themeColor,
        joined: p.joined,
      });
    }
    return out;
  }

export function broadcastLobby(ctx: GameRoom): void {
    const msg = {
      type: 'lobby_update',
      players: ctx.getLobbyPlayers(),
      usedColorIds: Array.from(ctx.getUsedColorIds()),
    };
    for (const p of ctx.players.values()) ctx.sendJson(p.ws,msg);
  }
