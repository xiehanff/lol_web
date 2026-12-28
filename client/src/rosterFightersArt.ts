import type {ThemeColorDef} from './protocol';
import {arm,blade,diamond,facet,foot,legs,shield,spear,ink,steel,paleSteel,darkSteel,gold,lightGold,skin,shade,type Motion,type Pixels,type Point} from './rosterArtShared';

export function tryndamere(p:Pixels,c:ThemeColorDef,m:Motion,rage:boolean){
  const {rect,poly,segment}=p,x=m.lean,y=m.y;
  const trail=m.dash?-5:m.walk?-Math.abs(m.step):0;
  // Barbarian silhouette: fur cape, bare broad shoulders, long hair and a two-handed oversized blade.
  poly([[9+x,11+y],[21+x,13+y],[21+x,25],[17+trail,32],[5+trail,33],[8+x,23+y],[4+trail,19]],ink);
  poly([[9+x,13+y],[19+x,14+y],[19+x,24],[17+trail,29],[7+trail,31],[10+x,23+y],[6+trail,19]],'#674a43');
  rect(9+x,14+y,7,2,'#bba18a');rect(7+trail,27,7,2,'#aa8b71');
  legs(p,c,m,'#53473e','#866e58');
  poly([[11+x,12+y],[22+x,11+y],[27+x,16+y],[23+x,24+y],[13+x,24+y],[8+x,18+y]],ink);
  poly([[12+x,13+y],[21+x,13+y],[25+x,17+y],[21+x,22+y],[13+x,22+y],[10+x,17+y]],'#c28a62');
  rect(13+x,14+y,8,3,skin);rect(15+x,18+y,6,2,skin);rect(17+x,17+y,1,4,shade);
  poly([[11+x,12+y],[15+x,12+y],[23+x,22+y],[20+x,23+y],[12+x,17+y]],c.dark);
  rect(13+x,22+y,10,3,'#503d38');rect(17+x,22+y,4,3,gold);rect(18+x,23+y,2,1,lightGold);
  poly([[11+x,6+y],[13+x,2+y],[20+x,1+y],[25+x,5+y],[25+x,13+y],[20+x,15+y],[12+x,14+y],[9+x,17+y]],ink);
  poly([[12+x,6+y],[15+x,3+y],[20+x,2+y],[23+x,6+y],[22+x,13+y],[13+x,12+y],[10+x,15+y]],'#493b38');
  rect(16+x,6+y,8,6,skin);rect(16+x,6+y,2,5,shade);rect(20+x,8+y,3,1,rage||m.skill==='R'?'#ff6258':'#4b3233');
  rect(18+x,12+y,5,2,'#573e37');
  rect(13+x,4+y,9,2,darkSteel);rect(17+x,3+y,2,3,steel);
  let grip:Point=[25,21+y],tip:Point=[33,1+y];
  if(m.wind){grip=[18,12+y];tip=[3,1];}
  if(m.attack){grip=[19,15+y];tip=[35,15+y];}
  if(m.recover){grip=[24,23];tip=[34,32];}
  if(m.skill==='E'||m.dash){grip=[22,20];tip=[35,18];}
  if(m.skill==='Q'||m.skill==='R'){grip=[22,12];tip=[29,1];}
  if(m.skill==='W'){grip=[24,20];tip=[34,7];}
  arm(p,[12+x,16+y],[grip[0]-3,grip[1]+2],skin,shade,5);
  arm(p,[23+x,15+y],grip,skin,shade,6);
  blade(p,grip,tip,rage||m.skill==='R'?'#e78e71':paleSteel,rage?'#ffdb8d':'#728ca8',4,true);
  if(rage||m.skill==='R'){rect(11+x,8+y,3,1,'#ff8d69');rect(3,24,4,1,'#f49870');rect(27,5,2,2,'#ffcc82');}
  if(m.skill==='W'){segment([5,13],[2,17],1,lightGold);segment([5,20],[1,22],1,lightGold);}
}

