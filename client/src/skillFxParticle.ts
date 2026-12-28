import type {FxTheme} from './skillFxTheme';

type Point=[number,number];
function poly(ctx:CanvasRenderingContext2D,points:Point[]){
  ctx.beginPath();ctx.moveTo(...points[0]);for(const pt of points.slice(1))ctx.lineTo(...pt);ctx.closePath();ctx.fill();
}

/** Bounded-size motif glyphs; no image loads or random allocation per particle. */
export function particle(ctx:CanvasRenderingContext2D,theme:FxTheme,x:number,y:number,size:number,angle:number){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(size,size);
  ctx.fillStyle=theme.core;ctx.strokeStyle=theme.edge;ctx.lineWidth=.27;
  const m=theme.motif;
  if(m==='stone'){
    poly(ctx,[[-1,-.3],[-.4,-1],[.85,-.66],[1,.35],[.1,1],[-.8,.6]]);
    ctx.fillStyle=theme.edge;poly(ctx,[[-.4,-1],[.5,-.65],[-.2,-.1],[-.8,-.25]]);
  }else if(m==='bolt'||m==='spear'||m==='kunai'){
    poly(ctx,[[-1,-.26],[.05,-.26],[-.15,-.7],[1,0],[-.15,.7],[.05,.26],[-1,.26]]);
    ctx.fillStyle=theme.edge;poly(ctx,[[0,-.28],[1,0],[0,.28],[.27,0]]);
    if(m==='kunai'){ctx.strokeRect(-.95,-.38,.42,.76);}
  }else if(m==='bullet'||m==='rocket'){
    ctx.fillRect(-1,-.34,1.65,.68);
    ctx.fillStyle=theme.edge;poly(ctx,[[.3,-.48],[1,0],[.3,.48]]);
    if(m==='rocket'){ctx.fillStyle='#ffbf85';ctx.fillRect(-1.3,-.18,.5,.36);}
  }else if(m==='ice'){
    poly(ctx,[[0,-1],[.48,-.15],[1,0],[.46,.24],[0,1],[-.42,.24],[-1,0],[-.42,-.24]]);
    ctx.beginPath();ctx.moveTo(0,-.8);ctx.lineTo(0,.8);ctx.moveTo(-.8,0);ctx.lineTo(.8,0);ctx.stroke();
  }else if(m==='flame'||m==='rage'){
    poly(ctx,[[-1,.35],[-.55,-.3],[-.15,-.85],[.1,-.28],[.82,-1],[.72,.16],[1,.52],[.25,.9],[-.6,.7]]);
    ctx.fillStyle=theme.edge;poly(ctx,[[-.35,.46],[.2,-.25],[.55,.5],[.1,.8]]);
  }else if(m==='shield'||m==='gear'){
    poly(ctx,[[-.75,-.75],[.7,-.75],[1,-.15],[.7,.72],[0,1],[-.7,.72],[-1,-.15]]);
    ctx.strokeRect(-.35,-.35,.7,.7);
    if(m==='gear')for(let i=0;i<4;i++){ctx.rotate(Math.PI/2);ctx.fillRect(-.19,-1.14,.38,.35);}
  }else if(m==='leaf'||m==='feather'||m==='petal'){
    poly(ctx,[[-1,0],[-.42,-.65],[.35,-.8],[1,0],[.35,.58],[-.4,.65]]);
    ctx.beginPath();ctx.moveTo(-.85,0);ctx.lineTo(.8,0);ctx.stroke();
  }else if(m==='slash'||m==='jade'||m==='spark'){
    poly(ctx,[[-1,.6],[-.12,-.8],[1,-.95],[.42,-.2],[-.25,.8]]);
    ctx.fillStyle=theme.edge;poly(ctx,[[-.76,.39],[-.08,-.52],[.72,-.7],[-.15,.04]]);
  }else if(m==='chi'||m==='orb'||m==='dark'||m==='chain'){
    ctx.beginPath();ctx.arc(0,0,.95,0,2*Math.PI);ctx.fill();ctx.stroke();
    if(m==='chain'){ctx.strokeStyle=theme.edge;ctx.beginPath();ctx.ellipse(0,0,.7,.32,0,0,2*Math.PI);ctx.stroke();}
    else{ctx.fillStyle=theme.edge;ctx.beginPath();ctx.arc(-.24,-.24,.33,0,2*Math.PI);ctx.fill();}
  }else{
    // Sun, rune, and star motifs are faceted luminous diamonds.
    poly(ctx,[[0,-1],[.3,-.28],[1,0],[.3,.28],[0,1],[-.3,.28],[-1,0],[-.3,-.28]]);
    ctx.fillStyle=theme.edge;poly(ctx,[[0,-.52],[.52,0],[0,.52],[-.52,0]]);
    if(m==='rune'){ctx.strokeRect(-.72,-.72,1.44,1.44);}
  }
  ctx.restore();
}
