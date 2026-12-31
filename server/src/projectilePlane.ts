// Free-flight projectiles share the caster-centered collision plane and a fixed
// screen elevation. The actual pointer commits a ray from the body center.
// Weapon anchors are cosmetic metadata only, never part of ray construction.
// Ground-landing spells are separate.
export const PROJECTILE_HEIGHT=40;
type Point={x:number;y:number};
type Anchor=readonly [number,number];
type Profile=readonly [Anchor,Anchor,Anchor];
const profiles:Readonly<Record<string,Profile>>={
  ahri_q_out:[[-1,-41],[13,-41],[15,-46]],
  ahri_e:[[22,-37],[13,-41],[15,-46]],
  akali_e:[[32,-45],[11,-40],[15,-44]],
  ashe_r:[[35,-38],[35,-40],[-40,-40]],
  ashe_w:[[27,-41],[17,-51],[-22,-43]],
  blitz_hook:[[42,-24],[17,-38],[20,-44]],
  jinx_w:[[32,-45],[23,-28],[20,-48]],
  jinx_r:[[39,-40],[26,-27],[25,-54]],
  leesin_q:[[32,-52],[9,-39],[13,-45]],
  leona_e:[[44,-30],[-37,-23],[41,-44]],
  lucian_w:[[32,-48],[16,-41],[-29,-48]],
  lux_q:[[42,-37],[12,-45],[13,-50]],
  lux_w:[[20,-44],[12,-45],[13,-50]],
  morgana_q:[[28,-43],[12,-43],[13,-48]],
  swain_e_out:[[24,-33],[12,-43],[15,-50]],
  veigar_q:[[38,-31],[10,-44],[13,-49]],
  summoner_snowball:[[0,-40],[0,-40],[0,-40]],
};
const skillVisuals:Readonly<Record<string,string>>={
  ahri_Q:'ahri_q_out',ahri_E:'ahri_e',akali_E:'akali_e',ashe_W:'ashe_w',ashe_R:'ashe_r',
  blitzcrank_Q:'blitz_hook',braum_Q:'braum_q',jinx_W:'jinx_w',jinx_R:'jinx_r',
  leesin_Q:'leesin_q',leona_E:'leona_e',lucian_W:'lucian_w',lucian_R:'lucian_r',
  ezreal_Q:'ezreal_q',ezreal_W:'ezreal_w',ezreal_R:'ezreal_r',lux_Q:'lux_q',lux_W:'lux_w',lux_R:'lux_r',morgana_Q:'morgana_q',pantheon_Q:'pantheon_q_throw',
  swain_E:'swain_e_out',veigar_Q:'veigar_q',talon_W:'talon_w_out',
};
export function projectileSkillVisual(hero:string,skill:string,transformed=false):string|undefined{
  if(hero==='swain'&&skill==='E'&&transformed)return 'swain_r_e_out';
  return skillVisuals[hero+'_'+skill];
}
// Directional body-plane effects also share pointer projection even when
// the server applies an instantaneous cone/line rather than a projectile.
const bodyLineSkills=new Set(['missfortune_R','akali_Q','swain_Q','xinzhao_W','annie_W']);
export function usesBodyAim(hero:string,skill:string):boolean{
  return !!projectileSkillVisual(hero,skill)||bodyLineSkills.has(hero+'_'+skill);
}
export const projectedReturn=(visual:string)=>visual==='ahri_q_return'||visual==='lux_w_return'||visual==='swain_e_return'||visual==='talon_w_return'||visual==='talon_r_return';
const directions=['down','right','up','left'] as const;
type Direction=typeof directions[number];
function artDirection(angle:number):Direction{
  const x=Math.cos(angle),y=Math.sin(angle);
  return Math.abs(x)>=Math.abs(y)?x<0?'left':'right':y<0?'up':'down';
}
// Measured authored R cells (320 grid, 92 world units). Both barrels use
// the same locked direction, never converge/cross at the cursor.
const lucianTips:Record<Direction,readonly [Anchor,Anchor]>={
  down:[[121,150],[195,150]],right:[[287,133],[282,159]],up:[[139,18],[182,18]],left:[[29,132],[31,158]],
};
// Measured on the authored 320px Swain demon detail cells, with the
// same 138-world-unit display size and foot pivot as the renderer.
const demonTips:Record<'AA'|'Q'|'E',Record<Direction,Anchor>>={
 AA:{down:[211,180],right:[282,139],up:[258,127],left:[52,138]},
 Q:{down:[219,151],right:[294,124],up:[251,120],left:[31,120]},
 E:{down:[244,146],right:[287,120],up:[264,118],left:[36,110]},
};
export function swainDemonMuzzle(action:'AA'|'Q'|'E',facing:number):Point{
  const [x,y]=demonTips[action][artDirection(facing)],size=138;
  return {x:(x/320-.5)*size,y:(y/320-.91)*size+4};
}
// Measured on the actual 320px inspection grid of the cast-Q cells.
// Left/front/back are independent art, not inferred from a mirrored side.
const pantheonSpearTips:Record<Direction,Anchor>={down:[191/384*320,294/384*320],right:[341/384*320,248/384*320],up:[226/384*320,94/384*320],left:[42/384*320,243/384*320]};
const swainQTips:Record<Direction,Anchor>={down:[237,198],right:[251,186],up:[247,172],left:[55,160]};
export function pantheonSpearMuzzle(facing:number):Point{
  const [x,y]=pantheonSpearTips[artDirection(facing)],size=156;
  return {x:(x/320-.5)*size,y:(y/320-.91)*size+4};
}
export function swainQMuzzle(facing:number,transformed=false):Point{
  if(transformed)return swainDemonMuzzle('Q',facing);
  const [x,y]=swainQTips[artDirection(facing)],size=115;
  return {x:(x/320-.5)*size,y:(y/320-.91)*size+4};
}

