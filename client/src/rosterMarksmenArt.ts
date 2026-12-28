import type { ThemeColorDef } from './protocol';
import {arm,firearm,legs,foot,ink,gold,lightGold,skin,shade,steel,paleSteel,darkSteel,type Pixels,type Motion,type Point} from './rosterArtShared';

export function missfortune(p:Pixels,c:ThemeColorDef,m:Motion,empowered:boolean){
  const {rect,poly,segment}=p,x=m.lean,y=m.y;
  const shoot=m.attack||m.skill==='Q'||m.skill==='E'||m.skill==='R';
  const volley=m.skill==='R', wind=m.wind||m.charge;
  // The captain's oversized tricorn, red-orange curls and curled coat tails make
  // the silhouette recognizable even when the selected outfit hue changes.
  const trailing=m.dash?-4:m.walk?-Math.abs(m.step):0;
  poly([[12+x,8+y],[8+x,11+y],[5+trailing,24],[7+trailing,31],[13+x,27],[15+x,17+y]],ink);
  poly([[12+x,9+y],[9+x,12+y],[6+trailing,23],[8+trailing,28],[12+x,25],[14+x,17+y]],'#af4932');
  segment([10+x,13+y],[8+trailing,25],2,'#ed7650');
  legs(p,c,m,'#442e3b','#725162');
  poly([[11+x,13+y],[22+x,12+y],[26+x,16+y],[23+x,22+y],[25,29],[18+x,26],[13+x,30],[8+trailing,29],[12+x,22+y]],ink);
  poly([[12+x,14+y],[21+x,14+y],[24+x,16+y],[22+x,22+y],[23,27],[18+x,24],[13+x,28],[10+trailing,27],[14+x,21+y]],c.dark);
  poly([[13+x,14+y],[18+x,15+y],[21+x,19+y],[18+x,23+y],[14+x,22+y]],c.hex);
  rect(14+x,14+y,6,2,'#f8d8be');rect(15+x,19+y,7,2,'#663b42');rect(17+x,19+y,2,2,lightGold);
  rect(13+x,23+y,7,2,gold);
  rect(10+x,14+y,5,2,lightGold);rect(21+x,14+y,4,2,lightGold);
  // Face and broad tricorn hat: gold piping and a feather accent.
  poly([[13+x,6+y],[21+x,5+y],[25+x,8+y],[24+x,13+y],[20+x,15+y],[13+x,12+y]],ink);
  rect(15+x,7+y,8,6,skin);rect(15+x,7+y,2,5,shade);rect(21+x,9+y,2,1,'#35606c');rect(20+x,12+y,2,1,'#ba4e51');
  poly([[11+x,5+y],[9+x,1+y],[14+x,3+y],[17+x,1+y],[22+x,1+y],[26+x,3+y],[29+x,2+y],[27+x,7+y],[23+x,10+y],[13+x,8+y],[7+x,7+y]],ink);
  poly([[10+x,3+y],[14+x,5+y],[18+x,2+y],[22+x,3+y],[26+x,5+y],[27+x,4+y],[25+x,7+y],[22+x,8+y],[12+x,7+y],[9+x,6+y]],'#683843');
  rect(12+x,6+y,13,1,gold);rect(18+x,3+y,3,2,lightGold);
  segment([24+x,4+y],[28+x,0+y],2,'#e8c2b3');
  let rear:Point=[9+(m.walk?m.step:0),21+y], rearTip:Point=[4+(m.walk?m.step:0),20+y];
  let hand:Point=[24,19+y], tip:Point=[31,19+y];
  if(wind){rear=[17,11+y];rearTip=[24,7+y];hand=[22,13+y];tip=[29,8+y];}
  if(shoot){rear=[20,21+y];rearTip=[29,21+y];hand=[25,14+y];tip=[31,14+y];}
  if(volley){rear=[23,22+y];rearTip=[32,22+y];hand=[25,11+y];tip=[32,11+y];}
  if(m.skill==='W'||m.dash){rear=[11,16+y];rearTip=[5,13+y];hand=[24,15+y];tip=[31,13+y];}
  if(m.recover){rear=[13,22+y];rearTip=[7,24+y];hand=[24,21+y];tip=[29,25+y];}
  arm(p,[13+x,15+y],rear,c.dark);firearm(p,rear,rearTip,'#b99a68',lightGold,volley||m.attack);
  arm(p,[23+x,15+y],hand,c.hex);firearm(p,hand,tip,'#b99a68',lightGold,shoot);
  if(m.skill==='W'||m.dash||empowered){rect(1,16,5,1,c.light);rect(3,27,6,1,'#ffbf8a');}
  if(m.skill==='E'){rect(28,8,2,2,lightGold);rect(31,11,1,2,'#ffb85c');}
}

