import type {ThemeColorDef} from './protocol';
import {arm,diamond,facet,foot,orb,ink,steel,paleSteel,gold,lightGold,skin,shade,type Motion,type Pixels,type Point} from './rosterArtShared';

export function syndra(p:Pixels,c:ThemeColorDef,m:Motion,empowered:boolean){
  const {rect,poly,segment}=p,x=m.lean,y=m.y;
  // Floating silhouette: segmented black-purple gown, crescent crown and levitating dark spheres.
  const drift=m.walk?m.step/2:m.dash?-4:0;
  poly([[12+x,12+y],[23+x,12+y],[26+x,18+y],[24+x,23+y],[29+drift,29],[21+drift,32],[17+x,28],[10+drift,32],[7+drift,29],[12+x,21+y]],ink);
  poly([[13+x,14+y],[21+x,13+y],[24+x,18+y],[22+x,23+y],[26+drift,28],[21+drift,29],[17+x,26],[11+drift,29],[9+drift,28],[14+x,21+y]],'#352c50');
  poly([[14+x,14+y],[19+x,13+y],[22+x,17+y],[19+x,22+y],[16+x,24],[13+x,22+y]],c.hex);
  poly([[16+x,21+y],[20+x,21+y],[22+drift,29],[18+x,27],[14+drift,29]],c.dark);rect(15+x,15+y,4,2,c.light);
  diamond(p,19+x,20+y,3,'#9367d2','#eed7ff');
  poly([[11+x,6+y],[13+x,3+y],[21+x,1+y],[25+x,6+y],[24+x,13+y],[20+x,15+y],[13+x,14+y]],ink);
  poly([[13+x,6+y],[15+x,4+y],[21+x,3+y],[23+x,6+y],[23+x,11+y],[20+x,13+y],[14+x,12+y]],'#c79eae');
  rect(17+x,7+y,7,5,'#edc2c9');rect(21+x,8+y,2,1,'#8056d0');rect(22+x,11+y,2,1,'#b77d9d');
  // A high forked crown frames the pale face; hair trails behind the robe.
  poly([[11+x,7+y],[11+x,0+y],[15+x,4+y],[18+x,2+y],[20+x,0+y],[23+x,4+y],[25+x,1+y],[25+x,8+y],[19+x,7+y],[15+x,8+y]],ink);
  poly([[13+x,6+y],[13+x,3+y],[15+x,6+y],[18+x,4+y],[20+x,2+y],[22+x,6+y],[24+x,4+y],[24+x,7+y],[19+x,6+y],[15+x,7+y]],'#8b76b2');
  rect(19+x,4+y,2,2,'#ddbefa');
  const palm:Point=m.wind?[20,10+y]:m.skill==='W'?[28,6+y]:m.attack||m.skill==='Q'?[29,15+y]:
    m.skill==='E'?[30,12+y]:m.skill==='R'?[24,9+y]:[25,19+y];
  arm(p,[13+x,15+y],[8+(m.walk?m.step:0),18+y],c.dark,'#d0adbd',4);
  arm(p,[23+x,15+y],palm,c.dark,'#e8bac7',4);
  const [hx,hy]=palm, sphere=empowered?'#a96bde':'#7448ab', light='#f0ceff';
  orb(p,Math.min(31,hx+3),Math.max(4,hy-5),m.skill==='Q'?5:4,sphere,light);
  orb(p,7+Math.round(drift),m.skill==='R'?7:10+y,3,'#43305e','#ad86e9');
  orb(p,30,m.skill==='R'?24:28,3,'#50346e','#c795fc');
  if(m.skill==='R'){orb(p,11,29,3,sphere,light);orb(p,29,5,3,sphere,light);}
  if(m.skill==='E'){segment([31,hy],[35,hy-3],1,light);segment([31,hy],[35,hy+3],1,light);}
  if(m.dash){rect(1,19,5,1,'#d2a6ff');rect(2,24,5,1,c.light);}
}

