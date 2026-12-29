import type {ThemeColorDef} from './protocol';
import {arm,legs,ink,paleSteel,skin,shade,type Motion,type Pixels,type Point} from './rosterArtShared.ts';

interface WeaponPose { kama:Point; kamaAngle:number; kunai:Point; kunaiAngle:number }

/** Rear reverse-grip kunai and forward curved kama remain independently
 * readable and inside the 36x36 canvas in every pose. */
function weaponPose(m:Motion):WeaponPose {
  const y=m.y;
  if(m.dash||m.skill==='R')return {kama:[24,18+y],kamaAngle:.35,kunai:[10,20+y],kunaiAngle:2.55};
  if(m.wind)return {kama:[25,15+y],kamaAngle:-1.5,kunai:[10,18+y],kunaiAngle:2.2};
  if(m.attack||m.skill==='Q')return {kama:[25,15+y],kamaAngle:-.30,kunai:[10,21+y],kunaiAngle:2.6};
  if(m.recover)return {kama:[24,22],kamaAngle:1.0,kunai:[10,17],kunaiAngle:-2.55};
  if(m.skill==='E')return {kama:[24,22+y],kamaAngle:.95,kunai:[11,11+y],kunaiAngle:-2.0};
  if(m.skill==='W')return {kama:[24,19],kamaAngle:-.8,kunai:[10,17],kunaiAngle:2.25};
  const swing=m.walk?Math.sign(m.step):0;
  return {kama:[24+swing,20+y],kamaAngle:-.85+swing*.08,kunai:[10-swing,20+y],kunaiAngle:2.45+swing*.1};
}
function local(origin:Point,angle:number): (along:number,across:number)=>Point {
  const x=Math.cos(angle),y=Math.sin(angle);
  return (a,b)=>[origin[0]+a*x-b*y,origin[1]+a*y+b*x];
}
function kama(p:Pixels,grip:Point,angle:number,empowered:boolean){
  const pt=local(grip,angle),edge=empowered?'#e3ffe2':paleSteel,core=empowered?'#52dda1':'#95b0b5';
  p.segment(pt(-3,0),pt(4,0),3,ink);
  p.segment(pt(-2,0),pt(4,0),1,'#b49776');
  // Hooked blade with negative space below its sharpened cutting edge.
  p.poly([pt(2.5,0),pt(4,-3.5),pt(7.5,-2.5),pt(9,0),pt(9,2.5),pt(7.5,6),pt(6,6.5),pt(6.5,3.5),pt(6.5,1),pt(5,0),pt(4,1.5)],ink);
  p.poly([pt(3.5,0),pt(4.5,-2.5),pt(7.5,-1.5),pt(8,0),pt(8,2.5),pt(6.5,5),pt(7.5,1.5),pt(6.5,0),pt(5,-1)],core);
  p.segment(pt(4.5,-2.5),pt(7.5,-1.5),1,edge);
  p.segment(pt(7.5,-1.5),pt(8,1),1,edge);
  p.segment(pt(8,1),pt(8,2.5),1,edge);
  p.segment(pt(8,2.5),pt(6.5,5),1,edge);
  if(empowered){p.segment(pt(5,-2.5),pt(7.5,-1.5),1,'#a1ffb8');p.rect(...pt(8,5),1,1,'#e8ffc4');}
}
function kunai(p:Pixels,grip:Point,angle:number,empowered:boolean){
  const pt=local(grip,angle);
  p.segment(pt(-2,0),pt(2,0),3,ink);
  p.segment(pt(-1,0),pt(2,0),1,'#b49776');
  p.poly([pt(1.5,-1),pt(4,-2.5),pt(8.5,0),pt(4,2.5),pt(1.5,1)],ink);
  p.poly([pt(2,0),pt(4,-1.5),pt(7.5,0),pt(4,1.5)],empowered?'#56d9a2':'#738b96');
  p.poly([pt(2,0),pt(4,-1.5),pt(7.5,0)],empowered?'#dcffe3':paleSteel);
  if(empowered)p.segment(pt(4,-2.5),pt(7.5,0),1,'#9effb3');
}

export function akali(p:Pixels,c:ThemeColorDef,m:Motion,empowered:boolean){
  const {rect,poly,segment}=p,x=m.lean,y=m.y;
  const tail=m.dash?-5:m.walk?-Math.abs(m.step):0;
  // Acrobat assassin: bandanna face mask, high flying ponytail, bare midriff and crescent kama.
  poly([[17+x,3+y],[12+x,1+y],[8+tail,6],[6+tail,13],[8+tail,17],[11+x,9+y],[17+x,6+y]],ink);
  poly([[16+x,4+y],[12+x,3+y],[9+tail,7],[7+tail,13],[8+tail,14],[11+x,9+y]],'#353d4b');
  legs(p,c,m,'#354b4e','#72887d');
  rect(11+m.step,25-m.rearLift,3,3,'#c5bcaa');rect(22-m.step,27-m.frontLift,3,2,'#c5bcaa');
  poly([[12+x,12+y],[21+x,11+y],[25+x,16+y],[22+x,23+y],[13+x,24+y],[10+x,18+y]],ink);
  poly([[13+x,13+y],[21+x,13+y],[23+x,17+y],[20+x,22+y],[14+x,22+y],[12+x,18+y]],skin);
  poly([[12+x,12+y],[19+x,13+y],[22+x,17+y],[19+x,19+y],[13+x,18+y]],c.dark);
  rect(14+x,14+y,6,2,c.hex);rect(15+x,19+y,3,1,shade);rect(12+x,21+y,10,3,'#35454c');rect(15+x,21+y,7,2,c.light);
  poly([[12+x,5+y],[16+x,1+y],[22+x,2+y],[25+x,6+y],[24+x,12+y],[19+x,15+y],[13+x,12+y]],ink);
  poly([[13+x,5+y],[16+x,3+y],[22+x,3+y],[24+x,7+y],[23+x,10+y],[18+x,12+y],[14+x,10+y]],'#333944');
  rect(17+x,7+y,7,4,skin);rect(20+x,8+y,3,1,'#383443');
  poly([[14+x,9+y],[23+x,10+y],[23+x,13+y],[18+x,14+y],[14+x,12+y]],c.dark);
  rect(15+x,10+y,7,1,c.light);
  const pose=weaponPose(m);
  arm(p,[13+x,16+y],pose.kunai,c.dark,skin,4);
  kunai(p,pose.kunai,pose.kunaiAngle,empowered);
  arm(p,[22+x,15+y],pose.kama,c.hex,skin,4);
  kama(p,pose.kama,pose.kamaAngle,empowered);
  if(m.skill==='W'){rect(1,25,5,2,'#7d8996');rect(26,28,5,1,'#a3aeba');}
  if(m.dash||m.skill==='R'){segment([1,13],[8,13],1,c.light);segment([1,21],[6,21],2,'#e3f3e7');}
}
