import type { ThemeColorDef } from './protocol';
import { facet, foot, type Motion, type Pixels, type Point } from './newHeroArt.ts';

export const ink='#111927', steel='#8494ad', paleSteel='#e2edf2', darkSteel='#46556c';
export const gold='#d0aa65', lightGold='#ffe9aa', skin='#edb98d', shade='#ac6c55';
export { facet, foot };
export type { Motion, Pixels, Point };

export function legs(p:Pixels,c:ThemeColorDef,m:Motion, fill='#39465e', front='#899ab0'){
  const {rect,poly}=p,x=m.lean,y=m.y,s=m.step;
  poly([[12+x,21+y],[18+x,21+y],[17+s,30-m.rearLift],[9+s,30-m.rearLift],[10+s,26]],ink);
  poly([[13+x,22+y],[16+x,22+y],[15+s,29-m.rearLift],[11+s,29-m.rearLift],[12+s,26]],fill);
  rect(11+s,26-m.rearLift,4,2,c.dark);foot(p,10+s,31-m.rearLift,5,false,fill);
  poly([[19+x,21+y],[25+x,21+y],[27-s,30-m.frontLift],[19-s,30-m.frontLift],[18-s,26]],ink);
  poly([[20+x,22+y],[24+x,22+y],[25-s,29-m.frontLift],[21-s,29-m.frontLift],[20-s,26]],front);
  rect(22-s,26-m.frontLift,3,2,c.hex);foot(p,20-s,31-m.frontLift,6,true,front);
}
export function arm(p:Pixels,start:Point,end:Point,material:string,hand=skin,width=4) {
  p.segment(start,end,width,ink);p.segment(start,end,Math.max(2,width-2),material);
  p.rect(end[0]-1,end[1]-1,3,3,hand);p.rect(end[0],end[1]-1,2,1,shade);
}
export function diamond(p:Pixels,x:number,y:number,r:number,fill:string,light:string){
  p.poly([[x,y-r],[x+r,y],[x,y+r],[x-r,y]],ink);
  p.poly([[x,y-r+1],[x+r-1,y],[x,y+r-1],[x-r+1,y]],fill);
  p.poly([[x,y-r+1],[x,y+r-1],[x-r+1,y]],light);
  p.rect(x-1,y-1,2,2,light);
}
export function orb(p:Pixels,x:number,y:number,r:number,fill:string,light:string){
  p.poly([[x-r+1,y-r+1],[x+r-1,y-r+1],[x+r,y],[x+r-1,y+r-1],[x-r+1,y+r-1],[x-r,y]],ink);
  p.poly([[x-r+2,y-r+2],[x+r-2,y-r+2],[x+r-1,y],[x+r-2,y+r-2],[x-r+2,y+r-2],[x-r+1,y]],fill);
  p.rect(x-1,y-2,3,2,light);
}
export function firearm(p:Pixels,grip:Point,tip:Point,metal:string,accent:string,firing:boolean,heavy=false){
  const dx=tip[0]-grip[0],dy=tip[1]-grip[1],length=Math.max(1,Math.hypot(dx,dy)),u=dx/length,v=dy/length;
  const {segment,rect,poly}=p;
  segment(grip,tip,heavy?8:5,ink);
  segment(grip,[tip[0]-u,tip[1]-v],heavy?6:3,metal);
  segment([grip[0]+u*2,grip[1]+v*2],[tip[0]-u,tip[1]-v],2,accent);
  segment(grip,[grip[0]-u-v*3,grip[1]-v+u*3],3,'#362733');
  rect(tip[0]-1,tip[1]-1,2,2,paleSteel);
  if(firing){
    poly([tip,[tip[0]+u*3-v*3,tip[1]+v*3+u*3],[tip[0]+u*6,tip[1]+v*6],[tip[0]+u*3+v*3,tip[1]+v*3-u*3]],'#ffb85c');
    rect(tip[0]+u,tip[1]+v,2,2,'#fff9cd');
  }
}
export function blade(p:Pixels,grip:Point,tip:Point,color:string,glint:string,width=3,curve=false){
  const dx=tip[0]-grip[0],dy=tip[1]-grip[1],len=Math.max(1,Math.hypot(dx,dy)),u=dx/len,v=dy/len;
  const pt=(t:number,w:number):Point=>[grip[0]+u*t-v*w,grip[1]+v*t+u*w];
  const mid=Math.max(4,len-4);
  p.poly([tip,pt(mid,width+(curve?1:0)),pt(4,width),pt(4,-width),pt(mid,-width)],ink);
  p.poly([pt(len-1,0),pt(mid,width-1),pt(5,width-1),pt(5,-width+1),pt(mid,-width+1)],color);
  p.poly([pt(len-2,0),pt(mid,0),pt(5,0),pt(5,-width+1),pt(mid,-width+1)],glint);
  p.segment(pt(3,-width-1),pt(3,width+1),3,ink);p.segment(pt(3,-width),pt(3,width),1,gold);
  p.segment(pt(2,0),pt(-2,0),3,ink);p.segment(pt(2,0),pt(-1,0),1,'#89684e');
}
export function spear(p:Pixels,grip:Point,tip:Point,end:Point,color=steel){
  const {segment,poly}=p,dx=tip[0]-end[0],dy=tip[1]-end[1],len=Math.max(1,Math.hypot(dx,dy)),u=dx/len,v=dy/len;
  segment(end,tip,4,ink);segment(end,tip,2,'#a68051');
  poly([tip,[tip[0]-u*7-v*3,tip[1]-v*7+u*3],[tip[0]-u*5,tip[1]-v*5],[tip[0]-u*7+v*3,tip[1]-v*7-u*3]],ink);
  poly([[tip[0]-u,tip[1]-v],[tip[0]-u*6-v*2,tip[1]-v*6+u*2],[tip[0]-u*4,tip[1]-v*4],[tip[0]-u*6+v*2,tip[1]-v*6-u*2]],color);
  segment([grip[0]-1,grip[1]],[grip[0]+1,grip[1]],2,lightGold);
}
export function shield(p:Pixels,x:number,y:number,r:number,fill:string,trim:string){
  p.poly([[x-r+2,y-r],[x+r-2,y-r],[x+r,y-r+2],[x+r,y+r-2],[x,y+r+1],[x-r,y+r-2],[x-r,y-r+2]],ink);
  p.poly([[x-r+3,y-r+1],[x+r-3,y-r+1],[x+r-1,y-r+3],[x+r-1,y+r-3],[x,y+r],[x-r+1,y+r-3],[x-r+1,y-r+3]],trim);
  p.poly([[x-r+4,y-r+3],[x+r-4,y-r+3],[x+r-3,y+r-4],[x,y+r-2],[x-r+3,y+r-4]],fill);
  diamond(p,x,y,3,trim,lightGold);
}
