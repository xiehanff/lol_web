export interface WorldViewport{left:number;right:number;top:number;bottom:number}

/** Conservative bounding-box tests. Effects crossing the screen remain visible
 * even when their origin is outside, and simulation/lifetime never gets culled. */
export function rectInView(view:WorldViewport,x:number,y:number,width:number,height:number,margin=0):boolean{
  return x+width+margin>=view.left&&x-margin<=view.right&&y+height+margin>=view.top&&y-margin<=view.bottom;
}
export function pointInView(view:WorldViewport,x:number,y:number,margin=0):boolean{
  return rectInView(view,x,y,0,0,margin);
}
export function segmentInView(view:WorldViewport,x1:number,y1:number,x2:number,y2:number,margin=0):boolean{
  return rectInView(view,Math.min(x1,x2),Math.min(y1,y2),Math.abs(x2-x1),Math.abs(y2-y1),margin);
}
