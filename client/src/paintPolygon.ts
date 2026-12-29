import type {Point} from './gpuPaintContext';

function cross(a:Point,b:Point,p:Point):number{return (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);}
function signedArea(p:readonly Point[]):number{
  return p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.y-a.y*b.x;},0)/2;
}
/** Remove adjacent duplicate vertices produced by full-circle arcs. */
export function cleanPolygon(points:readonly Point[]):Point[]{
  const out:Point[]=[];
  for(const p of points){const a=out.at(-1);if(!a||Math.hypot(a.x-p.x,a.y-p.y)>1e-6)out.push(p);}
  if(out.length>1&&Math.hypot(out[0].x-out.at(-1)!.x,out[0].y-out.at(-1)!.y)<1e-6)out.pop();
  return out;
}
export function isConvexPolygon(points:readonly Point[]):boolean{
  const p=cleanPolygon(points),sign=Math.sign(signedArea(p));if(p.length<3||!sign)return false;
  return p.every((a,i)=>cross(a,p[(i+1)%p.length],p[(i+2)%p.length])*sign>=-1e-6);
}
/** Sutherland-Hodgman intersection; clip must be convex, subject may be concave. */
export function intersectPolygon(subject:readonly Point[],clip:readonly Point[]):Point[]{
  const c=cleanPolygon(clip),sign=Math.sign(signedArea(c));let result=cleanPolygon(subject);
  if(!sign||c.length<3)return [];
  for(let i=0;i<c.length&&result.length;i++){
    const a=c[i],b=c[(i+1)%c.length],input=result;result=[];
    let prev=input.at(-1)!,d0=cross(a,b,prev)*sign;
    for(const next of input){
      const d1=cross(a,b,next)*sign;
      if((d0>=-1e-6)!==(d1>=-1e-6)){const t=d0/(d0-d1);result.push({x:prev.x+(next.x-prev.x)*t,y:prev.y+(next.y-prev.y)*t});}
      if(d1>=-1e-6)result.push(next);
      prev=next;d0=d1;
    }
  }
  return cleanPolygon(result);
}
