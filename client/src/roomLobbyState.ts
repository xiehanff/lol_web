import type {RoomState,RoomSummary} from './protocol';

export function roomActions(room:RoomState|null,guestId:string|null){
  const me=room?.members.find(m=>m.guestId===guestId);
  const host=!!me&&room?.hostId===guestId;
  const waiting=room?.status==='waiting',late=room?.status==='playing'&&!me?.playerId;
  const allReady=!!room?.members.length&&room.members.every(m=>m.connected&&m.ready);
  return {
    me,host,waiting,late:!!late,
    canConfig:!!me&&me.connected&&(waiting&&!me.ready||late),
    canReady:!!me&&me.connected&&waiting&&!room?.training,
    canStart:host&&waiting&&(room?.training?!!me?.connected:allReady),
    canEnter:!!me&&me.connected&&late,
    allReady,
  };
}

export function joinableRoom(room:RoomSummary):boolean{
  return room.status!=='ended'&&(room.status==='playing'&&!!room.canResume||room.memberCount<room.maxMembers);
}

export const roomStatusLabels={waiting:'等待开局',playing:'对战中',ended:'已结束'} as const;
