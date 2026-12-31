import {usesBodyAim,PROJECTILE_HEIGHT} from '../../server/src/projectilePlane';
import {drawProjectileAim} from './projectileAimIndicator';
import {drawSwainV2Aim} from './swainV2Effects';
import {drawAhriV2LineAim,drawAhriV2RushAim} from './ahriV2Effects';
import {drawAkaliV2FanAim} from './akaliV2Effects';
import {drawAnnieConeAim,drawAnnieSummonAim} from './annieV2Indicators';
import {drawAsheVolleyAim} from './asheV2Art';
import {drawBlitzV2Aim} from './blitzV2Effects';
import {drawBraumV2LineAim} from './braumV2Effects';
import {drawGarenExecuteLock} from './garenV2Effects';
import {drawJinxLineAim,drawJinxTrapAim} from './jinxV2Effects';
import {drawLeeV2LineAim} from './leeV2Effects';
import {drawLeonaSunAim} from './leonaV2Effects';
import {drawLucianV2Aim} from './lucianV2Art';
import {drawLuxLineAim,drawLuxGroundAim} from './luxV2Indicators';
import {drawMalphiteV2Aim} from './malphiteV2Effects';
import {drawMaokaiV2Aim} from './maokaiV2Effects';
import {drawYiV2Target} from './yiV2Effects';
import {drawMissFortuneConeAim} from './missFortuneV2Art';
import {drawMorganaV2AreaAim,drawMorganaV2LineAim,drawMorganaV2ShieldAim} from './morganaV2Art';
import {drawPantheonLanding} from './pantheonV2Effects';
import {drawSyndraGroundAim,drawSyndraConeAim} from './syndraV2Indicators';
import {drawTryndDashIndicator} from './tryndV2Effects';
import {drawVayneTumbleAim,drawVayneCondemnAim} from './vayneV2Art';
import {drawVeigarLineAim,drawVeigarGroundAim} from './veigarV2Indicators';
import {drawXinWIndicator} from './xinV2Effects';
import {drawBraumShieldPlane} from './braumEffects';
import {drawVineAim} from './vineAim';
import {drawLeeQ2Range} from './targetMarkArt';
import { aerialLanding,direction,groundLanding,groundSpellPoint,lineBridgeDistance,rayCircle,terrainDistance } from './aim';
import { isSummonerSlot } from './summonerUi';
import type {ActionKey,MapConfig,SnapshotMessage,SnapshotMinion,SnapshotPlayer,SkillGeometry} from './protocol';
import type {AimPoint} from './aim';
import {drawRangeCircle} from './indicatorPrimitives';
import {drawViDashAim,drawViEmpowerAim,drawViLockRange,drawViTargetLock} from './viV2Indicators';

export interface SkillIndicatorFrame {
  map:MapConfig;
  snapshot:Pick<SnapshotMessage,'players'|'minions'|'structures'>;
  interp:ReadonlyMap<string,AimPoint>;
  cursor:AimPoint;
  target:{id:string;kind:'player'|'minion'|'structure'}|null;
  ally?:SnapshotPlayer|SnapshotMinion;
  mouseInCanvas:boolean;
  aimedSkill:ActionKey|null;
  hoveredSkill:ActionKey|null;
}

