/** The snapshot's shield includes its magic-only portion. Use cumulative
 * boundaries so rounding the world bar cannot create gaps or overdraw. */
export function healthBarLayout(hp:number,maxHp:number,shield:number,magicShield=0){
  const health=Math.max(0,hp);
  const totalShield=Math.max(0,shield);
  const magic=Math.max(0,Math.min(totalShield,magicShield));
  const ordinary=totalShield-magic;
  // A full-health hero can still carry shields; preserve their visible width.
  const capacity=Math.max(1,maxHp,health+totalShield);
  return {
    capacity,ordinary,magic,
    healthEnd:health/capacity,
    ordinaryEnd:(health+ordinary)/capacity,
    magicEnd:(health+totalShield)/capacity,
  };
}
export const HEALTH_SHIELD_COLOR='#f8fafc';
export const MAGIC_SHIELD_COLOR='#b48cf6';
