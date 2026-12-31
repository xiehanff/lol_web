import type {SnapshotPlayer,SnapshotStatus,CombatStatusKind} from './protocol';

/** All indicators derive from authoritative snapshots, not local timers. */
export function annieCharge(p:SnapshotPlayer){
  const max=p.skills.passiveMaxStacks??0;
  const current=Math.max(0,Math.min(max,p.skills.passiveStacks??0));
  return {max,current,ready:p.alive&&max>0&&current===max};
}
export function stackReadyLabel(p:SnapshotPlayer):string|undefined{return p.championId==='annie'?'眩晕就绪':p.championId==='pantheon'?'强化就绪':p.championId==='masteryi'?'双击就绪':p.championId==='ezreal'?'攻速满层':undefined;}
export function drawAnnieCharge(ctx:CanvasRenderingContext2D,p:SnapshotPlayer,x:number,y:number,w:number,time:number):void{
  const {current,max,ready}=annieCharge(p);if(!max)return;
  ctx.save();
  const labelW=ready?45:23,gap=2,cell=(w-labelW-gap*(max-1)-4)/max;
  for(let i=0;i<max;i++){
    ctx.fillStyle=i<current?(ready?'#ffd36e':'#b48cf6'):'#172238';
    ctx.fillRect(x+i*(cell+gap),y,cell,6);
    ctx.strokeStyle=ready?'#fff0b1':'#64748b';ctx.lineWidth=.8;ctx.strokeRect(x+i*(cell+gap),y,cell,6);
  }
  ctx.font='bold 9px Microsoft YaHei,sans-serif';ctx.textAlign='right';ctx.textBaseline='middle';
  ctx.fillStyle=ready?'#ffe0a0':'#d6c8f5';ctx.shadowColor='#0c0b1b';ctx.shadowBlur=4;
  if(ready)ctx.globalAlpha=.84+.16*Math.sin(time*7);
  ctx.fillText(ready?(stackReadyLabel(p)??'就绪'):current+'/'+max,x+w,y+3);
  ctx.restore();
}
function star(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,angle:number){
  ctx.beginPath();for(let i=0;i<8;i++){const a=angle+i*Math.PI/4,len=i%2?r*.32:r;
    const px=x+Math.cos(a)*len,py=y+Math.sin(a)*len;if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}
  ctx.closePath();ctx.fill();ctx.stroke();
}
export function drawStunIcon(ctx:CanvasRenderingContext2D,x:number,y:number,time:number,scale=1):void{
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  ctx.fillStyle='#2f2049';ctx.strokeStyle='#fbd981';ctx.lineWidth=2;
  ctx.beginPath();ctx.arc(0,0,10,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.strokeStyle='#fff0c1';ctx.lineWidth=1.7;ctx.beginPath();
  for(let i=0;i<=24;i++){const a=i*.23+time*6,r=i/24*7;
    if(i===0)ctx.moveTo(0,0);else ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);}
  ctx.stroke();
  for(let i=0;i<3;i++){const a=time*4+i*Math.PI*2/3;ctx.fillStyle='#ffecaa';ctx.strokeStyle='#5b405c';ctx.lineWidth=.7;
    star(ctx,Math.cos(a)*17,Math.sin(a)*6,4,a);}
  ctx.restore();
}