export function drawSkillIndicators(owner:SkillIndicatorFrame,ctx:CanvasRenderingContext2D,authority:SnapshotPlayer):void {
    const mp=owner.interp.get(authority.id)??authority;
    const me={...authority,x:mp.x,y:mp.y};
    const {cursor,target}=owner;
    const enemyAuthority=target && (owner.snapshot.players.find(p=>p.id===target.id)??owner.snapshot.minions.find(m=>m.id===target.id)??owner.snapshot.structures.find(s=>s.id===target.id));
    const enemy=enemyAuthority?{...enemyAuthority,...(owner.interp.get(enemyAuthority.id)??{})}:undefined;
    const pantheonQ=me.championId==='pantheon'&&me.alive&&me.skills.Q.active?me.skills.Q:undefined;
    const action=pantheonQ?'Q':owner.aimedSkill??(me.viQCharge?.active?'Q':owner.hoveredSkill);
    const summoner=isSummonerSlot(action)?me.summonerSpells?.[action]:undefined;
    const skill=action&&!isSummonerSlot(action)?action:null;
    const leeQ2=drawLeeQ2Range(owner,ctx,me);
    const g:SkillGeometry|undefined=leeQ2&&skill==='Q'?undefined:summoner?.markedCast&&summoner.id==='snowball'
      ? {kind:'target' as const,range:summoner.markedCast.range} : summoner?.geometry??(skill?me.skills[skill].geometry:undefined);
    const cyan='#93eafb',faint='rgba(79,208,232,.075)';
    ctx.save();
    if(g&&drawProjectileAim(ctx,owner,me,skill,g,summoner?.id==='snowball'&&!summoner.markedCast)){ctx.restore();return;}
    if(g&&skill&&drawBlitzV2Aim(ctx,owner,me,skill,g)){ctx.restore();return;}
    if(g&&skill&&drawBraumV2LineAim(ctx,owner,me,skill,g)){ctx.restore();return;}
    if(g&&skill&&drawMalphiteV2Aim(ctx,owner,me,skill,g,enemy)){ctx.restore();return;}
    if(g&&skill&&drawMaokaiV2Aim(ctx,owner,me,skill,g)){ctx.restore();return;}
    if (g) {
      const bodyAim=!!skill&&usesBodyAim(me.championId,skill);
      const bodyPoint={x:mp.x,y:mp.y-(bodyAim?PROJECTILE_HEIGHT:0)};
      const pointer=bodyAim?{x:cursor.x,y:cursor.y+PROJECTILE_HEIGHT}:cursor;
      const aim=owner.mouseInCanvas
        ?direction(me,pointer,pantheonQ?.aimAngle??me.facing)
        :pantheonQ&&pantheonQ.aimAngle!==undefined
          ?{dx:Math.cos(pantheonQ.aimAngle),dy:Math.sin(pantheonQ.aimAngle),distance:g.range}
          :direction(me,{x:me.x+Math.cos(me.facing)*100,y:me.y+Math.sin(me.facing)*100},me.facing);
      if(me.championId==='swain'&&skill&&drawSwainV2Aim(ctx,skill,g,bodyPoint.x,bodyPoint.y,Math.atan2(aim.dy,aim.dx),g.kind==='ground'?groundSpellPoint(owner.map,me,owner.mouseInCanvas?cursor:{x:me.x+aim.dx*g.range,y:me.y+aim.dy*g.range},g.range):undefined)){
        // Swain-specific authority geometry rendered above.
      }else if(g.kind==='dash'){
        const max=g.minRange!==undefined && me.viQCharge?.active?g.minRange+(g.range-g.minRange)*me.viQCharge.ratio:g.range;
        const requested=(summoner?.id==='flash'||me.championId==='ahri'&&skill==='R'||me.championId==='tryndamere'&&skill==='E'||me.championId==='akali'&&skill==='R'&&me.skills.R.active)&&owner.mouseInCanvas?Math.min(max,aim.distance):max;
        let len=terrainDistance(owner.map,owner.snapshot.structures,me,aim.dx,aim.dy,requested);
        if(me.championId==='vi'&&skill==='Q'&&g.corridorRadius!==undefined){
          for(const p of owner.snapshot.players){if(!p.alive||p.team===me.team)continue;const radius=me.radius+p.radius+g.corridorRadius;const pos=owner.interp.get(p.id)??p;const d=Math.hypot(pos.x-me.x,pos.y-me.y)<=radius?0:rayCircle(me.x,me.y,aim.dx,aim.dy,pos.x,pos.y,radius);if(d!==null)len=Math.min(len,d);}
        }
        if(me.championId==='ahri'&&skill==='R'&&g.radius)drawAhriV2RushAim(ctx,mp.x+aim.dx*len,mp.y+aim.dy*len,g.radius);
        const half=g.corridorRadius!==undefined?g.corridorRadius+(me.championId==='vi'&&skill==='Q'?me.radius:0):me.radius;
        if(me.championId==='tryndamere'&&skill==='E'){drawRangeCircle(ctx,mp.x,mp.y,max,'#e9ac76','rgba(213,95,64,.04)');drawTryndDashIndicator(ctx,mp.x,mp.y,Math.atan2(aim.dy,aim.dx),len,g.corridorRadius??me.radius,requested);}
        else if(me.championId==='vi'&&skill==='Q'){
          drawViDashAim(ctx,{origin:mp,angle:Math.atan2(aim.dy,aim.dx),max,requested,length:len,halfWidth:half,charge:me.viQCharge?.active?me.viQCharge.ratio:undefined});
        }else if(me.championId==='lucian'&&skill==='E'){
          drawLucianV2Aim(ctx,mp,Math.atan2(aim.dy,aim.dx),len,half,max);
        }else if(me.championId==='vayne'&&skill==='Q'){
          drawVayneTumbleAim(ctx,mp,Math.atan2(aim.dy,aim.dx),max,len);
        }else{
        if(!me.viQCharge?.active)drawRangeCircle(ctx,mp.x,mp.y,max,cyan,faint);
        ctx.save();ctx.translate(mp.x,mp.y);ctx.rotate(Math.atan2(aim.dy,aim.dx));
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
        }
      }else if(g.kind==='line'&&g.branchCount&&g.branchRadius){
        drawVineAim(ctx,owner.map,me,aim,g);
      }else if(g.kind==='line'&&me.championId==='lux'&&skill){
        drawLuxLineAim(ctx,mp.x,mp.y,Math.atan2(aim.dy,aim.dx),g.range,g.corridorRadius??8,skill);
      }else if(g.kind==='line'&&me.championId==='veigar'&&skill==='Q'){
        drawVeigarLineAim(ctx,mp.x,mp.y,Math.atan2(aim.dy,aim.dx),g.range,g.corridorRadius??8);
      }else if(g.kind==='line'){
        const len=g.wallMargin!==undefined?lineBridgeDistance(owner.map,me.x,me.y,aim.dx,aim.dy,g.range,g.wallMargin):g.range,half=g.corridorRadius??8;
        if(me.championId==='jinx'&&(skill==='W'||skill==='R'))drawJinxLineAim(ctx,mp,Math.atan2(aim.dy,aim.dx),len,half,skill==='R');
        else if(me.championId==='morgana'&&skill==='Q')drawMorganaV2LineAim(ctx,mp,Math.atan2(aim.dy,aim.dx),len,half);
        else{
        if(me.championId==='xinzhao'&&skill==='W'&&g.secondaryRange&&g.halfAngle){drawXinWIndicator(ctx,bodyPoint,Math.atan2(aim.dy,aim.dx),len,half,g.secondaryRange,g.halfAngle);ctx.restore();return;}
        if(g.closeRadius)drawRangeCircle(ctx,mp.x,mp.y,g.closeRadius,cyan,faint);
        ctx.save();ctx.translate(mp.x,mp.y);ctx.rotate(Math.atan2(aim.dy,aim.dx));
        const golden=pantheonQ||me.championId==='leona'&&skill==='E';
        ctx.fillStyle=golden?'rgba(244,187,104,.18)':'rgba(79,208,232,.14)';ctx.strokeStyle=golden?'#ffcf81':cyan;ctx.lineWidth=1.6;
        ctx.fillRect(0,-half,len,half*2);ctx.strokeRect(0,-half,len,half*2);
        if(me.championId==='ahri'&&(skill==='Q'||skill==='E'))drawAhriV2LineAim(ctx,len,half,skill==='Q');
        if(me.championId==='leesin'&&skill==='Q')drawLeeV2LineAim(ctx,len,half);
        ctx.setLineDash([9,8]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len,0);ctx.stroke();ctx.setLineDash([]);
        if(len<g.range-1){ctx.strokeStyle='#f5b478';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(len,-half-4);ctx.lineTo(len,half+4);ctx.stroke();}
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
        }
      }else if(g.kind==='cone'&&me.championId==='annie'&&skill==='W'){
        drawAnnieConeAim(ctx,bodyPoint.x,bodyPoint.y,Math.atan2(aim.dy,aim.dx),g.range,g.halfAngle??0,!!me.skills.passiveActive);
      }else if(g.kind==='cone'&&me.championId==='syndra'&&skill==='E'){
        drawSyndraConeAim(ctx,mp.x,mp.y,Math.atan2(aim.dy,aim.dx),g.range,g.halfAngle??0);
      }else if(g.kind==='cone'){
        const ang=Math.atan2(aim.dy,aim.dx),half=g.halfAngle??.4;
        if(me.championId==='ashe'&&skill==='W')drawAsheVolleyAim(ctx,mp,ang,g.range,half);
        else if(me.championId==='missfortune'&&skill==='R')drawMissFortuneConeAim(ctx,bodyPoint,ang,g.range,half);
        else{ctx.fillStyle='rgba(79,208,232,.12)';ctx.strokeStyle=cyan;ctx.beginPath();ctx.moveTo(bodyPoint.x,bodyPoint.y);ctx.arc(bodyPoint.x,bodyPoint.y,g.range,ang-half,ang+half);ctx.closePath();ctx.fill();ctx.stroke();}
        if(me.championId==='akali'&&skill==='Q')drawAkaliV2FanAim(ctx,bodyPoint.x,bodyPoint.y,ang,g.range,half);
        if(g.shieldOffset!==undefined)drawBraumShieldPlane(ctx,mp.x,mp.y,ang,g,false);
      }else if(g.kind==='ground'&&me.championId==='annie'&&skill==='R'){
        drawRangeCircle(ctx,mp.x,mp.y,g.range,'#ffae78','rgba(255,112,54,.05)');
        const landing=groundSpellPoint(owner.map,me,owner.mouseInCanvas?cursor:{x:me.x+aim.dx*g.range,y:me.y+aim.dy*g.range},g.range);
        drawAnnieSummonAim(ctx,landing.x,landing.y,g.radius??0,!!me.skills.passiveActive);
      }else if(g.kind==='ground'&&me.championId==='lux'&&skill==='E'){
        // Recast uses the existing zone; its authoritative position/time is rendered separately.
        if(!me.skills.E.active){
          drawRangeCircle(ctx,mp.x,mp.y,g.range,'#ffe6a1','rgba(255,221,129,.045)');
          const landing=groundSpellPoint(owner.map,me,owner.mouseInCanvas?cursor:{x:me.x+aim.dx*g.range,y:me.y+aim.dy*g.range},g.range);
          drawLuxGroundAim(ctx,landing.x,landing.y,g.radius??0);
        }
      }else if(g.kind==='ground'&&me.championId==='syndra'&&skill){
        const picking=skill==='W'&&!me.skills.W.active;
        drawRangeCircle(ctx,mp.x,mp.y,g.range,'#cbaaff','rgba(145,95,218,.045)');
        const point=owner.mouseInCanvas?cursor:{x:me.x+aim.dx*g.range,y:me.y+aim.dy*g.range};
        const landing=picking?point:groundSpellPoint(owner.map,me,point,g.range);
        drawSyndraGroundAim(ctx,landing.x,landing.y,g.radius??0,picking);
      }else if(g.kind==='ground'&&me.championId==='veigar'&&skill){
        drawRangeCircle(ctx,mp.x,mp.y,g.range,'#d7b7ff','rgba(145,95,218,.04)');
        const landing=groundSpellPoint(owner.map,me,owner.mouseInCanvas?cursor:{x:me.x+aim.dx*g.range,y:me.y+aim.dy*g.range},g.range);
        drawVeigarGroundAim(ctx,landing.x,landing.y,g.radius??0,skill==='E');
      }else if(g.kind==='ground'){
        drawRangeCircle(ctx,mp.x,mp.y,g.range,cyan,faint);
        const aimPoint=owner.mouseInCanvas?cursor:{x:me.x+aim.dx*g.range,y:me.y+aim.dy*g.range};
        const landing=me.championId==='pantheon'&&skill==='R'?aerialLanding(owner.map,owner.snapshot.structures,me,aimPoint,g):
          me.championId==='malphite'?groundLanding(owner.map,owner.snapshot.structures,me,aimPoint,g):
          groundSpellPoint(owner.map,me,aimPoint,g.range,me.championId==='ashe'?g.corridorRadius??0:0);
        if(g.trapCount&&g.trapSpacing){const d=direction(me,landing,me.facing);for(let i=0;i<g.trapCount;i++){const offset=(i-(g.trapCount-1)/2)*g.trapSpacing;const x=Math.max(owner.map.bridgeLeft,Math.min(owner.map.bridgeRight,landing.x-d.dy*offset));const y=Math.max(owner.map.bridgeTop,Math.min(owner.map.bridgeBottom,landing.y+d.dx*offset));if(me.championId==='jinx')drawJinxTrapAim(ctx,x,y,g.radius??0);else drawRangeCircle(ctx,x,y,g.radius??0,'#e1c58a','rgba(241,189,104,.10)');}}else if(me.championId==='leona'&&skill==='R')drawLeonaSunAim(ctx,landing.x,landing.y,g.radius??0,g.innerRadius);else if(me.championId==='morgana'&&skill==='W')drawMorganaV2AreaAim(ctx,landing.x,landing.y,g.radius??0);else if(me.championId==='pantheon'&&skill==='R')drawPantheonLanding(ctx,landing.x,landing.y,g.radius??0);else drawRangeCircle(ctx,landing.x,landing.y,g.radius??0,'#e1c58a','rgba(241,189,104,.10)');
        if(g.innerRadius&&!(me.championId==='leona'&&skill==='R'))drawRangeCircle(ctx,landing.x,landing.y,g.innerRadius,'#f4d291','rgba(241,189,104,.18)');
        ctx.setLineDash([8,7]);ctx.strokeStyle=cyan;ctx.beginPath();ctx.moveTo(mp.x,mp.y);ctx.lineTo(landing.x,landing.y);ctx.stroke();ctx.setLineDash([]);
      }else if(g.kind==='empower'){
        const aaRange=me.stats.range+((me.viEEmpowered||me.malphiteWActive||skill&&me.skills[skill].active)?0:g.bonusRange??0);
        const half=g.halfAngle??0;
        if(me.championId==='vi'&&skill==='E'){
          const origin=enemy??{x:me.x+aim.dx*aaRange,y:me.y+aim.dy*aaRange};
          const a=direction(me,origin,me.facing);
          drawViEmpowerAim(ctx,{caster:mp,origin,angle:Math.atan2(a.dy,a.dx),attackRange:aaRange,range:g.range,halfAngle:half});
        }else{
          if(me.championId==='leona'&&skill==='Q')drawLeonaSunAim(ctx,mp.x,mp.y,aaRange);else drawRangeCircle(ctx,mp.x,mp.y,aaRange,cyan,faint);
          const ang=Math.atan2(aim.dy,aim.dx);
          if(half>0){ctx.strokeStyle='#f2cc87';ctx.fillStyle='rgba(241,189,104,.10)';ctx.beginPath();ctx.moveTo(bodyPoint.x,bodyPoint.y);ctx.arc(bodyPoint.x,bodyPoint.y,g.range,ang-half,ang+half);ctx.closePath();ctx.fill();ctx.stroke();}
        }
      }else{
        if(me.championId==='vi'&&skill==='R')drawViLockRange(ctx,mp.x,mp.y,g.range);
        else if(me.championId==='leona'&&skill==='W')drawLeonaSunAim(ctx,mp.x,mp.y,g.range);
        else if(me.championId==='morgana'&&(skill==='R'||skill==='E'))drawMorganaV2AreaAim(ctx,mp.x,mp.y,g.range);
        else drawRangeCircle(ctx,mp.x,mp.y,g.range,cyan,faint);
        const marked=summoner?.markedCast??(skill?me.skills[skill].markedCast:undefined);
        if(marked&&(owner.snapshot.players.some(p=>p.id===marked.targetId&&p.alive)||owner.snapshot.minions.some(m=>m.id===marked.targetId))){
          ctx.save();ctx.setLineDash([7,6]);ctx.strokeStyle='#f4d38c';ctx.lineWidth=2;
          ctx.beginPath();ctx.arc(mp.x,mp.y,marked.range,0,Math.PI*2);ctx.stroke();ctx.restore();
          if(summoner?.id==='snowball'){
            const markedUnit=owner.snapshot.players.find(p=>p.id===marked.targetId)??owner.snapshot.minions.find(m=>m.id===marked.targetId);
            if(markedUnit){const pos=owner.interp.get(markedUnit.id)??markedUnit;const inRange=Math.hypot(pos.x-me.x,pos.y-me.y)<=marked.range+markedUnit.radius;drawRangeCircle(ctx,pos.x,pos.y,markedUnit.radius+8,inRange?'#def5ff':'#ff867f','rgba(150,220,255,.12)');}
          }
        }
        if(g.kind==='target'&&(((me.championId==='annie'||me.championId==='morgana'||me.championId==='janna')&&skill==='E')||((me.championId==='leesin'||me.championId==='braum')&&skill==='W'))){
          const ally=owner.ally??me;const pos=owner.interp.get(ally.id)??ally;
          const immobilized=!!me.statuses?.some(s=>s.kind==='root'||s.kind==='knockback')||me.ccType==='root'||me.ccType==='knockback';
          const canDashAlly=skill!=='W'||ally.id===me.id||!immobilized;
          const validAlly=canDashAlly&&Math.hypot(pos.x-me.x,pos.y-me.y)<=g.range+ally.radius;
          if(me.championId==='morgana'&&skill==='E')drawMorganaV2ShieldAim(ctx,pos.x,pos.y,ally.radius+6,validAlly);else drawRangeCircle(ctx,pos.x,pos.y,ally.radius+6,validAlly?'#bae6fd':'#ff867f','transparent');
        }else if(g.kind==='target'&&enemy){
          const valid=(!summoner||summoner.id!=='exhaust'||target?.kind==='player')&&(!summoner?.markedCast||enemy.id===summoner.markedCast.targetId)&&!owner.snapshot.structures.some(s=>s.id===enemy.id)&&(!(['vi','garen','leesin','akali'].includes(me.championId)&&skill==='R')||target?.kind==='player');
          const range=marked?.targetId===enemy.id?marked.range:g.range;
          const inRange=valid&&Math.hypot(enemy.x-me.x,enemy.y-me.y)<=range+enemy.radius;
          const ep=owner.interp.get(enemy.id)??enemy;
          if(me.championId==='garen'&&skill==='R')drawGarenExecuteLock(ctx,ep.x,ep.y,enemy.radius+5,inRange&&valid);
          else if(me.championId==='vi'&&skill==='R')drawViTargetLock(ctx,{caster:mp,target:ep,radius:enemy.radius+5,inRange,valid});
          else if(me.championId==='masteryi'&&skill==='Q')drawYiV2Target(ctx,ep.x,ep.y,enemy.radius+5,inRange);
          else drawRangeCircle(ctx,ep.x,ep.y,enemy.radius+5,inRange?'#c5fabc':'#ff867f','rgba(0,0,0,0)');
          if(valid&&g.secondaryRange&&g.corridorRadius){
            const a=direction(me,enemy,me.facing);
            if(me.championId==='lucian'&&skill==='Q')drawLucianV2Aim(ctx,mp,Math.atan2(a.dy,a.dx),g.secondaryRange,g.corridorRadius);
            else{ctx.save();ctx.translate(mp.x,mp.y);ctx.rotate(Math.atan2(a.dy,a.dx));
            ctx.fillStyle='rgba(79,208,232,.13)';ctx.strokeStyle=cyan;ctx.lineWidth=1.5;
            ctx.fillRect(0,-g.corridorRadius,g.secondaryRange,g.corridorRadius*2);
            ctx.strokeRect(0,-g.corridorRadius,g.secondaryRange,g.corridorRadius*2);ctx.restore();}
          }
          if(valid&&g.knockbackDistance!==undefined){
            const d=direction(me,enemy,me.facing);
            const distance=terrainDistance(owner.map,owner.snapshot.structures,enemy,d.dx,d.dy,g.knockbackDistance);
            if(me.championId==='vayne'&&skill==='E'){drawVayneCondemnAim(ctx,ep,Math.atan2(d.dy,d.dx),distance,g.knockbackDistance,enemy.radius);}else{
            ctx.strokeStyle=distance<g.knockbackDistance-.5?'#ffd088':'#93eafb';ctx.lineWidth=2;
            ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(ep.x,ep.y);ctx.lineTo(ep.x+d.dx*distance,ep.y+d.dy*distance);ctx.stroke();ctx.setLineDash([]);
            if(distance<g.knockbackDistance-.5){ctx.fillStyle='#ffd088';ctx.font='bold 12px sans-serif';ctx.fillText('撞墙',ep.x+d.dx*distance,ep.y+d.dy*distance-10);}
            }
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
