import type {MapConfig,SkillGeometry} from './protocol';

interface Point{x:number;y:number}
interface Branch{x:number;y:number;dx:number;dy:number;length:number;radius:number}
type Bounds=Pick<MapConfig,'bridgeLeft'|'bridgeRight'|'bridgeTop'|'bridgeBottom'>;

/** Matches the server's full-width lane wave, including its near-axis snap and wall limits. */
export function vineBranches(map:Bounds,p:Point,aim:{dx:number;dy:number},g:SkillGeometry):Branch[]{
  const r=g.branchRadius??0,count=g.branchCount??0;
  if(r<=0||count<=0)return [];
  const snap=Math.abs(aim.dy)<=Math.sin((g.laneSnapAngleDeg??0)*Math.PI/180);
  const dx=snap?(aim.dx>=0?1:-1):aim.dx,dy=snap?0:aim.dy;
  const left=map.bridgeLeft+r,right=map.bridgeRight-r,top=map.bridgeTop+r,bottom=map.bridgeBottom-r;
  const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
  const originX=clamp(p.x,left,right),originY=snap?(map.bridgeTop+map.bridgeBottom)/2:clamp(p.y,top,bottom);
  const half=(count-1)/2,corridor=snap?(map.bridgeBottom-map.bridgeTop)/2:g.corridorRadius??r;
  const out:Branch[]=[];let validCenters=0;
  const add=(x:number,y:number)=>{
    validCenters++;
    const xLimit=dx>1e-9?(right-x)/dx:dx< -1e-9?(left-x)/dx:Infinity;
    const yLimit=dy>1e-9?(bottom-y)/dy:dy< -1e-9?(top-y)/dy:Infinity;
    const length=Math.max(0,Math.min(g.range,xLimit,yLimit));
    if(length>0)out.push({x,y,dx,dy,length,radius:r});
  };
  for(let i=0;i<count;i++){
    const offset=half>0?(i-half)*(corridor-r)/half:0;
    const x=originX-dy*offset,y=originY+dx*offset;
    if(x<left||x>right||y<top||y>bottom)continue;
    add(x,y);
  }
  if(!validCenters)add(originX,originY);
  return out;
}

export function drawVineAim(ctx:CanvasRenderingContext2D,map:Bounds,p:Point,aim:{dx:number;dy:number},g:SkillGeometry):void{
  ctx.save();ctx.beginPath();ctx.rect(map.bridgeLeft,map.bridgeTop,map.bridgeRight-map.bridgeLeft,map.bridgeBottom-map.bridgeTop);ctx.clip();
  for(const {x,y,dx,dy,length,radius} of vineBranches(map,p,aim,g)){
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(dy,dx));
    ctx.fillStyle='rgba(115,218,146,.09)';ctx.strokeStyle='#a5e5a8';ctx.lineWidth=1.2;
    ctx.fillRect(0,-radius,length,radius*2);ctx.strokeRect(0,-radius,length,radius*2);
    ctx.setLineDash([12,10]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(length,0);ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}