export function veigar(p:Pixels,c:ThemeColorDef,m:Motion,empowered:boolean){
  const {rect,poly,segment}=p,x=m.lean,y=m.y;
  // Tiny Yordle sorcerer: giant crooked pointed hat, two luminous eyes, staff taller than the body.
  const trail=m.dash?-4:m.walk?-Math.abs(m.step):0;
  foot(p,12+m.step,32-m.rearLift,4,false,'#59516a');foot(p,20-m.step,32-m.frontLift,4,true,'#645a76');
  poly([[12+x,17+y],[21+x,16+y],[25+x,21+y],[27,29],[20+x,31],[16+x,28],[11+trail,32],[7+trail,29],[12+x,23+y]],ink);
  poly([[13+x,18+y],[20+x,18+y],[23+x,21+y],[25,28],[20+x,29],[16+x,26],[12+trail,29],[9+trail,28],[14+x,23+y]],c.dark);
  poly([[15+x,18+y],[20+x,18+y],[23+x,22+y],[20+x,26],[15+x,25],[13+x,22+y]],c.hex);
  rect(16+x,19+y,5,2,c.light);rect(15+x,25+y,8,2,gold);
  poly([[11+x,12+y],[14+x,8+y],[22+x,9+y],[24+x,13+y],[23+x,19+y],[13+x,19+y],[10+x,16+y]],ink);
  rect(13+x,14+y,10,4,'#211b33');
  rect(15+x,15+y,3,2,'#fff1a2');rect(20+x,15+y,2,2,'#fff1a2');rect(16+x,15+y,1,1,'#ffffff');
  // Hat silhouette dominates the upper half and has an offset gold band.
  poly([[1+x,13+y],[8+x,10+y],[11+x,6+y],[13+x,1+y],[19+x,0+y],[24+x,4+y],[21+x,6+y],[26+x,11+y],[30+x,13+y],[24+x,16+y],[9+x,16+y]],ink);
  poly([[3+x,13+y],[9+x,11+y],[12+x,7+y],[14+x,2+y],[19+x,2+y],[22+x,4+y],[19+x,6+y],[24+x,12+y],[27+x,13+y],[23+x,14+y],[9+x,14+y]],'#5d5888');
  poly([[12+x,9+y],[14+x,3+y],[18+x,3+y],[17+x,9+y]],'#77719b');
  rect(11+x,10+y,12,2,gold);rect(17+x,10+y,3,2,lightGold);
  const palm:Point=m.wind?[21,13+y]:m.attack||m.skill==='Q'?[24,16+y]:m.skill==='W'?[25,9+y]:m.skill==='R'?[24,10+y]:[24,21+y];
  arm(p,[22+x,19+y],palm,c.dark,'#8979a0',4);
  const tip:Point=m.skill==='Q'?[32,15+y]:m.skill==='R'?[31,3]:[29,6+y], base:Point=[21,32];
  segment(base,tip,4,ink);segment(base,tip,2,'#b08d6b');
  diamond(p,tip[0],tip[1],m.skill==='R'?5:4,empowered?'#c995ff':'#9b66d6','#ede0ff');
  if(m.skill==='W'){orb(p,32,3,3,'#8351b0','#e7cfff');rect(31,7,2,5,'#be83f0');}
  if(m.skill==='E'){rect(5,22,2,7,'#bf8feb');rect(31,21,2,7,'#bf8feb');rect(2,21,4,1,'#e3b5ff');}
}

