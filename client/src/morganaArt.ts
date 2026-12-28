import type {ThemeColorDef} from './protocol';
import {arm,diamond,foot,orb,ink,type Motion,type Pixels,type Point} from './rosterArtShared';

/** Original winged sorceress silhouette. Wing geometry and arm placement are
 * part of each pose rather than static decorations layered above the sprite. */
export function morgana(p:Pixels,c:ThemeColorDef,m:Motion,empowered:boolean){
  const {poly,rect,segment}=p,x=m.lean,y=m.y;
  const flare=m.skill==='R'?5:m.skill==='E'?3:m.attack?2:m.wind?-2:m.dash?-4:m.walk?m.step:0;
  const lift=m.skill==='W'?-4:m.skill==='Q'?-1:m.skill==='R'?-5:m.stagger?3:0;
  const wing=(side:-1|1)=>{
    const pt=(a:number,b:number):Point=>[18+side*a+x,b+y];
    const spread=Math.max(9,Math.min(17,14+flare));
    poly([pt(4,13),pt(8,7+lift),pt(spread,2+lift),pt(spread-2,11+lift),pt(spread+1,17),
      pt(spread-4,19),pt(spread-2,24),pt(7,22),pt(4,20)],ink);
    poly([pt(5,14),pt(9,8+lift),pt(spread-1,4+lift),pt(spread-3,12+lift),pt(spread,16),
      pt(spread-5,18),pt(spread-3,22),pt(7,20)],'#382647');
    poly([pt(6,14),pt(10,8+lift),pt(spread-2,6+lift),pt(spread-4,13+lift),pt(7,18)],'#735089');
    poly([pt(7,15),pt(spread-3,14+lift),pt(spread-1,17),pt(spread-6,18),pt(8,20)],'#503064');
    segment(pt(8,11+lift),pt(spread-2,5+lift),1,empowered||m.skill==='R'?'#dd9bff':'#a26bb1');
    segment(pt(8,17),pt(spread-3,19),1,'#9060a3');
  };
  wing(-1);wing(1);
  foot(p,13+m.step,32-m.rearLift,4,false,'#3b213d');
  foot(p,19-m.step,32-m.frontLift,5,true,'#5a4267');
  const drift=m.walk?m.step/2:m.dash?-4:0;
  poly([[13+x,12+y],[22+x,11+y],[25+x,18+y],[21+x,23+y],[27+drift,32],[20+drift,34],[17+x,30],[10+drift,34],[8+drift,31],[13+x,23+y],[10+x,17+y]],ink);
  poly([[14+x,13+y],[21+x,13+y],[23+x,18+y],[19+x,23+y],[25+drift,31],[20+drift,32],[17+x,28],[11+drift,32],[10+drift,31],[15+x,22+y]],'#49304e');
  poly([[14+x,14+y],[19+x,14+y],[22+x,18+y],[18+x,23+y],[15+x,22+y]],c.hex);
  poly([[18+x,23+y],[21+x,27],[23+drift,31],[19+drift,30],[16+x,26]],c.dark);
  rect(14+x,20+y,8,2,'#9c6aa6');diamond(p,18+x,18+y,2,'#d9a5da','#ffe0f1');
  // Black hood horns, pale face, and violet cascading hair.
  poly([[12+x,5+y],[15+x,2+y],[20+x,2+y],[24+x,5+y],[25+x,13+y],[22+x,16+y],[13+x,15+y],[10+x,10+y]],ink);
  poly([[13+x,6+y],[16+x,3+y],[21+x,3+y],[23+x,6+y],[23+x,12+y],[20+x,14+y],[13+x,13+y]],'#51345e');
  rect(16+x,7+y,7,5,'#e1b9ce');rect(20+x,8+y,2,1,'#9b56c5');rect(21+x,11+y,2,1,'#aa6d9b');
  poly([[11+x,8+y],[12+x,0+y],[16+x,4+y],[19+x,3+y],[23+x,0+y],[25+x,8+y],[22+x,7+y],[19+x,5+y],[16+x,6+y]],ink);
  poly([[13+x,6+y],[13+x,2+y],[16+x,5+y],[19+x,4+y],[22+x,2+y],[23+x,6+y],[19+x,5+y]],'#86588e');
  rect(18+x,4+y,2,2,'#f0b6ee');
  // Hand and orb move through windup, release, ground cast, shield cast and ultimate.
  let palm:Point=[25,18+y],other:Point=[10,19+y],magic:Point=[29,14+y];
  if(m.wind){palm=[21,10+y];other=[9,15+y];magic=[27,5+y];}
  if(m.attack||m.skill==='Q'){palm=[29,15+y];other=[10,18+y];magic=[32,14+y];}
  if(m.recover){palm=[25,23];magic=[29,25];}
  if(m.skill==='W'){palm=[21,24];other=[12,24];magic=[19,30];}
  if(m.skill==='E'){palm=[24,10];other=[10,12];magic=[27,7];}
  if(m.skill==='R'){palm=[27,8];other=[8,8];magic=[31,5];}
  if(m.charge){palm=[23,14];other=[13,14];magic=[18,8];}
  if(m.dash){palm=[24,13];other=[9,17];magic=[30,11];}
  arm(p,[13+x,15+y],other,c.dark,'#ce9eb7',4);
  arm(p,[22+x,15+y],palm,c.dark,'#e1adce',4);
  orb(p,magic[0],magic[1],m.skill==='Q'?4:3,'#6a3485','#e1aeff');
  if(m.skill==='W'){rect(4,31,4,1,'#aa65d7');rect(28,31,5,1,'#aa65d7');}
  if(m.skill==='E'){segment([4,17],[7,9],1,'#d5a0ff');segment([28,12],[33,20],1,'#d5a0ff');}
  if(m.skill==='R'){orb(p,4,6,3,'#6a3485','#edc6ff');segment([7,7],[11,13],1,'#d0a2e9');segment([29,8],[26,14],1,'#d0a2e9');}
  if(m.dash){rect(2,25,7,1,'#b97ee2');rect(0,29,5,1,c.light);}
}
