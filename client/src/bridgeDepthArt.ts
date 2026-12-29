/** Half-resolution terrain painters. All collision bounds come from the map;
 * this module describes depth through light, occlusion and silhouette only. */
export interface BridgeBounds {left:number;right:number;top:number;bottom:number;worldW:number;worldH:number;}
type Rect=(x:number,y:number,w:number,h:number,color:string)=>void;
const randSource=(initial:number)=>{let s=initial>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};};
const pick=<T>(r:()=>number,values:readonly T[]):T=>values[Math.floor(r()*values.length)];
const round=Math.round;

/** Layered dark chasm. Rock shelves are intentionally below the bridge's surface. */
export function drawAbyss(rect:Rect,{worldW:w,worldH:h,top,bottom}:BridgeBounds,variant=0):void{
  const rand=randSource(559723+variant*101);
  rect(0,0,w,h,'#091522');
  // Light from the frozen ravine is strongest near the distant skyline.
  for(let y=0;y<h;y+=4){
    const t=y/h,glow=Math.pow(Math.max(0,1-Math.abs(t-.42)*1.75),2);
    rect(0,y,w,4,`rgb(${round(8+glow*8)},${round(18+glow*13)},${round(32+glow*19)})`);
  }
  for(let layer=0;layer<3;layer++){
    const color=['#14283b','#1a3245','#203c50'][layer];
    const edge=['#1d3449','#254256','#2c4b60'][layer];
    for(let x=-45;x<w+45;){
      const width=32+round(rand()*70),peak=6+round(rand()*15),plate=round(width*.26);
      const far=round(top*(.25+.18*layer)+rand()*8),near=round(bottom+(h-bottom)*(.9-.2*layer)+rand()*9);
      const step=3+layer;
      for(let xx=0;xx<width;xx+=step){
        const taper=Math.max(0,1-Math.abs(xx-width*.45)/(width*.55));
        const rise=round(peak*taper+rand()*2);
        rect(x+xx,far-rise,step,Math.max(1,rise+3),color);
        rect(x+xx,near-rise,step,Math.max(1,rise+4),color);
        if(xx<plate){rect(x+xx,far-rise,step,1,edge);rect(x+xx,near-rise,step,1,edge);}
      }
      // Thin icicles descending from the distant fractured shelf.
      if(rand()<.52){const ix=x+round(width*.31),len=5+round(rand()*9);rect(ix,far,2,len,edge);rect(ix+1,far,1,len+1,'#36566c');}
      x+=width-5;
    }
  }
}

type Point={x:number;y:number};
/** Connected, irregular paving mesh. Identical shared vertices prevent holes,
 * but gentle jitter, wedge cuts and split stones break every long masonry seam. */
export function bridgeSlabs({left,right,top,bottom}:BridgeBounds,variant=0):Point[][]{
  const random=randSource(8046325+variant*101),cols=Math.max(1,Math.ceil((right-left)/64));
  const rows=Math.max(1,Math.round((bottom-top)/35)),grid:Point[][]=[];
  for(let r=0;r<=rows;r++){
    const t=r/rows,depth= .82*t+.18*t*t,baseY=top+(bottom-top)*depth;
    const row:Point[]=[];
    for(let c=0;c<=cols;c++){
      const tx=c/cols,edge=c===0||c===cols;
      const x=edge?(c===0?left:right):left+(right-left)*tx+(random()-.5)*21;
      const y=r===0?top:r===rows?bottom:edge?baseY:baseY+(random()-.5)*18;
      row.push({x:round(x),y:round(y)});
    }
    grid.push(row);
  }
  const result:Point[][]=[];
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    const a=grid[r][c],b=grid[r][c+1],d=grid[r+1][c],e=grid[r+1][c+1];
    if(random()<.15){
      // Medieval repair wedge: a few uneven stones meet along a diagonal.
      const split=(random()-.5)*.16+.5;
      const middleA={x:round(a.x+(b.x-a.x)*split),y:round(a.y+(b.y-a.y)*split)};
      const middleB={x:round(d.x+(e.x-d.x)*(1-split)),y:round(d.y+(e.y-d.y)*(1-split))};
      result.push([a,middleA,middleB,d],[middleA,b,e,middleB]);
    }else result.push([a,b,e,d]);
  }
  return result;
}

