import {isChampionId} from './champions.js';
import {normalizeSummoners} from './summonerSpells.js';
import type {ClientMessage} from './protocol.js';
import type {LobbyClientMessage} from './lobbyProtocol.js';

type Packet=Record<string,unknown>;
export const MAX_PAYLOAD=16*1024;
const str=(v:unknown,max=128):v is string=>typeof v==='string'&&v.length<=max;
const optionalStr=(v:unknown,max=128)=>v===undefined||str(v,max);
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const coordinate=(v:unknown)=>finite(v)&&Math.abs(v)<=100000;
const optionalCoord=(v:unknown)=>v===undefined||coordinate(v);
const skill=(v:unknown)=>typeof v==='string'&&['Q','W','E','R'].includes(v);
const team=(v:unknown)=>v==='blue'||v==='red'||v==='auto';
const summoners=(v:unknown)=>Array.isArray(v)&&v.length===2&&normalizeSummoners(v).every((id,i)=>id===v[i]);
export function parsePacket(raw:string):Packet|null{
  if(Buffer.byteLength(raw)>MAX_PAYLOAD)return null;
  try{const value:unknown=JSON.parse(raw);return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Packet:null;}
  catch{return null;}
}
export function isLobbyPacket(m:Packet):m is Packet&LobbyClientMessage{
  switch(m.type){
    case 'hello':return optionalStr(m.resumeToken,128)&&optionalStr(m.recoverToken,128);
    case 'guest_name':return str(m.username,128);
    case 'room_create':return optionalStr(m.name,128)&&(m.training===undefined||typeof m.training==='boolean');
    case 'room_join':return str(m.roomId,128);
    case 'room_config':return (m.team===undefined||team(m.team))&&(m.championId===undefined||isChampionId(m.championId))&&
      (m.summoners===undefined||summoners(m.summoners))&&optionalStr(m.preferredColorId);
    case 'room_ready':return typeof m.ready==='boolean';
    case 'room_loaded':return str(m.loadingId,128);
    case 'room_start':case 'room_leave':case 'room_list_request':return true;
    default:return false;
  }
}
export function isBattlePacket(m:Packet):m is Packet&ClientMessage&{seq?:number}{
  if(m.seq!==undefined&&(!Number.isSafeInteger(m.seq)||Number(m.seq)<1))return false;
  switch(m.type){
    // Direct GameRoom use stays available to isolated tests; the coordinator blocks join/change_color.
    case 'join':return typeof m.username==='string'&&str(m.username,128)&&typeof m.championId==='string'&&team(m.team)&&
      optionalStr(m.preferredColorId)&&(m.summoners===undefined||summoners(m.summoners));
    case 'change_color':return str(m.colorId);
    case 'move':case 'attack_move':return coordinate(m.x)&&coordinate(m.y);
    case 'attack':return str(m.targetId);
    case 'stop':case 'rematch':case 'dev_max_skills':case 'dev_restore':case 'dev_clear_dummies':return true;
    case 'ping':return finite(m.t);
    case 'level_up':return skill(m.skill);
    case 'cast':return skill(m.skill)&&optionalCoord(m.targetX)&&optionalCoord(m.targetY)&&optionalStr(m.targetId)&&
      (m.castPhase===undefined||typeof m.castPhase==='string'&&['pickup','throw','lee_q1','lee_q2','akali_r1','akali_r2','janna_q_charge','janna_q_release'].includes(m.castPhase));
    case 'cast_start':case 'cast_release':return m.skill==='Q'&&coordinate(m.targetX)&&coordinate(m.targetY);
    case 'cast_aim':return coordinate(m.targetX)&&coordinate(m.targetY);
    case 'cast_summoner':return (m.slot==='D'||m.slot==='F')&&optionalCoord(m.targetX)&&optionalCoord(m.targetY)&&optionalStr(m.targetId);
    case 'dev_level':return finite(m.level);
    case 'dev_options':return typeof m.noCooldown==='boolean'&&typeof m.infiniteResource==='boolean';
    case 'dev_dummy':return coordinate(m.x)&&coordinate(m.y);
    default:return false;
  }
}
