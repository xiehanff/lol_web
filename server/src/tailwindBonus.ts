import config from './config/janna.json' with {type:'json'};
import type {GameRoomContext,PlayerEntity} from './types.js';

const P=config.skills.P.params;
// Both directions of Tailwind use actual movement intent; multiple Jannas do
// not stack. Keep this a pure stat calculation, not a repeated timed buff.
export function tailwindBonus(p:PlayerEntity,room?:GameRoomContext):number{
  if(!room||!p.alive||!p.moveTarget)return 0;
  const dx=p.moveTarget.x-p.x,dy=p.moveTarget.y-p.y,d=Math.hypot(dx,dy);
  if(d<1)return 0;
  for(const ally of room.players.values()){
    if(!ally.joined||!ally.alive||ally.id===p.id||ally.team!==p.team||ally.trainingDummy||
      (p.championId!=='janna'&&ally.championId!=='janna'))continue;
    const ax=ally.x-p.x,ay=ally.y-p.y,dist=Math.hypot(ax,ay);
    if(dist>0&&dist<=P.radius&&(ax*dx+ay*dy)/(dist*d)>=P.forwardDot)return P.moveSpeedPct;
  }
  return 0;
}
