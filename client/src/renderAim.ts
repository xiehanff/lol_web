import {drawVineAim} from './vineAim';
import {drawLeeQ2Range} from './targetMarkArt';
import { direction,groundLanding,groundSpellPoint,rayCircle,terrainDistance } from './aim';
import { isSummonerSlot } from './summonerUi';
import type {
  SnapshotPlayer,SkillGeometry
} from './protocol';

import type { GameRenderer } from './renderer';

export function drawAim(owner: GameRenderer, ctx: CanvasRenderingContext2D, authority: SnapshotPlayer): void {
    if (!owner.map || !owner.snapshot) return;
    const mp=owner.interp.get(authority.id)??authority;
    const me={...authority,x:mp.x,y:mp.y};
    const cursor=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);
    const target=owner.findEnemyAt(cursor.x,cursor.y);
    const enemyAuthority=target && (owner.snapshot.players.find(p=>p.id===target.id)??owner.snapshot.minions.find(m=>m.id===target.id)??owner.snapshot.structures.find(s=>s.id===target.id));
    const enemy=enemyAuthority?{...enemyAuthority,...(owner.interp.get(enemyAuthority.id)??{})}:undefined;
    const pantheonQ=me.championId==='pantheon'&&me.alive&&me.skills.Q.active?me.skills.Q:undefined;
    const action=pantheonQ?'Q':owner.aimedSkill??(me.viQCharge?.active?'Q':owner.hoveredSkill);
    const summoner=isSummonerSlot(action)?me.summonerSpells?.[action]:undefined;
    const skill=action&&!isSummonerSlot(action)?action:null;
    const leeQ2=drawLeeQ2Range(owner,ctx,me);
    const g:SkillGeometry|undefined=leeQ2&&skill==='Q'?undefined:summoner?.markedCast&&summoner.id==='snowball'
      ? {kind:'target' as const,range:summoner.markedCast.range} : summoner?.geometry??(skill?me.skills[skill].geometry:undefined);
    const circle=(x:number,y:number,r:number,color:string,fill:string)=>{
      if (r<=0) return;
      ctx.save();
      ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle=color;ctx.lineWidth=1.6;ctx.stroke();
      ctx.globalAlpha=.55;ctx.lineWidth=3;
      for (let i=0;i<4;i++) {const a=i*Math.PI/2;ctx.beginPath();ctx.arc(x,y,r,a-.08,a+.08);ctx.stroke();}
      ctx.restore();
    };
    const cyan='#93eafb',faint='rgba(79,208,232,.075)';
    ctx.save();
    for(const t of owner.snapshot.structures){
      if(!t.alive||t.kind!=='turret'||t.team===me.team||Math.hypot(t.x-me.x,t.y-me.y)>t.range+me.radius+260)continue;
      const inside=Math.hypot(t.x-me.x,t.y-me.y)<=t.range+me.radius;
      const gap=Math.hypot(t.x-me.x,t.y-me.y)-(t.range+me.radius);
      const locked=t.targetId===me.id;
      circle(t.x,t.y,t.range+me.radius,locked?'#ff5e58':inside?'#ff9b82':gap<120?'#f8d389':'rgba(240,140,102,.58)',inside?'rgba(230,69,43,.075)':'rgba(230,69,43,.025)');
      if(locked||gap<120){
        ctx.fillStyle=locked?'#ff8c81':'#f8d389';ctx.font='bold 14px sans-serif';ctx.textAlign='center';
        ctx.fillText(locked?'防御塔锁定！':inside?'处于塔圈内':'前方防御塔射程',mp.x,mp.y+54);
      }
    }
    if(owner.attackMoveMode){
      circle(mp.x,mp.y,me.stats.range,'#f4b06a','rgba(244,176,106,.055)');
      if(owner.mouseInCanvas){ctx.strokeStyle='#ffcc83';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cursor.x-9,cursor.y);ctx.lineTo(cursor.x+9,cursor.y);ctx.moveTo(cursor.x,cursor.y-9);ctx.lineTo(cursor.x,cursor.y+9);ctx.stroke();}
    }
    if (g) {
      const aim=pantheonQ&&pantheonQ.aimAngle!==undefined
        ?{dx:Math.cos(pantheonQ.aimAngle),dy:Math.sin(pantheonQ.aimAngle),distance:g.range}
        :direction(me,owner.mouseInCanvas?cursor:{x:me.x+Math.cos(me.facing)*100,y:me.y+Math.sin(me.facing)*100},me.facing);
      if(g.kind==='dash'){
        const max=g.minRange!==undefined && me.viQCharge?.active?g.minRange+(g.range-g.minRange)*me.viQCharge.ratio:g.range;
        const requested=(summoner?.id==='flash'||me.championId==='akali'&&skill==='R'&&me.skills.R.active)&&owner.mouseInCanvas?Math.min(max,aim.distance):max;
        let len=terrainDistance(owner.map,owner.snapshot.structures,me,aim.dx,aim.dy,requested);
        if(me.championId==='vi'&&skill==='Q'&&g.corridorRadius!==undefined){
          for(const p of owner.snapshot.players){if(!p.alive||p.team===me.team)continue;const radius=me.radius+p.radius+g.corridorRadius;const pos=owner.interp.get(p.id)??p;const d=Math.hypot(pos.x-me.x,pos.y-me.y)<=radius?0:rayCircle(me.x,me.y,aim.dx,aim.dy,pos.x,pos.y,radius);if(d!==null)len=Math.min(len,d);}
        }
        if(!me.viQCharge?.active)circle(mp.x,mp.y,max,cyan,faint);
        ctx.save();ctx.translate(mp.x,mp.y);ctx.rotate(Math.atan2(aim.dy,aim.dx));
        const half=g.corridorRadius!==undefined?g.corridorRadius+(me.championId==='vi'&&skill==='Q'?me.radius:0):me.radius;
        const head=Math.min(len/2,24), shaft=Math.max(0,len-head);
        const gradient=ctx.createLinearGradient(0,0,Math.max(1,len),0);
        gradient.addColorStop(0,'rgba(97,221,244,.04)');gradient.addColorStop(1,'rgba(97,221,244,.28)');
        ctx.fillStyle=gradient;ctx.strokeStyle=cyan;ctx.lineWidth=1.5;
        ctx.beginPath();ctx.moveTo(0,-half*.58);ctx.lineTo(shaft,-half*.58);ctx.lineTo(shaft,-half);
        ctx.lineTo(len,0);ctx.lineTo(shaft,half);ctx.lineTo(shaft,half*.58);ctx.lineTo(0,half*.58);ctx.closePath();ctx.fill();ctx.stroke();
        for(let x=28;x<shaft;x+=30){ctx.globalAlpha=.55;ctx.beginPath();ctx.moveTo(x-6,-5);ctx.lineTo(x,0);ctx.lineTo(x-6,5);ctx.stroke();}ctx.globalAlpha=1;
        ctx.fillStyle='#d6f9ff';ctx.beginPath();ctx.moveTo(len,0);ctx.lineTo(Math.max(0,len-17),-11);ctx.lineTo(Math.max(0,len-17),11);ctx.closePath();ctx.fill();
        if(len<requested-1){ctx.strokeStyle='#f5b478';ctx.setLineDash([5,7]);ctx.beginPath();ctx.moveTo(len,0);ctx.lineTo(requested,0);ctx.stroke();ctx.setLineDash([]);ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(len,-half-6);ctx.lineTo(len,half+6);ctx.stroke();}
        ctx.restore();
        if(me.viQCharge?.active){
          ctx.fillStyle='#0e1c2d';ctx.fillRect(mp.x-52,mp.y+23,104,18);ctx.fillStyle=me.viQCharge.ratio>=.99?'#f9dc88':cyan;
          ctx.fillRect(mp.x-50,mp.y+39,100*me.viQCharge.ratio,3);ctx.font='bold 12px sans-serif';ctx.textAlign='center';
          ctx.fillText(`${Math.round(me.viQCharge.ratio*100)}% · ${Math.round(len)}/${Math.round(max)}`,mp.x,mp.y+36);
        }
      }else if(g.kind==='line'&&g.branchCount&&g.branchRadius){
        drawVineAim(ctx,owner.map,me,aim,g);
      }else if(g.kind==='line'){
        const len=g.range,half=g.corridorRadius??8;
        if(g.closeRadius)circle(mp.x,mp.y,g.closeRadius,cyan,faint);
        ctx.save();ctx.translate(mp.x,mp.y);ctx.rotate(Math.atan2(aim.dy,aim.dx));
        ctx.fillStyle=pantheonQ?'rgba(244,187,104,.18)':'rgba(79,208,232,.14)';ctx.strokeStyle=pantheonQ?'#ffcf81':cyan;ctx.lineWidth=1.6;
        ctx.fillRect(0,-half,len,half*2);ctx.strokeRect(0,-half,len,half*2);
        ctx.setLineDash([9,8]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();ctx.setLineDash([]);
        if(g.secondaryRange&&g.halfAngle){ctx.fillStyle='rgba(242,204,120,.12)';ctx.strokeStyle='#f2cc87';ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,g.secondaryRange,-g.halfAngle,g.halfAngle);ctx.closePath();ctx.fill();ctx.stroke();}
        ctx.restore();
        if(pantheonQ){
          const ratio=Math.max(0,Math.min(1,pantheonQ.chargeRatio??0));
          const color=ratio>=.99?'#ffe09b':'#f0a85e';
          ctx.fillStyle='#15202e';ctx.fillRect(mp.x-52,mp.y+23,104,19);
          ctx.fillStyle=color;ctx.fillRect(mp.x-50,mp.y+39,100*ratio,3);
          ctx.font='bold 12px sans-serif';ctx.textAlign='center';
          ctx.fillText(`${Math.round(ratio*100)}% · ${Math.round(len)}`,mp.x,mp.y+36);
        }
      }else if(g.kind==='cone'){
        const ang=Math.atan2(aim.dy,aim.dx),half=g.halfAngle??.4;
        ctx.fillStyle='rgba(79,208,232,.12)';ctx.strokeStyle=cyan;ctx.beginPath();ctx.moveTo(mp.x,mp.y);ctx.arc(mp.x,mp.y,g.range,ang-half,ang+half);ctx.closePath();ctx.fill();ctx.stroke();
      }else if(g.kind==='ground'){
        circle(mp.x,mp.y,g.range,cyan,faint);
        const aimPoint=owner.mouseInCanvas?cursor:{x:me.x+aim.dx*g.range,y:me.y+aim.dy*g.range};
        const landing=(me.championId==='malphite'||me.championId==='pantheon'&&skill==='R')?groundLanding(owner.map,owner.snapshot.structures,me,aimPoint,g):
          groundSpellPoint(owner.map,me,aimPoint,g.range,me.championId==='ashe'?g.corridorRadius??0:0);
        if(g.trapCount&&g.trapSpacing){const d=direction(me,landing,me.facing);for(let i=0;i<g.trapCount;i++){const offset=(i-(g.trapCount-1)/2)*g.trapSpacing;const x=Math.max(owner.map.bridgeLeft,Math.min(owner.map.bridgeRight,landing.x-d.dy*offset));const y=Math.max(owner.map.bridgeTop,Math.min(owner.map.bridgeBottom,landing.y+d.dx*offset));circle(x,y,g.radius??0,me.championId==='jinx'?'rgba(244,207,161,.75)':'#e1c58a',me.championId==='jinx'?'rgba(241,189,104,.035)':'rgba(241,189,104,.10)');}}else circle(landing.x,landing.y,g.radius??0,'#e1c58a','rgba(241,189,104,.10)');
        if(g.innerRadius)circle(landing.x,landing.y,g.innerRadius,'#f4d291','rgba(241,189,104,.18)');
        ctx.setLineDash([8,7]);ctx.strokeStyle=cyan;ctx.beginPath();ctx.moveTo(mp.x,mp.y);ctx.lineTo(landing.x,landing.y);ctx.stroke();ctx.setLineDash([]);
      }else if(g.kind==='empower'){
        const aaRange=me.stats.range+((me.viEEmpowered||me.malphiteWActive||skill&&me.skills[skill].active)?0:g.bonusRange??0);
        circle(mp.x,mp.y,aaRange,cyan,faint);
        const origin=me.championId==='vi'?(enemy??{x:me.x+aim.dx*aaRange,y:me.y+aim.dy*aaRange}):mp;
        const ang=Math.atan2(aim.dy,aim.dx),half=g.halfAngle??0;
        if(half>0){ctx.strokeStyle='#f2cc87';ctx.fillStyle='rgba(241,189,104,.10)';ctx.beginPath();ctx.moveTo(origin.x,origin.y);ctx.arc(origin.x,origin.y,g.range,ang-half,ang+half);ctx.closePath();ctx.fill();ctx.stroke();}
      }else{
        circle(mp.x,mp.y,g.range,cyan,faint);
        const marked=summoner?.markedCast??(skill?me.skills[skill].markedCast:undefined);
        if(marked&&(owner.snapshot.players.some(p=>p.id===marked.targetId&&p.alive)||owner.snapshot.minions.some(m=>m.id===marked.targetId))){
          ctx.save();ctx.setLineDash([7,6]);ctx.strokeStyle='#f4d38c';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(mp.x,mp.y,marked.range,0,Math.PI*2);ctx.stroke();ctx.restore();
          if(summoner?.id==='snowball'){
            const markedUnit=owner.snapshot.players.find(p=>p.id===marked.targetId)??owner.snapshot.minions.find(m=>m.id===marked.targetId);
            if(markedUnit){const pos=owner.interp.get(markedUnit.id)??markedUnit;const inRange=Math.hypot(pos.x-me.x,pos.y-me.y)<=marked.range+markedUnit.radius;circle(pos.x,pos.y,markedUnit.radius+8,inRange?'#def5ff':'#ff867f','rgba(150,220,255,.12)');}
          }
        }
        if(g.kind==='target'&&(((me.championId==='annie'||me.championId==='morgana')&&skill==='E')||(me.championId==='leesin'&&skill==='W'))){
          const ally=(me.championId==='leesin'?owner.findAllyUnitAt(cursor.x,cursor.y):owner.findAllyAt(cursor.x,cursor.y))??me;const pos=owner.interp.get(ally.id)??ally;
          circle(pos.x,pos.y,ally.radius+6,Math.hypot(pos.x-me.x,pos.y-me.y)<=g.range+ally.radius?'#bae6fd':'#ff867f','transparent');
        }else if(g.kind==='target'&&enemy){
          const valid=(!summoner||summoner.id!=='exhaust'||target?.kind==='player')&&(!summoner?.markedCast||enemy.id===summoner.markedCast.targetId)&&!owner.snapshot.structures.some(s=>s.id===enemy.id)&&(!['vi','garen','leesin'].includes(me.championId)||skill!=='R'||owner.snapshot.players.some(p=>p.id===enemy.id));
          const range=marked?.targetId===enemy.id?marked.range:g.range;
          const inRange=valid&&Math.hypot(enemy.x-me.x,enemy.y-me.y)<=range+enemy.radius;
          const ep=owner.interp.get(enemy.id)??enemy;circle(ep.x,ep.y,enemy.radius+5,inRange?'#c5fabc':'#ff867f','rgba(0,0,0,0)');
          if(valid&&g.secondaryRange&&g.corridorRadius){
            const a=direction(me,enemy,me.facing);
            ctx.save();ctx.translate(mp.x,mp.y);ctx.rotate(Math.atan2(a.dy,a.dx));
            ctx.fillStyle='rgba(79,208,232,.13)';ctx.strokeStyle=cyan;ctx.lineWidth=1.5;
            ctx.fillRect(0,-g.corridorRadius,g.secondaryRange,g.corridorRadius*2);
            ctx.strokeRect(0,-g.corridorRadius,g.secondaryRange,g.corridorRadius*2);ctx.restore();
          }
          if(valid&&g.knockbackDistance!==undefined){
            const d=direction(me,enemy,me.facing);
            const distance=terrainDistance(owner.map,owner.snapshot.structures,enemy,d.dx,d.dy,g.knockbackDistance);
            ctx.strokeStyle=distance<g.knockbackDistance-.5?'#ffd088':'#93eafb';ctx.lineWidth=2;
            ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(ep.x,ep.y);ctx.lineTo(ep.x+d.dx*distance,ep.y+d.dy*distance);ctx.stroke();ctx.setLineDash([]);
            if(distance<g.knockbackDistance-.5){ctx.fillStyle='#ffd088';ctx.font='bold 12px sans-serif';ctx.fillText('撞墙',ep.x+d.dx*distance,ep.y+d.dy*distance-10);}
          }
        }
      }
    }
    if(owner.mouseInCanvas&&enemy&&g?.kind!=='target'&&!(leeQ2&&me.skills.Q.markedCast?.targetId===enemy.id)){
      const ep=owner.interp.get(enemy.id)??enemy;
      ctx.strokeStyle='#ff837b';ctx.lineWidth=2.5;ctx.beginPath();ctx.ellipse(ep.x,ep.y,enemy.radius+8,enemy.radius+8,0,0,Math.PI*2);ctx.stroke();
    }
    ctx.restore();
  }

