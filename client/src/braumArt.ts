import type {ThemeColorDef} from './protocol';
import {arm,diamond,foot,ink,skin,shade,type Motion,type Pixels,type Point} from './rosterArtShared';

/** Broad frost guardian: bare scalp, thick moustache, fur-lined harness and
 * a deliberately oversized rune-carved door. Everything is on the 36px grid. */
export function braum(p:Pixels,c:ThemeColorDef,m:Motion,guarding:boolean) {
  const {poly,rect,segment}=p,x=m.lean,y=m.y,s=m.step;
  // Heavy walking cycle with independent knees and boots.
  poly([[10+x,21+y],[18+x,22+y],[16+s,30-m.rearLift],[8+s,30-m.rearLift],[9+s,26]],ink);
  poly([[11+x,22+y],[16+x,23+y],[15+s,28-m.rearLift],[10+s,28-m.rearLift]],'#585569');
  foot(p,8+s,31-m.rearLift,6,false,'#5b463b');
  poly([[18+x,22+y],[24+x,21+y],[27-s,30-m.frontLift],[18-s,30-m.frontLift]],ink);
  poly([[19+x,23+y],[23+x,23+y],[25-s,28-m.frontLift],[20-s,28-m.frontLift]],'#777788');
  foot(p,19-s,31-m.frontLift,7,true,'#5b463b');
  // Exaggerated shoulders and leather harness, colored sash distinguishes players.
  poly([[6+x,13+y],[10+x,9+y],[23+x,9+y],[29+x,14+y],[28+x,21+y],[23+x,26+y],[11+x,25+y],[7+x,21+y]],ink);
  poly([[8+x,14+y],[12+x,10+y],[23+x,11+y],[27+x,15+y],[25+x,22+y],[21+x,24+y],[12+x,23+y]],skin);
  poly([[9+x,14+y],[12+x,12+y],[16+x,13+y],[14+x,18+y],[12+x,21+y],[9+x,20+y]],shade);
  poly([[14+x,10+y],[18+x,10+y],[25+x,20+y],[23+x,23+y],[13+x,13+y]],'#6b4637');
  segment([16+x,12+y],[22+x,21+y],1,'#cfa877');
  poly([[9+x,21+y],[24+x,21+y],[24+x,24+y],[20+x,26+y],[10+x,24+y]],'#342a2c');
  rect(11+x,22+y,12,2,c.hex);diamond(p,18+x,23+y,2,'#d9b779','#fff2ae');
  // Fur pauldrons and frost embroidery.
  poly([[6+x,13+y],[6+x,10+y],[11+x,8+y],[14+x,11+y],[12+x,15+y],[9+x,14+y],[8+x,16+y]],ink);
  poly([[7+x,12+y],[11+x,9+y],[13+x,11+y],[11+x,14+y],[9+x,13+y],[8+x,15+y]],'#c9b9a8');
  rect(8+x,11+y,3,1,'#f7e8c8');
  // Bald head, strong brows and curled thick moustache.
  poly([[12+x,4+y],[15+x,1+y],[21+x,1+y],[24+x,4+y],[24+x,10+y],[20+x,14+y],[14+x,13+y],[11+x,9+y]],ink);
  poly([[13+x,4+y],[16+x,2+y],[21+x,2+y],[23+x,5+y],[22+x,11+y],[19+x,13+y],[15+x,12+y],[12+x,9+y]],skin);
  rect(14+x,3+y,4,1,'#ffd4a5');rect(13+x,6+y,2,3,shade);
  rect(19+x,5+y,3,1,'#4c342e');rect(20+x,6+y,2,1,'#293746');
  poly([[14+x,9+y],[16+x,7+y],[19+x,8+y],[22+x,7+y],[25+x,9+y],[24+x,11+y],[19+x,10+y],[15+x,11+y],[13+x,10+y]],'#493533');
  rect(18+x,11+y,3,1,'#fff1ce');rect(17+x,12+y,3,1,'#755044');
  // Free fist leads the strike, then withdraws behind the shield.
  let fist:Point=[8+x,22+y];
  if(m.wind)fist=[8+x,11+y];
  if(m.attack)fist=[33,14+y];
  // Q is fired from the door; brace the arm instead of snapping into the
  // melee punch pose and moving the entire shield at projectile launch.
  if(m.skill==='Q')fist=[14+x,20+y];
  if(m.skill==='R')fist=[23,3];
  if(m.dash||m.skill==='W')fist=[7,14+y];
  if(m.recover)fist=[10,25];
  arm(p,[10+x,15+y],fist,'#845b40',skin,7);
  rect(fist[0]-2,fist[1]-2,4,4,'#785840');rect(fist[0]-1,fist[1]-1,3,2,'#dab18b');
  // The door is front-carried, tilted during walking/charge and planted when E is up.
  const planted=guarding||m.skill==='E',slam=m.skill==='R';
  let sx=23+(m.walk?Math.round(s/2):0)+(m.attack?2:0),sy=11+y;
  if(planted){sx=24;sy=8+y;} else if(m.attack){sx=20;sy=13;} else if(m.wind){sx=22;sy=7+y;} else if(slam){sx=21;sy=3;} else if(m.dash||m.skill==='W'){sx=24;sy=5;}
  const w=planted?9:8,h=planted?24:22;
  const at=(dx:number,dy:number):Point=>[sx+dx,sy+dy];
  arm(p,[23+x,16+y],at(3,11),'#65483b',skin,5);
  poly([at(-2,-2),at(w-1,-1),at(w+2,3),at(w+1,h-4),at(w-3,h),at(-3,h-2),at(-5,h-6),at(-5,4)],ink);
  poly([at(-2,0),at(w-2,1),at(w,4),at(w,h-5),at(w-3,h-1),at(-2,h-3),at(-4,h-6),at(-4,4)],'#829ba6');
  poly([at(-1,2),at(w-3,3),at(w-2,6),at(w-2,h-6),at(w-4,h-4),at(-1,h-5),at(-2,h-7),at(-2,5)],'#365466');
  rect(sx-3,sy+3,2,h-9,'#c6e5ed');rect(sx+w-1,sy+6,1,h-12,'#536c7a');
  // Four interlocking frost tiles, rune and iron rivets.
  poly([at(2,3),at(w-3,4),at(w-2,9),at(3,8),at(1,6)],'#6caec7');
  poly([at(3,9),at(w-2,10),at(w-3,h-7),at(3,h-5),at(1,h-9)],'#487d99');
  diamond(p,sx+2,sy+11,4,planted?'#9febff':'#85bad0',planted?'#efffff':'#cee8ed');
  segment(at(2,5),at(2,8),1,'#d9f8ff');segment(at(2,14),at(2,h-5),1,'#9be4f7');
  rect(sx-2,sy+2,1,1,'#e3f6ff');rect(sx+w-2,sy+h-6,1,1,'#b8d5dd');
  if(planted){segment(at(-4,2),at(-4,h-6),1,'#d8fcff');rect(sx+w,sy+4,1,h-7,'#9beeff');}
  if(m.skill==='Q'){
    segment(at(w-1,6),at(w-1,15),2,'#8feaff');
    rect(sx+w-1,sy+10,4,2,'#e0ffff');
    rect(sx+w+2,sy+11,1,1,'#99edff');
  }
  if(slam){rect(3,30,7,1,'#c6f8ff');rect(29,31,5,1,'#91d8ee');}
  if(m.dash){rect(0,15,6,1,c.light);rect(1,22,7,1,'#d0edf2');}
}
