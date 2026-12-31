import type {ChampionId,getChampionCatalog} from './champions.js';
import type {getMapConfig,ThemeColorDef} from './constants.js';
import type {Team} from './protocol.js';
import type {SummonerId} from './summonerSpells.js';

export interface OnlinePlayer {guestId:string;username:string;}
export type RoomStatus='waiting'|'loading'|'playing'|'ended';
export interface RoomMember {
  guestId:string;username:string;team:Team;championId:ChampionId;
  summoners:[SummonerId,SummonerId];/** @deprecated Fixed team colors; ignored by server. */ preferredColorId?:string;
  ready:boolean;connected:boolean;loaded?:boolean;playerId?:string;
}
export interface RoomSummary {
  id:string;name:string;status:RoomStatus;hostId:string;
  memberCount:number;connectedCount:number;playingCount:number;maxMembers:number;canResume?:boolean;
}
export interface RoomState {
  id:string;name:string;status:RoomStatus;hostId:string;members:RoomMember[];
  revision:number;maxMembers:number;training?:boolean;loadingId?:string;
}
export type LobbyClientMessage=
  |{type:'hello';snapshotProtocol:number;resumeToken?:string;recoverToken?:string}
  |{type:'guest_name';username:string}
  |{type:'room_create';name?:string;training?:boolean}
  |{type:'room_join';roomId:string}
  |{type:'room_leave'}
  |{type:'room_config';team?:Team|'auto';championId?:ChampionId;summoners?:[SummonerId,SummonerId];/** @deprecated Fixed team colors; ignored by server. */ preferredColorId?:string}
  |{type:'room_ready';ready:boolean}
  |{type:'room_start'}|{type:'room_loaded';loadingId:string}|{type:'room_list_request'};
export type LobbyServerMessage=
  |{type:'lobby_welcome';snapshotProtocol:number;version:string;guestId:string;resumeToken:string;resumed:boolean;username:string;rooms:RoomSummary[];onlinePlayers:OnlinePlayer[];room:RoomState|null;champions:ReturnType<typeof getChampionCatalog>;mapConfig:ReturnType<typeof getMapConfig>;availableColors:ThemeColorDef[];devToolsEnabled:boolean}
  |{type:'room_list';rooms:RoomSummary[]}
  |{type:'online_players';players:OnlinePlayer[]}
  |{type:'room_state';room:RoomState|null}
  |{type:'guest_updated';username:string}
  |{type:'lobby_error';code:string;message:string;action?:string};
