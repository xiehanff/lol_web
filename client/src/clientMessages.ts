import type {ClientPerformance} from './clientPerformance';
import type {LobbyClientMessage,SkillKey,SummonerSlot} from './protocol';

export type DevClientMessage=
  |{type:'dev_level';level:number}
  |{type:'dev_max_skills'}
  |{type:'dev_options';noCooldown:boolean;infiniteResource:boolean}
  |{type:'dev_restore'}
  |{type:'dev_dummy';x:number;y:number}
  |{type:'dev_clear_dummies'};

export type BattleClientMessage=
  |DevClientMessage
  |{type:'move';x:number;y:number}
  |{type:'attack';targetId:string}
  |{type:'attack_move';x:number;y:number}
  |{type:'stop'}
  |{type:'cast_summoner';slot:SummonerSlot;targetX?:number;targetY?:number;targetId?:string}
  |{type:'cast';skill:SkillKey;targetX?:number;targetY?:number;targetId?:string;castPhase?:'pickup'|'throw'|'lee_q1'|'lee_q2'|'akali_r1'|'akali_r2'|'janna_q_charge'|'janna_q_release'}
  |{type:'cast_start';skill:'Q';targetX:number;targetY:number}
  |{type:'cast_aim';targetX:number;targetY:number}
  |{type:'cast_release';skill:'Q';targetX:number;targetY:number}
  |{type:'level_up';skill:SkillKey}
  |{type:'rematch'}
  |{type:'ping';t:number};

export type ClientPerfMessage=NonNullable<ReturnType<ClientPerformance['take']>>;
export type ClientOutboundMessage=LobbyClientMessage|BattleClientMessage|ClientPerfMessage|{type:'snapshot_resync';epoch:number;lastTick:number|null};