// Independent cast-R orb anchors measured on 320px inspection cells.
const luxRTips:Record<Direction,Anchor>={down:[160,152],right:[247,145],up:[160,40],left:[73,144]};
export function luxRMuzzle(facing:number):Point{
  const [x,y]=luxRTips[artDirection(facing)],size=92;
  return{x:(x/320-.5)*size,y:(y/320-.91)*size+4};
}

// Palm centers of the actual cast-Q frame, not the foot pivot.
const malphiteQTips:Record<Direction,Anchor>={down:[157,220],right:[267,215],up:[162,75],left:[47,213]};
export function malphiteQMuzzle(facing:number):Point{
  const [x,y]=malphiteQTips[artDirection(facing)],size=126;
  return{x:(x/320-.5)*size,y:(y/320-.91)*size+4};
}

// New shield-first pose: actual ice outlet at the authored shield face.
const braumQTips:Record<Direction,Anchor>={down:[160,185],right:[260,170],up:[160,18],left:[55,160]};
export function braumQMuzzle(facing:number):Point{
  const [x,y]=braumQTips[artDirection(facing)],size=92;
  return{x:(x/320-.5)*size,y:(y/320-.91)*size+4};
}

export function freeMuzzle(visual:string,facing:number,hand?:number):Point|undefined{
  const dir=artDirection(facing);
  if(visual.startsWith('ezreal_')){
    // Measured gauntlet centers/tips on the actual 256px detail atlas.
    // This only supplies visual lead; freeProjectileRay remains body-centered.
    const tips:Record<string,Record<Direction,Anchor>>={
      ezreal_aa:{down:[153,125],right:[201,119],up:[90,74],left:[40,123]},
      ezreal_q:{down:[169,119],right:[200,110],up:[88,63],left:[70,108]},
      ezreal_w:{down:[183,112],right:[203,110],up:[89,62],left:[63,110]},
      ezreal_e:{down:[155,216],right:[164,213],up:[78,166],left:[76,212]},
      ezreal_r:{down:[155,139],right:[167,134],up:[90,62],left:[80,134]},
    };
    const tip=tips[visual]?.[dir];
    if(tip)return{x:(tip[0]/256-.5)*92,y:(tip[1]/256-.91)*92+4};
  }
  if(visual==='talon_w_out'){
    // Actual four authored cast-W hand centers on the 256px detail cells.
    // Art lead only; freeProjectileRay never consumes these coordinates.
    const [x,y]=({down:[125,172],right:[218,110],up:[126,34],left:[38,110]} as const)[dir];
    return{x:(x/256-.5)*92,y:(y/256-.91)*92+4};
  }
  if(visual==='leesin_q'){
    const [x,y]=({down:[116,86],right:[206,70],up:[141,31],left:[52,75]} as const)[dir];
    return{x:(x/256-.5)*92,y:(y/256-.91)*92+4};
  }
  if(visual==='lux_q'||visual==='lux_w'){
    const tips=visual==='lux_q'?{down:[160,154],right:[248,146],up:[162,38],left:[68,141]}:{down:[163,149],right:[238,146],up:[160,42],left:[95,142]};
    const [x,y]=tips[dir];return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(visual==='morgana_q'){
    const [x,y]=({down:[160,146],right:[249,116],up:[160,34],left:[91,111]} as const)[dir];
    return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(visual==='veigar_q'){
    const [x,y]=({down:[160,194],right:[260,192],up:[160,23],left:[81,192]} as const)[dir];
    return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(visual==='blitz_hook'){
    const [x,y]=({down:[157,286],right:[270,225],up:[160,82],left:[48,226]} as const)[dir];
    return{x:(x/320-.5)*115,y:(y/320-.91)*115+4};
  }
  if(visual==='jinx_w'||visual==='jinx_r'){
    const tips=visual==='jinx_w'?{down:[162,160],right:[246,155],up:[162,39],left:[70,155]}:{down:[160,191],right:[254,173],up:[161,25],left:[55,167]};
    const [x,y]=tips[dir];return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(visual==='lucian_w'){
    const [x,y]=({down:[123,138],right:[259,125],up:[195,23],left:[36,134]} as const)[dir];
    return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(visual==='ashe_w'||visual==='ashe_r'){
    const tips=visual==='ashe_w'?{down:[158,196],right:[235,185],up:[162,10],left:[84,183]}:{down:[160,195],right:[255,188],up:[159,10],left:[62,188]};
    const [x,y]=tips[dir];return{x:(x/320-.5)*115,y:(y/320-.91)*115+4};
  }
  if(visual==='leona_e'){
    const [x,y]=({down:[159,273],right:[301,210],up:[160,106],left:[22,210]} as const)[dir];
    return{x:(x/320-.5)*138,y:(y/320-.91)*138+4};
  }
  if(visual==='ahri_q_out'||visual==='ahri_e'){
    const tips=visual==='ahri_q_out'?{down:[169.7,145.4],right:[232.7,142.5],up:[169.9,57.5],left:[91.4,145.6]}:{down:[164,151],right:[250,139],up:[164,38],left:[52,142]};
    const [x,y]=tips[dir];return{x:(x/320-.5)*92,y:(y/320-.91)*92+4};
  }
  if(visual==='akali_e'){
    const [x,y]=({down:[145,179],right:[250,140],up:[134,32],left:[6,143]} as const)[dir];
    return{x:(x/256-.5)*92,y:(y/256-.91)*92+4};
  }
  if(visual==='lux_r')return luxRMuzzle(facing);
  if(visual==='braum_q')return braumQMuzzle(facing);
  if(visual==='pantheon_q_throw')return pantheonSpearMuzzle(facing);
  if(visual==='swain_r_e_out')return swainDemonMuzzle('E',facing);
  if(visual==='lucian_r'){
    const [a,b]=lucianTips[dir],tip=hand===undefined?[(a[0]+b[0])/2,(a[1]+b[1])/2]:hand%2===1?b:a;
    return{x:(tip[0]/320-.5)*92,y:(tip[1]/320-.91)*92+4};
  }
  const profile=profiles[visual];if(!profile)return;
  const p=profile[dir==='down'?1:dir==='up'?2:0];
  return{x:p[0]*(dir==='left'?-1:1),y:p[1]};
}
/** Authority is independent of all artwork and hand choice. The input
 * point was projected onto the body plane by the client. Fan offsets are
 * intentional skill branches around that center axis. */
const projectedVisuals=new Set([...Object.values(skillVisuals),'swain_r_e_out','summoner_snowball','talon_r_out']);
export function freeProjectileRay(caster:Point,visual:string,facing:number,_aimDistance:number,range:number,_hand?:number,fanOffset=0){
  if(!projectedVisuals.has(visual))return;
  const angle=facing+fanOffset,dx=Math.cos(angle),dy=Math.sin(angle);
  return{x:caster.x,y:caster.y,dx,dy,angle,length:range,height:PROJECTILE_HEIGHT};
}
/** Art-only forward clearance on the already committed center ray. Even an
 * old sideways-pointing sprite cannot change collision or aim direction. */
export function muzzleArtLead(visual:string,facing:number,rayAngle=facing,aimDistance=Infinity,hand?:number,height=PROJECTILE_HEIGHT):number{
  const a=freeMuzzle(visual,facing,hand);if(!a)return 0;
  const projected=a.x*Math.cos(rayAngle)+(a.y+height)*Math.sin(rayAngle);
  return Math.max(0,Math.min(Math.max(0,aimDistance),projected));
}

/** The same clearance convention for server line shots and ground aim previews.
 * A cast originating inside the radius margin may leave the edge without
 * being immediately erased; the actual bridge still clips its travel. */
export function projectileWallMargin(x:number,y:number,radius:number,bounds:{bridgeLeft:number;bridgeRight:number;bridgeTop:number;bridgeBottom:number}):number{
  return x<bounds.bridgeLeft+radius||x>bounds.bridgeRight-radius||y<bounds.bridgeTop+radius||y>bounds.bridgeBottom-radius?0:radius;
}