export function pantheon(p:Pixels,c:ThemeColorDef,m:Motion,charged:boolean){
  const {rect,poly,segment}=p,x=m.lean,y=m.y;
  // Classical round shield, forward-pointed spear, crested face-concealing bronze helmet.
  const cape=m.dash?-5:m.walk?-Math.abs(m.step):0;
  poly([[10+x,12+y],[21+x,14+y],[16+x,26],[8+cape,33],[3+cape,30],[7+x,18+y]],ink);
  poly([[11+x,14+y],[19+x,15+y],[15+x,25],[8+cape,31],[5+cape,29],[8+x,19+y]],'#883c46');
  poly([[10+x,16+y],[13+x,16+y],[12+x,25],[6+cape,30],[8+x,21+y]],c.dark);
  legs(p,c,m,'#5e584b','#a58a60');
  poly([[12+x,12+y],[22+x,11+y],[26+x,16+y],[23+x,24+y],[13+x,24+y],[10+x,18+y]],ink);
  poly([[13+x,13+y],[21+x,13+y],[24+x,17+y],[21+x,22+y],[14+x,22+y],[12+x,18+y]],'#bb9968');
  rect(14+x,14+y,7,2,lightGold);rect(16+x,16+y,6,4,c.hex);rect(14+x,21+y,9,3,gold);
  poly([[12+x,5+y],[14+x,2+y],[20+x,1+y],[24+x,4+y],[26+x,8+y],[23+x,14+y],[16+x,14+y],[12+x,12+y]],ink);
  poly([[13+x,5+y],[16+x,3+y],[21+x,3+y],[24+x,6+y],[24+x,11+y],[22+x,12+y],[17+x,12+y],[13+x,10+y]],'#bb9561');
  rect(17+x,6+y,7,3,'#2d3040');rect(21+x,7+y,2,1,'#f8dfae');rect(19+x,9+y,3,4,gold);
  poly([[11+x,3+y],[10+x,1+y],[17+x,0+y],[22+x,2+y],[20+x,4+y],[14+x,4+y]],'#bc4b54');
  rect(13+x,1+y,5,1,'#f28b77');
  let grip:Point=[25,19+y],tip:Point=[32,3+y],end:Point=[14,32];
  if(m.wind){grip=[18,12+y];tip=[30,3];end=[6,20+y];}
  if(m.charge){grip=[12,10+y];tip=[32,7+y];end=[1,12+y];}
  if(m.attack||m.skill==='Q'){grip=[22,15+y];tip=[35,14+y];end=[2,16+y];}
  if(m.recover){grip=[24,22];tip=[35,29];end=[7,13];}
  if(m.dash||m.skill==='W'){grip=[23,16+y];tip=[35,14+y];end=[7,24];}
  if(m.skill==='R'){grip=[24,13];tip=[25,0];end=[20,31];}
  arm(p,[23+x,15+y],grip,'#9a815d','#ba9763',5);
  spear(p,grip,tip,end,charged||m.charge?'#fff2b5':paleSteel);
  const sx=m.charge?25:m.skill==='E'||m.skill==='W'?26:m.dash?23:10+(m.walk?Math.round(m.step/2):0);
  const sy=m.skill==='E'?16:20+y;
  arm(p,[13+x,15+y],[sx,sy],gold,'#947c63',5);
  shield(p,sx,sy,m.skill==='E'?9:7,c.dark, gold);
  if(charged||m.skill==='R')diamond(p,sx,sy,3,lightGold,'#fff6d6');
  if(m.skill==='Q')segment([29,12],[35,10],1,lightGold);
  if(m.dash||m.skill==='R'){rect(1,19,6,1,'#e7b283');rect(4,27,4,2,c.light);}
}

