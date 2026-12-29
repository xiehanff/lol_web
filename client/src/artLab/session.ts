import type {ClientOutboundMessage} from '../clientMessages';
import type {ServerMessage} from '../network';
import type {ChampionId,RoomState,SnapshotPlayer} from '../protocol';

/** Drives only the normal private training-room protocol. No fake casts or server bypass. */
export class ArtLabSession {
  private guestId='';
  private playerId='';
  private phase:'idle'|'create'|'configure'|'start'|'battle'|'error'='idle';
  private initialized=false;
  private ready=false;
  private readonly champion:ChampionId;
  private readonly color:string;
  private readonly send:(data:ClientOutboundMessage)=>void;
  private readonly status:(text:string)=>void;
  constructor(champion:ChampionId,color:string,send:(data:ClientOutboundMessage)=>void,status:(text:string)=>void){
    this.champion=champion;this.color=color;this.send=send;this.status=status;
  }
  receive(msg:ServerMessage){
    switch(msg.type){
      case 'lobby_welcome':
        this.guestId=msg.guestId;this.playerId='';this.initialized=false;this.ready=false;this.phase='idle';
        if(!msg.champions[this.champion]||!msg.availableColors.some(c=>c.id===this.color)){
          this.phase='error';this.status('无效的英雄或主题色');return;
        }
        this.room(msg.room);return;
      case 'room_state':this.room(msg.room);return;
      case 'lobby_error':this.phase='error';this.status(msg.message);return;
      case 'welcome':
        if(msg.devToolsEnabled)this.playerId=msg.playerId;
        return;
      case 'joined':
        if(msg.playerId===this.playerId){this.phase='battle';this.status('等待训练场初始化…');}
        return;
      case 'snapshot':{
        if(this.phase!=='battle'||this.ready||!msg.training)return;
        const me=msg.players.find(p=>p.id===this.playerId&&p.championId===this.champion);
        if(!me)return;
        if(!this.initialized){
          this.initialized=true;this.prepare(me);return;
        }
        if(me.level===18&&msg.training.noCooldown&&msg.training.infiniteResource&&msg.training.dummies===3){
          this.ready=true;this.status('已就绪：点击敌方假人普攻，鼠标指向后按 Q/W/E/R。');
        }
        return;
      }
    }
  }
  private room(room:RoomState|null){
    if(this.phase==='error'||this.phase==='battle')return;
    if(!room){
      if(this.phase!=='idle')return;
      this.phase='create';this.status('正在建立独立训练房…');this.send({type:'room_create',training:true});return;
    }
    // Fail closed if a server ever returns an unrelated room.
    if(!room.training||room.hostId!==this.guestId||room.members.length!==1){this.phase='error';this.status('不是独立训练房，停止自动操作。');return;}
    const me=room.members.find(m=>m.guestId===this.guestId);
    if(!me||room.status!=='waiting')return;
    if(me.championId!==this.champion||me.preferredColorId!==this.color||me.team!=='blue'){
      if(this.phase==='configure')return;
      this.phase='configure';this.send({type:'room_config',championId:this.champion,preferredColorId:this.color,team:'blue'});return;
    }
    if(this.phase==='start')return;
    this.phase='start';this.send({type:'room_start'});
  }
  private prepare(me:SnapshotPlayer){
    this.send({type:'dev_max_skills'});
    this.send({type:'dev_options',noCooldown:true,infiniteResource:true});
    this.send({type:'dev_dummy',x:me.x+105,y:me.y});
    this.send({type:'dev_dummy',x:me.x+250,y:me.y+85});
    this.send({type:'dev_dummy',x:me.x+390,y:me.y-85});
  }
}