/** A floor, not brick masonry: worn polygonal flagstones, broad bevels, no
 * dark horizontal bands crossing the walking plane. Depth increases gently
 * towards camera; the entire deck still uses its authoritative rectangle. */
export function drawBridgeDeck(ctx:CanvasRenderingContext2D,rect:Rect,bounds:BridgeBounds,variant=0):void{
  const {left,right,top,bottom}=bounds;
  const rand=randSource(8090231+variant*101),palette=['#586973','#53636d','#576974','#5b6d75','#52646e','#64737b','#52666f','#596a71'];
  rect(left,top,right-left,bottom-top,'#415460');
  ctx.save();ctx.lineJoin='round';
  for(const slab of bridgeSlabs(bounds,variant)){
    const center=slab.reduce((p,q)=>({x:p.x+q.x/4,y:p.y+q.y/4}),{x:0,y:0});
    const corners=slab.map(p=>({x:p.x+(center.x-p.x)*.022,y:p.y+(center.y-p.y)*.035}));
    const shape=()=>{ctx.beginPath();ctx.moveTo(corners[0].x,corners[0].y);for(const p of corners.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();};
    shape();ctx.fillStyle=pick(rand,palette);ctx.fill();
    // Shallow, continuous but very narrow chiseled bevel with diffuse lighting.
    ctx.strokeStyle='#3d505c';ctx.lineWidth=1.05;ctx.stroke();
    ctx.beginPath();ctx.moveTo(corners[3].x+1,corners[3].y-1);ctx.lineTo(corners[0].x+1,corners[0].y+1);ctx.lineTo(corners[1].x-1,corners[1].y+1);
    ctx.strokeStyle='rgba(137,154,159,.38)';ctx.lineWidth=1.25;ctx.stroke();
    ctx.beginPath();ctx.moveTo(corners[1].x-1,corners[1].y+2);ctx.lineTo(corners[2].x-1,corners[2].y-1);ctx.lineTo(corners[3].x+1,corners[3].y-1);
    ctx.strokeStyle='rgba(37,61,72,.33)';ctx.lineWidth=1.25;ctx.stroke();
    const r=rand();
    // Wind-polished facets, faint chips and irregular mineral inclusions.
    if(r<.45){
      ctx.save();shape();ctx.clip();const d=8+round(rand()*14),x0=center.x-d/2,y0=center.y-3;
      ctx.beginPath();ctx.moveTo(x0-8,y0+1);ctx.lineTo(x0+1,y0-4);ctx.lineTo(x0+d+8,y0-1);ctx.lineTo(x0+d,y0+3);ctx.closePath();
      ctx.fillStyle='rgba(167,181,182,.075)';ctx.fill();ctx.restore();
    }
    if(r>.75){const cx=round(center.x),cy=round(center.y),n=4+round(rand()*6);
      for(let i=0;i<n;i++)rect(cx+i,cy+round(i*.45),2,1,i%3===0?'#475b66':'#657681');
    }
  }
  ctx.restore();
  // Worn lane dividers suggest the bridge axis without looking like fences.
  const mid=(top+bottom)/2;
  for(const sign of [-1,1]){
    const y=round(mid+sign*(bottom-top)*.36);
    for(let x=left+8;x<right-8;x+=32){
      rect(x,y,24,1,'rgba(139,165,174,.35)');
      rect(x+5,y+1,15,1,'rgba(36,58,71,.28)');
      if(Math.floor((x-left)/32)%7===0)rect(x+10,y-1,3,3,'#83969c');
    }
  }
}

/** Deck elevation: high far parapet, thin near lip, deep shadowed fascia
 * with actual arches and piers descending into the ravine beneath it. */
export function drawBridgeElevation(rect:Rect,{left,right,top,bottom,worldH}:BridgeBounds,endCaps=true,variant=0):void{
  const rand=randSource(122321+variant*101);
  const width=right-left,available=Math.max(0,worldH-bottom),depth=Math.min(74,Math.max(8,available-8));
  // Outer front shadow and receding wall under the deck.
  rect(left-6,bottom+4,width+12,depth+4,'#0d2031');
  for(let y=0;y<depth;y+=3){const t=y/depth;
    rect(left,bottom+y,width,Math.min(3,depth-y),`rgb(${round(46-23*t)},${round(68-29*t)},${round(85-32*t)})`);
  }
  const bay=103;
  for(let x=left+9;x<right-20;x+=bay){
    const archW=Math.min(76,right-x-8);if(archW<18)continue;
    const center=x+archW/2,head=bottom+17,foot=bottom+depth;
    const radius=archW/2;
    // Open arch: rounded top, straight legs then the hole vanishes into haze.
    for(let y=head;y<foot;y++){
      const dy=y-head,archH=24;
      const half=dy<archH?radius*Math.sqrt(Math.max(0,1-((dy-archH)/archH)**2)):radius;
      const a=round(center-half),aw=Math.max(1,round(2*half));
      if(aw>2){rect(a-4,y,aw+8,1,'#607789');rect(a-2,y,aw+4,1,'#3b566a');}
      rect(a,y,aw,1,y<foot-10?'#0b1a2a':'#101f30');
      if(y>=head+10&&y<foot-9){rect(a+1,y,2,1,'#1d3347');rect(a+aw-2,y,1,1,'#142b3c');}
    }
    // Wide block pillars have illuminated left facets and dark right facets.
    const px=x+archW+7,pw=Math.min(16,right-px);
    if(pw>2){rect(px,bottom+8,pw,depth-4,'#304b5e');rect(px,bottom+9,3,depth-8,'#5a7484');rect(px+pw-4,bottom+9,3,depth-8,'#172e42');
      for(let yy=bottom+18;yy<bottom+depth-3;yy+=14)rect(px+1,yy,pw-2,1,'#243e51');
      rect(px-3,bottom+8,pw+6,5,'#708694');rect(px-2,bottom+8,pw+4,1,'#94a7ad');
    }
    // Icicles dripping off the underside have dark backs and a pale lit edge.
    const ix=x+round(rand()*Math.max(1,archW-7)),len=7+round(rand()*16);
    rect(ix,bottom+11,3,len,'#5092ad');rect(ix,bottom+11,1,len+2,'#9ac9d6');rect(ix+1,bottom+11,1,len+1,'#6eaec1');
  }
  // Near camera edge: deck face bevels and a pale snow-covered coping. No
  // raised foreground geometry crosses the collision line at the deck top.
  rect(left,bottom,width,4,'#718894');
  rect(left,bottom+4,width,3,'#516b7e');
  rect(left,bottom+7,width,3,'#2b4559');
  for(let x=left;x<right;x+=43){
    const bw=Math.min(40,right-x);if(bw<3)break;
    rect(x+1,bottom,bw,3,'#9aafb5');rect(x+1,bottom,bw-1,1,'#c4d5d7');
    rect(x+2,bottom+3,bw-2,1,'#536d7d');
    if(rand()<.42)rect(x+5,bottom+1,5+round(rand()*Math.max(1,bw-12)),1,'#d4e4e5');
  }
  // Far railing: visibly upright and raised above the deck, with darker face
  // towards the viewer; all posts sit outside the walkable rectangle.
  rect(left,top-15,width,15,'#243c51');rect(left,top-12,width,7,'#445e72');rect(left,top-5,width,4,'#1d3347');
  for(let x=left;x<right;x+=57){
    const bw=Math.min(54,right-x);if(bw<4)break;
    rect(x+1,top-21,bw,6,'#536f83');rect(x+2,top-23,bw-2,4,'#8da8b4');rect(x+3,top-23,bw-4,2,'#c0d4d8');
    rect(x+2,top-17,bw-2,2,'#7792a1');
    if(Math.floor((x-left)/57)%3===0){
      const cx=x+18,pw=18;
      rect(cx-1,top-36,pw+2,15,'#526c80');rect(cx,top-35,4,14,'#6f8c9d');rect(cx+pw-4,top-35,4,14,'#2d465e');
      rect(cx-4,top-38,pw+8,5,'#90a9b5');rect(cx-3,top-39,pw+6,2,'#d1e0e2');
      // A set of tiny frozen blue lamps punctuates the distant rail.
      rect(cx+5,top-33,8,7,'#3c6681');rect(cx+7,top-33,4,6,'#8fc9df');rect(cx+8,top-32,2,3,'#d3edf1');
    }
  }
  // Soft contact shadow of the raised rail lies on the deck, not a wall stripe.
  for(let d=0;d<7;d++)rect(left,top+d,width,1,`rgba(18,32,43,${(.20*(1-d/7)).toFixed(3)})`);
  if(endCaps)for(const x of [left-5,right]){rect(x,top,5,bottom-top,'#3a5262');rect(x,top,1,bottom-top,'#7d9aa4');}
}