export function updateCursor(owner: GameRenderer): void {
    if (!owner.mouseInCanvas) return;
    const w=owner.screenToWorld(owner.mouseScreenX,owner.mouseScreenY);
    const r=owner.minimapRect;
    const minimap=owner.mouseScreenX>=r.x&&owner.mouseScreenX<=r.x+r.w&&owner.mouseScreenY>=r.y&&owner.mouseScreenY<=r.y+r.h;
    const me=owner.getLocalPlayer();
    const charging=me?.viQCharge?.active||(me?.championId==='pantheon'&&me.alive&&me.skills.Q.active);
    const mode=minimap?'map':(owner.aimedSkill||charging)?'aim':owner.findEnemyAt(w.x,w.y)||owner.attackMoveMode?'attack':'move';
    if(owner.canvas.dataset.cursor!==mode)owner.canvas.dataset.cursor=mode;
  }

export function drawMinimap(owner: GameRenderer, ctx: CanvasRenderingContext2D): void {
    if (!owner.map || !owner.snapshot) return;
    const mw = Math.min(260, Math.max(180, Math.floor(owner.viewW * 0.21)));
    const mh = Math.floor(mw * (owner.map.worldH / owner.map.worldW));
    const mx = owner.viewW - mw - 14;
    const my = owner.viewH - mh - 14;
    owner.minimapRect = { x: mx, y: my, w: mw, h: mh };

    const sx = mw / owner.map.worldW;
    const sy = mh / owner.map.worldH;

    ctx.save();
    ctx.fillStyle = 'rgba(7, 18, 34, 0.92)';
    ctx.fillRect(mx - 2, my - 2, mw + 4, mh + 4);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.strokeRect(mx - 2, my - 2, mw + 4, mh + 4);

    // Bridge deck
    ctx.fillStyle = '#263f5c';
    ctx.fillRect(
      mx,
      my + owner.map.bridgeTop * sy,
      mw,
      (owner.map.bridgeBottom - owner.map.bridgeTop) * sy
    );

    // Bushes
    ctx.fillStyle = '#1d6b5c';
    for (const b of owner.map.bushes) {
      ctx.fillRect(mx + b.x * sx, my + b.y * sy, b.w * sx, b.h * sy);
    }

    // Relics
    for (const r of owner.snapshot.relics) {
      if (!r.available) continue;
      ctx.fillStyle = '#34d399';
      ctx.fillRect(mx + r.x * sx - 2, my + r.y * sy - 2, 4, 4);
    }

    // Structures
    for (const s of owner.snapshot.structures) {
      if (!s.alive) continue;
      ctx.fillStyle = s.team === 'blue' ? '#60a5fa' : '#f87171';
      const sz = s.kind === 'nexus' ? 6 : 4;
      ctx.fillRect(mx + s.x * sx - sz / 2, my + s.y * sy - sz / 2, sz, sz);
    }

    // Minions
    for (const m of owner.snapshot.minions) {
      ctx.fillStyle = m.team === 'blue' ? '#93c5fd' : '#fca5a5';
      ctx.fillRect(mx + m.x * sx - 1, my + m.y * sy - 1, 2, 2);
    }

    // Players (colored with their unique THEME COLOR!)
    for (const p of owner.snapshot.players) {
      if (!p.alive) continue;
      ctx.fillStyle = p.themeColor.hex;
      ctx.beginPath();
      ctx.arc(mx + p.x * sx, my + p.y * sy, p.id === owner.localPlayerId ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = p.team === 'blue' ? '#e0f2fe' : '#fee2e2';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Viewport box
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(mx + owner.camX * sx, my + owner.camY * sy, owner.viewW / owner.zoom * sx, owner.viewH / owner.zoom * sy);
    ctx.restore();
  }