const themes:Record<CombatStatusKind,{label:string;short:string;color:string}>={
  stun:{label:'眩晕',short:'晕',color:'#fbd981'},silence:{label:'沉默',short:'沉',color:'#c6b7e9'},
  slow:{label:'减速',short:'缓',color:'#8fe7ff'},as_slow:{label:'攻速降低',short:'攻',color:'#9aaee9'},
  blind:{label:'失明',short:'盲',color:'#f6d996'},knockup:{label:'击飞',short:'飞',color:'#ffbf95'},
  knockback:{label:'击退',short:'退',color:'#f0ad87'},root:{label:'禁锢',short:'缚',color:'#b6a5f8'},
  charm:{label:'魅惑',short:'魅',color:'#ff9dcc'},haste:{label:'加速',short:'速',color:'#8cf0b4'},
  shield:{label:'护盾',short:'盾',color:'#d3e6ff'},magicShield:{label:'魔法盾',short:'魔',color:'#ca9dff'},controlShield:{label:'魔法盾・免控',short:'免控',color:'#b78aff'},
  resistance:{label:'双抗提升',short:'抗',color:'#b7e7f8'},
  unstoppable:{label:'不可阻挡',short:'霸',color:'#f7d17a'},
  untargetable:{label:'不可选中',short:'隐',color:'#8ee3ee'},undying:{label:'免死',short:'免',color:'#ffad55'},ad_down:{label:'攻击降低',short:'弱',color:'#c1a7f5'},exhaust:{label:'虚弱',short:'虚',color:'#b4a5ff'},
};
function glyph(ctx:CanvasRenderingContext2D,kind:CombatStatusKind,x:number,y:number,time:number){
  const color=themes[kind].color;
  if(kind==='stun'){drawStunIcon(ctx,x,y,time,.55);return;}
  ctx.save();ctx.translate(x,y);ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=1.6;ctx.lineCap='round';
  const line=(...coords:number[])=>{ctx.beginPath();ctx.moveTo(coords[0],coords[1]);for(let i=2;i<coords.length;i+=2)ctx.lineTo(coords[i],coords[i+1]);ctx.stroke();};
  if(kind==='silence'){
    ctx.strokeRect(-6,-5,12,8);line(-2,3,-4,6,-4,3);line(-8,7,8,-7);
  }else if(kind==='slow'||kind==='as_slow'){
    for(let i=0;i<3;i++){const a=i*Math.PI/3;line(-6*Math.cos(a),-6*Math.sin(a),6*Math.cos(a),6*Math.sin(a));}
    if(kind==='as_slow')line(4,4,7,7);
  }else if(kind==='blind'){
    ctx.beginPath();ctx.ellipse(0,0,7,4,0,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.arc(0,0,2,0,Math.PI*2);ctx.fill();line(-8,7,8,-7);
  }else if(kind==='knockup'||kind==='knockback'){
    if(kind==='knockback')ctx.rotate(-Math.PI/2);
    const dy=Math.sin(time*8)*1.5;line(-5,-1+dy,0,-6+dy,5,-1+dy);line(-5,4+dy,0,-1+dy,5,4+dy);
  }else if(kind==='haste'||kind==='unstoppable'){
    ctx.beginPath();ctx.moveTo(1,-7);ctx.lineTo(-5,1);ctx.lineTo(-1,1);ctx.lineTo(-3,7);ctx.lineTo(6,-2);ctx.lineTo(2,-2);ctx.closePath();ctx.fill();
  }else if(kind==='shield'||kind==='magicShield'||kind==='controlShield'||kind==='resistance'){
    ctx.beginPath();ctx.moveTo(-6,-5);ctx.lineTo(0,-7);ctx.lineTo(6,-5);ctx.lineTo(5,2);ctx.lineTo(0,7);ctx.lineTo(-5,2);ctx.closePath();ctx.stroke();
    if(kind==='resistance'){line(-3,0,0,-3,3,0);line(0,-3,0,4);}
    if(kind==='magicShield'||kind==='controlShield'){ctx.beginPath();ctx.moveTo(0,-4);ctx.lineTo(3,0);ctx.lineTo(0,4);ctx.lineTo(-3,0);ctx.closePath();ctx.fill();}
  }else if(kind==='root'){
    ctx.strokeRect(-6,-2,6,5);ctx.strokeRect(0,-2,6,5);line(-2,-6,2,-6,2,-2);
  }else if(kind==='untargetable'){ctx.setLineDash([3,2]);ctx.beginPath();ctx.arc(0,0,6,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);line(-7,6,7,-6);
  }else if(kind==='undying'){line(-6,1,-3,-4,0,-1,3,-4,6,1,0,7,-6,1);line(-4,0,4,0);
  }else if(kind==='exhaust'){line(-5,-5,0,-1,5,-5);line(-5,1,0,5,5,1);line(0,-7,0,7);
  }else if(kind==='ad_down'){line(-6,5,4,-5);line(0,-5,4,-5,4,-1);line(-5,-1,-1,4,3,-1);
  }else if(kind==='charm'){
    ctx.beginPath();ctx.arc(-3,-2,3.5,0,Math.PI*2);ctx.arc(3,-2,3.5,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(-6,-1);ctx.lineTo(6,-1);ctx.lineTo(0,6);ctx.closePath();ctx.fill();
  }
  ctx.restore();
}
/** Visible to all viewers who can see the unit. Each active state has its own
 * item and independent remaining time; no priority hides simultaneous states. */
export function drawCombatStatuses(ctx:CanvasRenderingContext2D,statuses:SnapshotStatus[]|undefined,x:number,y:number,time:number,small=false){
  if(!statuses?.length)return;
  ctx.save();
  const w=small?24:35,h=small?22:27,perRow=small?4:5;
  for(let i=0;i<statuses.length;i++){
    const s=statuses[i],meta=themes[s.kind];if(!meta)continue;
    const row=Math.floor(i/perRow),count=Math.min(perRow,statuses.length-row*perRow);
    const bx=x-count*w/2+(i%perRow)*w,by=y-row*(h+2);
    ctx.fillStyle='rgba(8,14,27,.88)';ctx.fillRect(bx+1,by-h/2,w-2,h);
    ctx.strokeStyle=meta.color;ctx.lineWidth=1;ctx.strokeRect(bx+1,by-h/2,w-2,h);
    glyph(ctx,s.kind,bx+w/2,by-3,time);
    ctx.fillStyle=meta.color;ctx.font=(small?'8':'9')+'px Microsoft YaHei,sans-serif';ctx.textBaseline='middle';ctx.textAlign='center';
    const suffix=s.amount!==undefined?String(s.amount):s.remaining!==undefined?s.remaining.toFixed(1):'';
    ctx.fillText(meta.short+(small?'':suffix),bx+w/2,by+h/2-5);
  }
  ctx.restore();
}
export function statusChips(statuses:SnapshotStatus[]|undefined):string{
  if(!statuses?.length)return '';
  return '<div class="combat-status-strip" aria-label="当前战斗状态">'+statuses.map(s=>{
    const theme=themes[s.kind];if(!theme)return '';
    const detail=(s.amount!==undefined?' '+s.amount:'')+(s.remaining!==undefined?' '+s.remaining.toFixed(1)+'s':'');
    return '<span class="combat-status-chip" style="--status:'+theme.color+'" data-status="'+s.kind+'">'+theme.label+detail+'</span>';
  }).join('')+'</div>';
}