export function maokai(p:Pixels,c:ThemeColorDef,m:Motion,bush:boolean){
  const {rect,poly,segment}=p,x=m.lean,y=m.y;
  const bark='#765644',dark='#4a382f',leaf='#668a59',bright='#b3ce83';
  // Thick gnarled roots rather than human legs. Massive bark arms and foliage crown.
  const s=m.step;
  poly([[9,21+y],[17,21+y],[16+s,31-m.rearLift],[12+s,34],[6+s,34],[4+s,31]],ink);
  poly([[10,23+y],[16,23+y],[14+s,31-m.rearLift],[12+s,32],[6+s,32],[7+s,30]],bark);
  poly([[19,21+y],[27,22+y],[30-s,31-m.frontLift],[28-s,34],[20-s,34],[17-s,30]],ink);
  poly([[20,23+y],[26,24+y],[28-s,31-m.frontLift],[26-s,32],[20-s,32]],bark);
  rect(9+s,26,2,5,dark);rect(24-s,26,2,5,dark);rect(7+s,31,4,2,leaf);
  facet(p,[[8+x,10+y],[13+x,6+y],[24+x,7+y],[30+x,14+y],[28+x,25],[23+x,28],[10+x,27],[4+x,22+y]],
    [[9+x,12+y],[14+x,8+y],[23+x,9+y],[28+x,15+y],[26+x,24],[23+x,26],[11+x,25],[6+x,21+y]],
    [[11+x,12+y],[15+x,9+y],[20+x,13+y],[18+x,20+y],[12+x,21+y]],bark,'#ab8467');
  // Jagged trunk rings and enchanted eyes cut into the wood.
  rect(12+x,10+y,3,2,dark);rect(10+x,14+y,2,8,dark);rect(20+x,12+y,2,9,dark);
  rect(16+x,20+y,6,2,dark);rect(14+x,24,4,2,'#a48268');
  poly([[11+x,5+y],[14+x,1+y],[19+x,4+y],[23+x,1+y],[27+x,6+y],[26+x,13+y],[20+x,16+y],[12+x,12+y]],ink);
  poly([[12+x,6+y],[15+x,3+y],[19+x,5+y],[23+x,3+y],[25+x,7+y],[24+x,12+y],[20+x,14+y],[14+x,11+y]],bark);
  rect(15+x,7+y,8,3,dark);rect(16+x,8+y,2,1,bush?'#ccffc5':c.light);rect(21+x,8+y,2,1,bush?'#ccffc5':c.light);
  rect(18+x,12+y,4,1,'#44372e');
  // Branch tips retain small leaf bunches through the four walk phases.
  segment([13+x,9+y],[8+x,2+y],4,ink);segment([13+x,9+y],[8+x,2+y],2,bark);
  segment([23+x,6+y],[29+x,1+y],4,ink);segment([23+x,6+y],[29+x,1+y],2,bark);
  for(const [lx,ly] of [[6+x,2+y],[9+x,1+y],[24+x,2+y],[29+x,2+y],[31+x,5+y]]){
    poly([[lx,ly-2],[lx+3,ly],[lx+1,ly+3],[lx-3,ly+1]],ink);
    rect(lx-1,ly,3,2,leaf);rect(lx,ly,2,1,bright);
  }
  const fist=(fx:number,fy:number,front:boolean)=>{
    poly([[fx+2,fy],[fx+7,fy-1],[fx+10,fy+4],[fx+9,fy+10],[fx+2,fy+11],[fx-1,fy+6]],ink);
    poly([[fx+2,fy+1],[fx+7,fy],[fx+8,fy+4],[fx+8,fy+9],[fx+2,fy+10],[fx,fy+6]],front?bark:dark);
    rect(fx+2,fy+1,5,2,front?'#b28c68':'#917256');rect(fx+4,fy+5,2,5,dark);
    rect(fx+1,fy+1,3,2,leaf);rect(fx+2,fy+1,2,1,c.light);
  };
  const back=[m.skill==='W'?7:m.walk?2+Math.round(m.step/2):2,m.skill==='R'?9:m.skill==='W'?11:16+y] as Point;
  const front=[m.wind?19:m.attack||m.skill==='Q'||m.skill==='W'||m.dash?27:23,m.skill==='E'?7:m.skill==='R'?10:m.skill==='W'?12:m.wind?11:m.attack?15:17+y] as Point;
  segment([11+x,14+y],[back[0]+4,back[1]+4],7,ink);segment([11+x,14+y],[back[0]+4,back[1]+4],5,dark);fist(back[0],back[1],false);
  segment([25+x,14+y],[front[0]+4,front[1]+4],7,ink);segment([25+x,14+y],[front[0]+4,front[1]+4],5,bark);fist(front[0],front[1],true);
  if(m.skill==='W'){segment([1,24],[9,19],2,bright);segment([3,29],[10,25],1,c.light);}
  if(m.skill==='E'){orb(p,30,5,4,'#8ab46e','#ebffbc');rect(30,0,1,3,bright);}
  if(m.skill==='Q'||m.skill==='R'){segment([3,30],[10,27],2,bright);segment([25,30],[34,28],2,c.light);}
  if(m.dash){rect(2,21,5,1,bright);rect(0,27,7,1,c.light);}
}
