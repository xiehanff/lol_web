// Static silhouette of wispy haze, buffered so the active aura has no per-frame
// path/gradient allocation. World anchored around feet; not a range indicator.
let sprite:HTMLCanvasElement|undefined;
function smokeSprite(){
  if(sprite)return sprite;
  const c=document.createElement('canvas');c.width=176;c.height=112;
  const g=c.getContext('2d')!;
  const wisps=[
    [58,76,32,16,.8],[105,78,35,18,.7],[37,62,24,18,.7],[135,64,23,17,.75],
    [46,40,17,29,.65],[125,39,21,30,.70],[29,29,11,17,.45],[149,31,11,19,.45]
  ];
  for(const [x,y,rx,ry,opacity] of wisps){
    g.save();g.translate(x,y);g.scale(rx,ry);
    const haze=g.createRadialGradient(0,0,0,0,0,1);
    haze.addColorStop(0,'rgba(89,78,125,'+opacity+')');
    haze.addColorStop(.45,'rgba(50,44,76,'+(opacity*.82)+')');
    haze.addColorStop(.75,'rgba(38,32,60,'+(opacity*.6)+')');
    haze.addColorStop(1,'rgba(29,25,45,0)');
    g.fillStyle=haze;g.fillRect(-1,-1,2,2);g.restore();
  }
  sprite=c;return sprite;
}
/** Stable wisps follow character interpolation; no spinning geometric lines. */
export function drawVayneUltimateSmoke(ctx:CanvasRenderingContext2D){
  const c=smokeSprite();ctx.drawImage(c,-88,-79,176,112);
}