export function masteryi(p:Pixels,c:ThemeColorDef,m:Motion,empowered:boolean,bladeGlow=0){
  const {rect,poly,segment}=p,x=m.lean,y=m.y;
  const trail=m.dash?-6:m.walk?-Math.abs(m.step):0;
  // Slender Wuju duelist with distinctive multiple-lens visor and long curved katana.
  poly([[11+x,11+y],[19+x,13+y],[18+x,25],[11+trail,32],[5+trail,30],[9+x,22+y]],ink);
  poly([[12+x,13+y],[17+x,14+y],[16+x,24],[11+trail,29],[7+trail,29],[11+x,21+y]],c.dark);
  segment([12+x,15+y],[9+trail,28],2,c.light);
  legs(p,c,m,'#4c5945','#809076');
  poly([[12+x,12+y],[21+x,11+y],[25+x,16+y],[22+x,23+y],[13+x,24+y],[10+x,18+y]],ink);
  poly([[13+x,13+y],[20+x,13+y],[23+x,17+y],[21+x,22+y],[14+x,22+y],[12+x,18+y]],'#50645d');
  poly([[13+x,13+y],[18+x,14+y],[22+x,17+y],[19+x,21+y],[14+x,20+y]],c.hex);
  rect(15+x,16+y,4,2,c.light);rect(14+x,21+y,8,2,gold);
  poly([[11+x,6+y],[14+x,2+y],[21+x,1+y],[25+x,5+y],[26+x,12+y],[20+x,15+y],[13+x,12+y]],ink);
  poly([[13+x,6+y],[15+x,3+y],[21+x,3+y],[24+x,6+y],[24+x,11+y],[20+x,13+y],[14+x,11+y]],'#957d59');
  rect(14+x,5+y,10,6,'#405a52');
  for(const [cx,cy] of [[16,6],[20,6],[23,8],[15,9],[19,9]]){rect(cx+x,cy+y,2,2,'#b5f5aa');rect(cx+x,cy+y,1,1,'#fff8cd');}
  rect(18+x,11+y,5,1,'#d9c093');
  let grip:Point=[25,20+y],tip:Point=[33,4+y];
  if(m.wind){grip=[18,12+y];tip=[5,1];}
  if(m.attack||m.skill==='Q'||m.dash){grip=[20,15+y];tip=[35,14+y];}
  if(m.recover){grip=[24,21];tip=[34,29];}
  if(m.skill==='E'||m.skill==='R'){grip=[24,14];tip=[32,0];}
  if(m.skill==='W'||m.charge){grip=[18,18+y];tip=[19,1+y];}
  arm(p,[22+x,15+y],grip,c.dark,gold,5);
  arm(p,[13+x,15+y],[grip[0]-2,grip[1]+2],c.hex,skin,4);
  if(bladeGlow){
    const length=Math.hypot(tip[0]-grip[0],tip[1]-grip[1]),u=(tip[0]-grip[0])/length,v=(tip[1]-grip[1])/length;
    const at=(t:number,w:number):Point=>[grip[0]+u*t-v*w,grip[1]+v*t+u*w];
    // Thin translucent halo, crisp cyan-green edge and an opaque white-hot core.
    const halo=bladeGlow===1?3.8:4.7;
    poly([at(length,0),at(length-3,halo),at(5,halo),at(3,0),at(5,-halo),at(length-3,-halo)],
      bladeGlow===1?'rgba(62,242,205,.37)':'rgba(82,255,181,.55)');
    blade(p,grip,tip,'#e6fffa','#80ffdd',2,true);
    poly([at(length,0),at(length-4,3),at(5,2),at(5,-2),at(length-4,-2)],'#64fbd2');
    segment(at(5,0),at(length-2,0),2,'#f6fffe');
    const spark=at(bladeGlow===1?length*.72:length*.46,bladeGlow===1?3:-3);
    rect(spark[0],spark[1],2,2,'#dffff0');
  }else{
    blade(p,grip,tip,empowered||m.skill==='E'||m.skill==='R'?'#b5f5bd':paleSteel,'#77928a',2,true);
  }
  if(m.skill==='W'){rect(6,18,3,2,'#bef8a8');rect(29,21,3,2,'#bef8a8');}
  if(m.dash||m.skill==='Q'||m.skill==='R'){segment([0,12],[8,12],1,c.light);segment([1,21],[9,21],2,'#b5f5aa');}
}

