import type {RoomState,RoomSummary} from './protocol';

export function roomActions(room:RoomState|null,guestId:string|null){
  const me=room?.members.find(m=>m.guestId===guestId);
  const host=!!me&&room?.hostId===guestId;
  const waiting=room?.status==='waiting';
  const allReady=!!room?.members.length&&room.members.every(m=>m.connected&&m.ready);
  return {
    me,host,waiting,
    canConfig:!!me&&me.connected&&waiting&&!me.ready,
    canReady:!!me&&me.connected&&waiting&&!room?.training,
    canStart:host&&waiting&&(room?.training?!!me?.connected:allReady),
    allReady,
  };
}

export function joinableRoom(room:RoomSummary):boolean{
  return room.status==='waiting'&&room.memberCount<room.maxMembers||room.status==='playing'&&!!room.canResume;
}

export const roomStatusLabels={waiting:'等待开局',loading:'资源加载中',playing:'对战中',ended:'已结束'} as const;
