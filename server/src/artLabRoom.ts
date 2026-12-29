import {WORLD_W,LANE_Y} from './constants.js';
import type {GameRoom} from './gameRoom.js';

/** Only the explicit loopback art-lab server calls this for private training.
 * Preserve the real map, collision, hero skills, damage and authoritative clock. */
export function prepareArtLabRoom(game:GameRoom):void{
  game.minions.clear();
  game.nextWaveTime=Infinity;
  for(const p of game.players.values()){
    p.x=WORLD_W/2-180;p.y=LANE_Y;
  }
}