export function leona(p:Pixels,c:ThemeColorDef,m:Motion,radiant:boolean){
  const {rect,poly,segment}=p,x=m.lean,y=m.y;
  const train=m.dash?-4:m.walk?-Math.abs(m.step):0;
  // Tall gold-armored sun guardian, pointed tiara and burnished sun shield.
  poly([[12+x,12+y],[21+x,12+y],[19+x,27],[11+train,33],[6+train,31],[9+x,21+y]],ink);
  poly([[13+x,14+y],[19+x,14+y],[17+x,25],[11+train,30],[8+train,30],[11+x,21+y]],c.dark);
  rect(10+train,26,4,2,gold);
  legs(p,c,m,'#74594b','#bd996b');
  facet(p,[[10+x,12+y],[22+x,11+y],[27+x,16+y],[23+x,24+y],[13+x,24+y],[9+x,18+y]],
    [[12+x,13+y],[21+x,13+y],[25+x,16+y],[21+x,22+y],[14+x,22+y],[11+x,18+y]],
    [[13+x,13+y],[20+x,13+y],[23+x,16+y],[15+x,17+y]],'#bb9965',lightGold);
  poly([[14+x,14+y],[19+x,13+y],[22+x,17+y],[19+x,21+y],[15+x,19+y]],c.hex);
  diamond(p,18+x,17+y,3,gold,lightGold);rect(13+x,21+y,10,2,gold);
  // Auburn hair and a winged solar tiara.
  poly([[10+x,6+y],[14+x,2+y],[21+x,1+y],[26+x,6+y],[26+x,13+y],[21+x,17+y],[12+x,15+y],[9+x,12+y]],ink);
  poly([[12+x,6+y],[15+x,3+y],[21+x,3+y],[24+x,7+y],[24+x,13+y],[20+x,15+y],[13+x,13+y]],'#a36b48');
  rect(16+x,6+y,8,6,skin);rect(16+x,6+y,2,5,shade);rect(21+x,8+y,2,1,'#6b6473');
  poly([[12+x,6+y],[12+x,1+y],[16+x,4+y],[19+x,1+y],[22+x,4+y],[25+x,2+y],[24+x,7+y],[17+x,6+y]],gold);
  rect(18+x,3+y,3,2,lightGold);
  let grip:Point=[25,20+y],tip:Point=[33,4+y];
  if(m.wind){grip=[20,12+y];tip=[8,1];}
  if(m.attack||m.skill==='Q'||m.skill==='E'||m.dash){grip=[20,15+y];tip=[35,14+y];}
  if(m.recover){grip=[24,22];tip=[34,31];}
  if(m.skill==='W'){grip=[26,20];tip=[26,1];}
  if(m.skill==='R'){grip=[23,12];tip=[29,0];}
  arm(p,[23+x,15+y],grip,gold,gold,5);
  blade(p,grip,tip,m.skill==='Q'||m.skill==='R'||radiant?'#ffe4a0':paleSteel,gold,3);
  const sx=m.skill==='W'?20:m.skill==='Q'?24:9+(m.walk?Math.round(m.step/2):0),sy=m.skill==='W'?19:21+y;
  arm(p,[12+x,15+y],[sx,sy],gold,gold,5);shield(p,sx,sy,m.skill==='W'?9:8,c.dark,gold);
  for(const [dx,dy] of [[-4,0],[4,0],[0,-4],[0,4]])segment([sx+dx,sy+dy],[sx+dx*1.4,sy+dy*1.4],1,lightGold);
  if(radiant||m.skill==='R'){diamond(p,sx,sy,3,lightGold,'#fff9cb');rect(31,3,2,2,lightGold);}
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
  const grip:Point=m.wind?[20,11+y]:m.attack||m.skill==='Q'||m.dash?[26,14+y]:m.recover?[23,23]:[24,18+y];
  arm(p,[22+x,15+y],grip,c.hex,skin,4);
  const [gx,gy]=grip;segment([gx-4,gy+7],[gx+2,gy-4],3,ink);segment([gx-4,gy+7],[gx+2,gy-4],1,'#ad8b75');
  poly([[gx+1,gy-5],[gx+8,gy-6],[gx+10,gy-2],[gx+5,gy-3],[gx+3,gy],[gx+1,gy-2]],ink);
  poly([[gx+2,gy-4],[gx+8,gy-5],[gx+9,gy-3],[gx+5,gy-4],[gx+3,gy-1]],empowered?'#dff9be':paleSteel);
  const rear:Point=m.skill==='E'?[10,12+y]:[9,20+y];
  arm(p,[13+x,16+y],rear,c.dark,skin,4);
  if(m.skill==='Q'||m.skill==='E'){diamond(p,30,12+y,2,paleSteel,'#e8ffff');segment([6,15],[3,12],1,paleSteel);}
  if(m.skill==='W'){rect(1,25,5,2,'#7d8996');rect(26,28,5,1,'#a3aeba');}
  if(m.dash||m.skill==='R'){segment([1,13],[8,13],1,c.light);segment([0,21],[6,21],2,'#e3f3e7');}
}