function braid(p:Pixels,points:Point[],bright=false){
  for(let i=0;i+1<points.length;i++){
    p.segment(points[i],points[i+1],5,ink);p.segment(points[i],points[i+1],3,bright?'#5ecfe0':'#387baf');
  }
  for(let i=1;i<points.length;i+=2){
    const [x,y]=points[i];p.rect(x-1,y-1,2,2,bright?'#a8f4fa':'#85c9e8');
  }
  const tail=points[points.length-1];p.rect(tail[0]-1,tail[1]-1,3,2,'#ed8cae');
}
export function jinx(p:Pixels,c:ThemeColorDef,m:Motion,rocket:boolean){
  const {rect,poly,segment}=p,x=m.lean,y=m.y,wind=m.wind||m.charge;
  const fire=m.attack||m.skill==='W'||m.skill==='R';
  const hair=m.dash?-5:m.walk?m.step/2:0;
  // Two individually articulated, unmistakably long cyan braids.
  braid(p,[[14+x,5+y],[9+x,9+y],[6+hair,16],[4+hair,22],[3+hair,28],[7+hair,32]]);
  braid(p,[[21+x,5+y],[25+x,9+y],[25+x,13+y],[22+hair,21],[23+hair,27],[19+hair,32]],true);
  // Slim mismatched pants, boots and low-slung belt.
  legs(p,c,m,'#69496a','#394d72');
  rect(11+m.step,26-m.rearLift,3,2,'#ef9eae');rect(22-m.step,27-m.frontLift,3,1,'#b4e7f1');
  poly([[12+x,12+y],[22+x,13+y],[24+x,17+y],[22+x,23+y],[13+x,24+y],[10+x,18+y]],ink);
  poly([[13+x,13+y],[21+x,14+y],[22+x,17+y],[20+x,22+y],[14+x,22+y],[12+x,18+y]],skin);
  poly([[12+x,13+y],[19+x,13+y],[22+x,15+y],[21+x,18+y],[13+x,17+y]],'#4e394e');
  rect(15+x,14+y,6,2,c.hex);rect(16+x,18+y,3,1,shade);
  rect(13+x,21+y,9,3,'#4a3449');rect(17+x,22+y,3,2,gold);rect(20+x,23+y,2,2,'#f19cb8');
  // Sharply angled turquoise bangs and mischievous eyes.
  poly([[12+x,6+y],[13+x,2+y],[19+x,1+y],[24+x,4+y],[25+x,10+y],[22+x,14+y],[14+x,13+y],[11+x,10+y]],ink);
  rect(14+x,6+y,10,6,'#e8b8a0');rect(19+x,9+y,2,1,'#ab3564');rect(22+x,9+y,2,1,'#ab3564');
  rect(20+x,11+y,3,1,'#c97684');
  poly([[12+x,6+y],[14+x,3+y],[19+x,2+y],[23+x,4+y],[23+x,8+y],[19+x,5+y],[17+x,9+y],[13+x,8+y]],'#408fb7');
  rect(15+x,4+y,3,2,'#94e6f8');rect(20+x,4+y,3,1,'#76cbe8');
  const rear:Point=wind?[17,12+y]:m.skill==='E'?[14,20+y]:[18,20+y];
  let hand:Point=wind?[22,13+y]:fire?[25,15+y]:[23,18+y], tip:Point=wind?[32,10+y]:fire?[31,15+y]:[32,19+y];
  if(m.recover){hand=[22,21+y];tip=[30,25+y];}
  if(m.dash){hand=[25,16+y];tip=[33,17+y];}
  arm(p,[13+x,15+y],rear,'#e5c2ad');
  arm(p,[22+x,16+y],hand,'#eac1b2');
  // Fishbones and Pow-Pow are completely different silhouettes. Rocket state
  // is authoritative from the snapshot, not inferred from local presses.
  const rockets=rocket||m.skill==='R';
  if(rockets){
    const gx=hand[0],gy=hand[1];
    poly([[gx-5,gy-5],[gx+4,gy-6],[tip[0]+2,tip[1]-4],[tip[0]+4,tip[1]],[tip[0]+1,tip[1]+4],[gx-4,gy+5],[gx-6,gy+1]],ink);
    poly([[gx-4,gy-4],[gx+3,gy-5],[tip[0]+1,tip[1]-3],[tip[0]+2,tip[1]],[tip[0],tip[1]+3],[gx-4,gy+4]],'#647a9b');
    rect(gx-2,gy-3,5,2,c.light);rect(tip[0]-2,tip[1]-2,2,2,'#ffd37c');
    rect(gx+1,gy+1,8,2,'#293344');for(let i=0;i<4;i++)rect(gx+2+i*2,gy+1,1,1,'#ffe1db');
    if(fire){rect(31,tip[1]-2,4,5,'#ff9c60');rect(34,tip[1]-1,2,3,'#fff1bd');}
  }else{
    const bx=hand[0],by=hand[1];rect(bx-3,by-5,8,11,ink);rect(bx-2,by-3,6,7,'#667a9a');
    rect(bx-1,by-2,4,2,c.hex);rect(bx-2,by+2,5,2,'#b78bba');
    for(let i=-2;i<=2;i+=2){segment([bx+3,by+i],[tip[0],tip[1]+i],3,ink);segment([bx+3,by+i],[tip[0]-1,tip[1]+i],1,paleSteel);}
    rect(tip[0]-1,tip[1]-4,3,8,'#4c5a75');rect(tip[0],tip[1]-2,1,4,'#b8cbe1');
    if(fire){rect(tip[0]+2,tip[1]-2,3,4,'#ffba65');rect(tip[0]+3,tip[1]-1,2,2,'#fff7d8');}
  }
  if(m.skill==='E'){rect(12,26,4,4,ink);rect(13,27,2,2,'#f295c3');rect(13,25,1,2,lightGold);}
  if(m.skill==='Q')rect(27,10,3,1,c.light);
}
