import {drawEzrealMark} from './ezrealEffects';
import {talonComboPose} from './talonCastEffects';
import {championNameplateHeight} from './actorNameplates';
import {drawYiMeditationShell,yiMeditationLift} from './yiMeditationArt';
import {yiUltimatePose} from './yiUltimateForm';
import {drawYiBladeGlow} from './yiBladeGlow';
import {swainUltimatePose} from './swainUltimateForm';
import {paintBattleSprite} from './battleSprite';
import {drawAnnieReadyAura,drawTibbersAura} from './annieV2Effects';
import {drawAsheV2Aura} from './asheV2Art';
import {drawBlitzV2Aura} from './blitzV2Effects';
import {drawBraumV2Resistance} from './braumV2Effects';
import {drawLeonaPMark} from './leonaV2Effects';
import {drawLucianV2Aura} from './lucianV2Art';
import {drawLuxMark} from './luxV2Effects';
import {drawMalphiteV2Aura} from './malphiteV2Effects';
import {drawMaokaiV2Aura} from './maokaiV2Effects';
import {drawMissFortuneV2Aura} from './missFortuneV2Art';
import {drawPantheonChargeAura} from './pantheonV2Effects';
import {vayneUltimatePose} from './vayneUltimateForm';
import {drawVayneV2Aura,drawVayneSilverStacks} from './vayneV2Art';
import {drawXinV2Aura} from './xinV2Effects';
import {directionOf} from './heroArtFrames';
import {drawViV2Aura,drawViV2StackBadge} from './viV2Effects';
import {drawBraumStackBadge} from './braumEffects';
import {dashPose,drawDashTrail,drawDashSprite} from './dashMotionArt';
import {swordSpin,drawSwordSpinTrail} from './swordSpinArt';
import {drawLeeMarkBadge,drawLeeTargetGlow,leeQ2State,leeQ2VisualState} from './targetMarkArt';
import {drawControlShield} from './morganaEffects';
import {healthBarLayout,HEALTH_SHIELD_COLOR,MAGIC_SHIELD_COLOR} from './healthBar';
import {drawSummonerAuras,drawSnowballMark,drawSnowballMarkBadge} from './summonerArt';
import {drawSyndraCarry} from './syndraCarryArt';
import {getTrainingDummySprite} from './trainingDummyArt';
import {drawAnnieCharge,drawCombatStatuses} from './statusIndicators';
import type { HeroPose } from './heroArt';
import type {
  SnapshotMinion,
  SnapshotPlayer
} from './protocol';
import {
  getBattleChampionSprite,
  getTibbersSprite,
  getMinionSprite
} from './sprites';

import type { GameRenderer,InterpPos } from './renderer';

export function drawMinion(owner: GameRenderer, ctx: CanvasRenderingContext2D, m: SnapshotMinion, ip: InterpPos): void {
    const flipX = Math.cos(m.facing) < 0;
    const strike=Math.max(0,1-(m.attackProgress??1));
    const pose:HeroPose=strike>.25?'attack':(['walk1','walk2','walk3','walk4'] as const)[Math.floor(owner.animClock*8)%4];

    const size=m.radius*(m.summon?3.05:2.25);
    const reach=(m.kind==='melee'||m.kind==='super')?Math.sin(strike*Math.PI*.75)*m.radius*.52:0;
    const dx=Math.cos(m.facing)*reach,dy=Math.sin(m.facing)*reach;

    ctx.save();
    drawTibbersAura(ctx,m,ip,owner.animClock);
    ctx.fillStyle='rgba(0,0,0,0.28)';ctx.beginPath();ctx.ellipse(ip.x,ip.y+8,m.radius*.78,m.radius*.30,0,0,Math.PI*2);ctx.fill();

    ctx.imageSmoothingEnabled = true;ctx.imageSmoothingQuality='high';
    const x=Math.round(ip.x-size/2+dx),y=Math.round(ip.y-size/2-ip.z-4+dy),drawSize=Math.round(size);
    const minionImage=m.summon?undefined:getMinionSprite(m.team,m.kind,flipX,2);
    const sprite=m.summon?getTibbersSprite(m.team,pose,flipX,directionOf(m.facing),Math.max(1,owner.rasterDensity)):{image:minionImage!,width:minionImage!.width,height:minionImage!.height};
    const isEnemy=m.team!==owner.localTeam,lastHit=!m.summon&&isEnemy&&!!m.lastHit;
    const barColor=lastHit?'#ffe08a':isEnemy?'#f87171':'#60a5fa';
    paintBattleSprite(ctx,sprite,x,y,drawSize,drawSize);
    if((m.kind==='melee'||m.kind==='super')&&strike>.25){
      ctx.save();ctx.translate(ip.x,ip.y-5-ip.z);ctx.rotate(m.facing);
      ctx.strokeStyle='#fff0bf';ctx.globalAlpha=strike;ctx.lineWidth=3;
      ctx.beginPath();ctx.arc(0,0,m.radius*1.4,-.6,.6);ctx.stroke();ctx.restore();
    }

    const marks=unitMarks(owner,m);
    drawUnitMarkGround(owner,ctx,m,ip,marks);
    // W stacks on minion from local player
    if (owner.localPlayerId) {
      const vw = m.vayneWStacksBy[owner.localPlayerId] ?? 0;
      const viw = m.viWStacksBy[owner.localPlayerId] ?? 0;
      if (vw > 0) drawVayneSilverStacks(ctx,ip.x,ip.y,vw,m.radius);
      if (viw > 0) drawViV2StackBadge(ctx,ip.x,ip.y,viw,m.radius+3);
    }

    owner.drawUnitBar(ctx,ip.x,ip.y-size/2-9-ip.z,m.hp,m.maxHp,0,size,barColor);
    drawCombatStatuses(ctx,m.statuses,ip.x,ip.y-size/2-28-ip.z,owner.animClock,true);
    if(m.summon){ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.fillStyle='#ffc18a';ctx.fillText('提伯斯 '+Math.ceil(m.summonRemaining??0)+'s',ip.x,ip.y-size/2-15-ip.z);}
    if(lastHit){ctx.fillStyle='#ffe08a';ctx.fillRect(ip.x-2,ip.y-size/2-18-ip.z,4,4);}
    drawUnitMarkBadges(owner,ctx,m,ip,marks,size/2+12,size/2+15);
    if(isEnemy&&owner.hoveredEnemyId===m.id){
      ctx.strokeStyle='#ffcc91';ctx.lineWidth=2;ctx.strokeRect(ip.x-size/2-2+dx,ip.y-size/2-ip.z-6+dy,size+4,size+4);
    }
    ctx.restore();
  }

export function drawChampion(owner: GameRenderer, ctx: CanvasRenderingContext2D, p: SnapshotPlayer, ip: InterpPos): void {
    const isMe = p.id === owner.localPlayerId;
    const density=p.trainingDummy?1:Math.max(1,owner.rasterDensity);
    if(!p.alive){ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';const fallen=getBattleChampionSprite(p.championId,p.themeColor,'death',Math.cos(p.facing)<0,2.55*density,false,0,directionOf(p.facing));const w=fallen.width/density,h=fallen.height/density;paintBattleSprite(ctx,fallen,ip.x-w/2,ip.y-h*.65,w,h);return;}
    const pantheonCharging=p.championId==='pantheon'&&!!p.skills.Q.active;
    const facing=pantheonCharging?p.skills.Q.aimAngle??p.facing:(p.championId==='lucian'||p.championId==='missfortune')&&p.skills.R.active?p.skills.R.aimAngle??p.facing:p.championId==='pantheon'&&p.skills.E.active?p.skills.E.aimAngle??p.facing:p.facing;
    const guardFacing=p.championId==='braum'&&p.skills.E.active?p.skills.E.aimAngle??facing:facing;
    const syndraCast=p.championId==='syndra'&&p.ccType!=='stun'?p.syndraArtCast:undefined;
    const lucianQFacing=p.championId==='lucian'&&!p.dashKind&&!p.skills.R.active&&!p.ccType&&(p.anim!=='cast'||p.castSkill==='Q')?p.lucianQArtFacing:undefined;
    const jinxWArtFacing=p.championId==='jinx'&&!p.dashKind&&!p.ccType&&(p.anim==='idle'||p.anim==='cast'&&p.castSkill==='W')?p.skills.W.aimAngle:undefined;
    const luxRFacing=p.championId==='lux'&&!p.dashKind&&!p.ccType&&(p.anim==='idle'||p.anim==='cast'&&p.castSkill==='R')?p.luxRArtFacing:undefined;
    const talonInstantWindup=p.championId==='talon'&&p.anim==='attack'&&(p.instantArtCast?.skill==='E'&&p.animTimer>.18||p.instantArtCast?.skill==='W'&&p.attackPhase==='windup');
    const instantCast=!p.dashKind&&!p.ccType&&(p.anim==='idle'||p.anim==='walk'||talonInstantWindup)?p.instantArtCast:undefined;
    const veigarCast=p.championId==='veigar'&&p.ccType!=='stun'?p.veigarArtCast:undefined;
    const viFacing=p.viQCharge?.active?Math.atan2(p.viQCharge.aimY-p.y,p.viQCharge.aimX-p.x):p.dashAngle??guardFacing;
    const flipX = Math.cos(guardFacing) < 0;

    const phase = Math.floor(owner.animClock * 8 + (Number(p.id.split('_')[1]) || 0)) % 4;
    let frame: HeroPose = Math.floor(owner.animClock * 2) % 2 ? 'breathe' : 'idle';
    if (p.viQCharge?.active||pantheonCharging&&p.anim!=='walk') frame = 'charge';
    else if (p.dashKind) frame=dashPose(p);
    else if (p.anim === 'cast' && p.championId==='xinzhao' && p.castSkill==='W') frame=p.skills.W.active?'castW':'castWThrust';
    else if (p.anim === 'cast') frame = p.castSkill ? `cast${p.castSkill}` as HeroPose : 'castQ';
    else if (p.anim === 'attack') frame = p.attackPhase ?? (p.animTimer > .13 ? 'windup' : p.animTimer > .04 ? 'attack' : 'recover');
    else if (p.anim === 'walk') frame = (['walk1','walk2','walk3','walk4'] as const)[phase];
    else if(p.ccType==='stun'||p.ccType==='root') frame='stagger';

    if(p.championId==='ahri'&&p.dashKind==='hero_dash')frame='dashR';
    if(p.championId==='blitzcrank'&&p.blitzEAttack&&p.anim==='attack'&&frame==='attack')frame='castE';
    if(p.championId==='leesin'&&p.leeArtAction)frame=p.leeArtAction;
    if(p.championId==='malphite'&&p.anim==='cast'&&p.castSkill==='R'&&!p.dashKind)frame='castE';
    if(p.championId==='malphite'&&p.malphiteWActive&&p.anim==='attack'&&frame==='attack')frame='castW';
    if(syndraCast)frame=(`cast${syndraCast.skill}`) as HeroPose;
    if(lucianQFacing!==undefined)frame='castQ';
    if(luxRFacing!==undefined)frame='castR';
    if(jinxWArtFacing!==undefined)frame='castW';
    if(instantCast)frame=('cast'+instantCast.skill) as HeroPose;
    if(veigarCast)frame=('cast'+veigarCast.skill) as HeroPose;
    if(p.championId==='vi'&&p.viEAttack&&p.anim==='attack'&&frame==='attack')frame='castE';
    const rapidFire=(p.championId==='lucian'||p.championId==='missfortune')&&p.skills.R.active;
    if(rapidFire)frame='castR';
    if(!p.dashKind&&p.championId==='pantheon'&&p.skills.E.active)frame='castE';
    const meditationLift=yiMeditationLift(p,owner.animClock);
    if(meditationLift)frame='castW';
    if(p.championId==='masteryi')frame=yiUltimatePose(frame,!!p.skills.R.active);
    const spin=swordSpin(p,owner.animClock);if(spin)frame=spin.pose;
    if(p.championId==='swain')frame=swainUltimatePose(frame,!!p.skills.R.active,Math.floor(owner.animClock*4));

    if(p.championId==='talon'&&p.anim==='attack'){
      if(p.attackEmpowered&&frame==='attack')frame='castQ';
      frame=talonComboPose(p.talonAttackArt,!!p.skills.Q.active,owner.positionInterpolator.playbackTick,p.attackPhase)??frame;
    }
    if(p.championId==='vayne')frame=vayneUltimatePose(frame,!!p.skills.R.active);

    const scale = p.championId === 'malphite' ? 2.8 : 2.55;
    const bladeGlow=p.championId==='masteryi'&&p.skills.E.active?1+Math.floor(owner.animClock*8)%2:0;
    const empowered=(p.championId==='lucian'&&p.skills.passiveActive)||(p.championId==='jinx'&&!!p.skills.Q.active)||(p.championId==='tryndamere'&&!!p.skills.R.active)||(p.championId==='pantheon'&&!!(p.skills.passiveActive||p.skills.W.active||p.skills.E.active))||(p.championId==='masteryi'&&!!p.skills.E.active)||(p.championId==='leona'&&!!p.skills.Q.active)||(p.championId==='akali'&&p.skills.passiveActive)||(p.championId==='maokai'&&p.skills.passiveActive)||(p.championId==='syndra'&&p.skills.passiveActive)||(p.championId==='veigar'&&p.skills.passiveActive)||(p.championId==='braum'&&!!p.skills.E.active)||(p.championId==='vi'&&!!(p.viEEmpowered||p.viEAttack))||(p.championId==='garen'&&!!p.skills.Q.active)||(p.championId==='morgana'&&!!p.skills.R.active)||(p.championId==='vayne'&&(p.anim==='attack'?!!p.attackEmpowered:!!p.vayneQEmpowered))||(p.championId==='xinzhao'&&!!p.skills.Q.active)||(p.championId==='talon'&&!!p.skills.Q.active);
    const spriteDirection=spin?.direction??directionOf(rapidFire?guardFacing:p.championId==='vi'?viFacing:p.championId==='lucian'||p.championId==='vayne'?p.dashAngle??lucianQFacing??guardFacing:jinxWArtFacing??luxRFacing??syndraCast?.facing??veigarCast?.facing??instantCast?.facing??guardFacing);
    const dummy=p.trainingDummy?getTrainingDummySprite():null;
    const sprite=dummy?{image:dummy,width:dummy.width,height:dummy.height}:getBattleChampionSprite(p.championId,p.themeColor,frame,flipX,scale*density,empowered,bladeGlow,spriteDirection);

    ctx.save();

    drawAnnieReadyAura(ctx,p,ip,owner.animClock);
    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(ip.x, ip.y + 3, p.championId === 'malphite' ? 28 : 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fixed faction ground ring; sprites retain their authored colors.
    ctx.strokeStyle = p.themeColor.hex;
    ctx.lineWidth = isMe ? 4 : 3;
    ctx.beginPath();
    ctx.ellipse(ip.x, ip.y + 2, p.championId === 'malphite' ? 32 : 25, 13, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle team accent outer dashed arc
    ctx.strokeStyle = p.team === 'blue' ? 'rgba(96,165,250,0.65)' : 'rgba(248,113,113,0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(ip.x, ip.y + 2, p.championId === 'malphite' ? 36 : 29, 16, 0, 0, Math.PI * 2);
    ctx.stroke();

    const marks=unitMarks(owner,p);
    drawUnitMarkGround(owner,ctx,p,ip,marks);
    drawVayneV2Aura(ctx,p,ip,owner.animClock);

    if(spin)drawSwordSpinTrail(ctx,spin,ip.x,ip.y,ip.z);
    else drawDashTrail(ctx,p,ip,owner.animClock);
    // Invisibility shimmer (only visible to self/allies)
    if (p.invisible||p.untargetable) {
      ctx.globalAlpha = 0.42;
    }

    ctx.imageSmoothingEnabled = !p.trainingDummy;ctx.imageSmoothingQuality='high';
    const rolling=p.dashKind==='vayne_q';
    const meleeAttack=!(p.ranged??p.championId==='vayne')&&p.anim==='attack';
    const talonQStrike=p.championId==='talon'&&p.anim==='attack'&&frame==='castQ';
    const strikeFrame=frame==='attack'||frame==='castE'||frame==='yiRAttack'||frame==='yiRCastE'||talonQStrike;
    const windupFrame=frame==='windup'||frame==='yiRWindup';
    const lunge=meleeAttack?(strikeFrame?(talonQStrike?17:13):windupFrame?-5:0):0;
    const spriteW=sprite.width/density,spriteH=sprite.height/density;
    const spriteX=ip.x-spriteW/2+Math.cos(p.facing)*lunge,spriteY=ip.y-spriteH*(rolling?.80:.91)-ip.z+4+Math.sin(p.facing)*lunge-meditationLift;
    if(meditationLift)drawYiMeditationShell(ctx,'back',spriteX,spriteY,spriteW,spriteH,owner.animClock);
    if(p.dashKind&&!spin&&!rapidFire)drawDashSprite(ctx,p,sprite,spriteX,spriteY,spriteW,spriteH);
    else paintBattleSprite(ctx,sprite,spriteX,spriteY,spriteW,spriteH);
    if(p.championId==='masteryi'&&bladeGlow)drawYiBladeGlow(ctx,'source' in sprite?sprite.source:undefined,spriteX,spriteY,spriteW,spriteH,owner.animClock);
    if(meditationLift)drawYiMeditationShell(ctx,'front',spriteX,spriteY,spriteW,spriteH,owner.animClock);
    if(pantheonCharging)drawPantheonChargeAura(ctx,ip.x,ip.y,p.skills.Q.aimAngle??p.facing,p.skills.Q.chargeRatio??0,owner.animClock);
    drawSyndraCarry(ctx,p,ip,owner.animClock,flipX);
    // Small ground accents and weapon flashes communicate action without obscuring hitboxes.
    if(p.anim==='walk'&&!(p.championId==='swain'&&p.skills.R.active)){
      const foot=(phase%2?-1:1)*9;
      ctx.globalAlpha=.6;ctx.fillStyle='#a9baca';
      ctx.fillRect(ip.x-foot-2,ip.y+5,4,3);ctx.fillRect(ip.x-foot-8,ip.y+8,2,2);
      ctx.globalAlpha=1;
    }
    if(p.anim==='attack'&&strikeFrame&&!talonQStrike){
      ctx.save();ctx.translate(ip.x+Math.cos(p.facing)*20,ip.y-40+Math.sin(p.facing)*20-ip.z);ctx.rotate(p.facing);
      ctx.fillStyle=p.championId==='vayne'?'#fff2ba':p.themeColor.light;
      ctx.globalAlpha=.9;ctx.fillRect(4,-2,12,4);ctx.fillRect(8,-6,4,12);ctx.restore();
      if(meleeAttack){
        ctx.save();ctx.translate(ip.x,ip.y-19-ip.z);ctx.rotate(p.facing);
        ctx.strokeStyle=p.themeColor.light;ctx.globalAlpha=.92;ctx.lineWidth=5;
        ctx.beginPath();ctx.arc(0,0,p.radius+24,-.65,.65);ctx.stroke();
        ctx.strokeStyle='#fff1ce';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,p.radius+29,-.47,.47);ctx.stroke();ctx.restore();
      }
    }
    drawAsheV2Aura(ctx,p,ip,owner.animClock);
    drawLucianV2Aura(ctx,p,ip,owner.animClock);
    drawMissFortuneV2Aura(ctx,p,ip,owner.animClock);
    drawViV2Aura(ctx,p,ip,owner.animClock);
    drawBraumV2Resistance(ctx,p,ip,owner.animClock);
    drawMaokaiV2Aura(ctx,p,ip,owner.animClock);
    drawXinV2Aura(ctx,p,ip,owner.animClock);
    ctx.globalAlpha = 1;

    if(p.shield-(p.magicShield??0)>0&&!p.malphiteShieldActive&&!p.viPassiveShieldActive){
      ctx.strokeStyle='#d9ecff';ctx.fillStyle='rgba(160,214,245,.10)';ctx.lineWidth=2;
      ctx.beginPath();ctx.ellipse(ip.x,ip.y-27-ip.z,34,42,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    drawBlitzV2Aura(ctx,p,ip,owner.animClock);
    if(!drawControlShield(ctx,p,ip,owner.animClock)&&(p.magicShield??0)>0){
      ctx.save();ctx.strokeStyle='#caa0ff';ctx.fillStyle='rgba(151,108,244,.10)';ctx.lineWidth=3;
      ctx.beginPath();ctx.ellipse(ip.x,ip.y-26-ip.z,37,43,0,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.setLineDash([6,5]);ctx.strokeStyle='#ead7ff';ctx.lineWidth=1.5;ctx.beginPath();ctx.ellipse(ip.x,ip.y-26-ip.z,33,39,0,0,Math.PI*2);ctx.stroke();ctx.restore();
    }
    drawMalphiteV2Aura(ctx,p,ip,owner.animClock);


    drawSummonerAuras(ctx,p,ip,owner.animClock);
    // W passive stack rings placed on owner champion by the local player (or any viewer stacks)
    if (owner.localPlayerId) {
      const vw = p.vayneWStacksBy[owner.localPlayerId] ?? 0;
      const viw = p.viWStacksBy[owner.localPlayerId] ?? 0;
      if (vw > 0) drawVayneSilverStacks(ctx,ip.x,ip.y-6-ip.z,vw,28);
      if (viw > 0) drawViV2StackBadge(ctx,ip.x,ip.y-6-ip.z,viw);
    }

    drawUnitMarkBadges(owner,ctx,p,ip,marks,52,78);
    // Armor Shred icon indicator
    if (p.armorShredded > 0) {
      ctx.fillStyle = '#f97316';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('破甲', ip.x, ip.y + 34);
    }

    ctx.restore();
  }

export function drawWStackRings(owner: GameRenderer, ctx: CanvasRenderingContext2D, x: number, y: number, stacks: number, color: string, radius: number): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    for (let i = 0; i < Math.min(8, stacks); i++) {
      ctx.beginPath();
      ctx.arc(x, y, radius + i * 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

export function drawChampionNameplate(owner: GameRenderer, ctx: CanvasRenderingContext2D, p: SnapshotPlayer, ip: InterpPos,nativeBadge=false): void {
    const teamColor = p.team === 'blue' ? '#38bdf8' : '#ef4444';
    const isMe = p.id === owner.localPlayerId;
    const baseX = Math.round(ip.x);
    const baseY = Math.round(ip.y - championNameplateHeight(p) - ip.z);

    ctx.save();

    drawCombatStatuses(ctx,p.statuses,baseX,baseY-46,owner.animClock);

    if(!nativeBadge){
    // Static high-DPI identity badge; health and statuses remain live.
    owner.nameplates.draw(ctx,p,owner.nameplateDensity,baseX,baseY-30);

    // Level badge left of HP bar
    const barW = 86;
    const barX = baseX - barW / 2 + 8;
    const barY = baseY - 8;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(barX - 18, barY - 1, 17, 16);
    ctx.strokeStyle = teamColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(barX - 18, barY - 1, 17, 16);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 10px monospace';
    ctx.textBaseline='middle';ctx.textAlign = 'center';
    ctx.fillText(String(p.level), barX - 9.5, barY + 7);

    // HP bar (emerald = self, sky blue = ally, crimson = enemy)
    const hpColor = isMe ? '#10b981' : p.team === owner.localTeam ? '#38bdf8' : '#ef4444';
    owner.drawUnitBar(ctx, barX + barW / 2, barY, p.hp, p.maxHp, p.shield, barW, hpColor, true, p.magicShield);

    // Mana bar
    const mpRatio = p.maxMp > 0 ? Math.max(0, Math.min(1, p.mp / p.maxMp)) : 0;
    if(p.maxMp>0){
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(barX, barY + 11, barW, 4);
      ctx.fillStyle = p.resourceType==='rage'?'#eb7354':p.resourceType==='energy'?'#eac054':'#3b82f6';
      ctx.fillRect(barX, barY + 11, Math.round(barW * mpRatio), 4);
    }
    }
    if(p.championId==='annie'||p.championId==='pantheon'||p.championId==='masteryi'||p.championId==='ezreal')drawAnnieCharge(ctx,p,baseX-86/2+8,baseY+10,86,owner.animClock);

    ctx.restore();
  }

export function drawUnitBar(owner: GameRenderer, ctx: CanvasRenderingContext2D, centerX: number, y: number, hp: number, maxHp: number, shield: number, w: number, color: string, segmented = false, magicShield = 0): void {
    const x = Math.round(centerX - w / 2);
    const h = segmented ? 10 : 7;
    const layout=healthBarLayout(hp,maxHp,shield,magicShield);
    const hpEnd=Math.round(w*layout.healthEnd);
    const ordinaryEnd=Math.round(w*layout.ordinaryEnd);
    const magicEnd=Math.round(w*layout.magicEnd);

    ctx.fillStyle = '#0b1220';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = color;
    ctx.fillRect(x,y,hpEnd,h);

    if(ordinaryEnd>hpEnd){
      ctx.fillStyle=HEALTH_SHIELD_COLOR;
      ctx.fillRect(x+hpEnd,y,ordinaryEnd-hpEnd,h);
    }
    if(magicEnd>ordinaryEnd){
      ctx.fillStyle=MAGIC_SHIELD_COLOR;
      ctx.fillRect(x+ordinaryEnd,y,magicEnd-ordinaryEnd,h);
    }

    if (segmented && maxHp > 200) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      const step = 250;
      for (let v = step; v < maxHp; v += step) {
        const sx = x + Math.round((v / layout.capacity) * w);
        ctx.fillRect(sx, y, 1, h);
      }
    }
  }

function drawMark(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,kind:string):void{
  if(kind==='ezreal'){drawEzrealMark(ctx,x,y,r);return;}
  if(kind==='leona'){drawLeonaPMark(ctx,x,y,r);return;}
  if(kind==='snowball'){drawSnowballMark(ctx,x,y,r);return;}
  if(kind==='lux'){drawLuxMark(ctx,x,y,r);return;}
  const color:Record<string,string>={lux:'#ffe68a',ashe:'#91e3ff',blitzcrank:'#fff4bd',xinzhao:'#ffc68b',leesin:'#b6f5de',leesin_e:'#b6f5de',swain:'#e880a6',ahri:'#ff93c7',lucian:'#36cbd0',akali:'#83f2aa',talon:'#9fc8ee',leona:'#ffd07d',missfortune:'#fcaec3',jinx:'#7fe2ef'};
  if(!color[kind])return;ctx.save();ctx.strokeStyle=color[kind];ctx.fillStyle=color[kind];ctx.lineWidth=2;
  ctx.setLineDash([5,5]);ctx.beginPath();ctx.ellipse(x,y+3,r+9,Math.max(8,r*.45),0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  ctx.beginPath();ctx.moveTo(x,y-6);ctx.lineTo(x+5,y-1);ctx.lineTo(x,y+4);ctx.lineTo(x-5,y-1);ctx.closePath();ctx.fill();ctx.restore();
}





type MarkedUnit=SnapshotPlayer|SnapshotMinion;
function unitMarks(owner:GameRenderer,target:MarkedUnit):string[]{
  const existing=target.heroMarks??(target.heroMark?[target.heroMark]:[]);
  return leeQ2State(owner.getLocalPlayer(),target)&&!existing.includes('leesin')?[...existing,'leesin']:existing;
}
function drawUnitMarkGround(owner:GameRenderer,ctx:CanvasRenderingContext2D,target:MarkedUnit,ip:InterpPos,marks:string[]){
  const state=leeQ2VisualState(owner,owner.getLocalPlayer(),target);
  for(const mark of marks){
    if(mark==='leesin')drawLeeTargetGlow(ctx,ip,target.radius,owner.animClock,state?.castable,state?.untargetable);
    else drawMark(ctx,ip.x,ip.y,target.radius,mark);
  }
}
function drawUnitMarkBadges(owner:GameRenderer,ctx:CanvasRenderingContext2D,target:MarkedUnit,ip:InterpPos,marks:string[],xOffset:number,height:number){
  const y=ip.y-height-ip.z;
  const state=leeQ2VisualState(owner,owner.getLocalPlayer(),target);
  if(marks.includes('leesin'))drawLeeMarkBadge(ctx,ip.x-xOffset,y,owner.animClock,state?.castable,state?.untargetable);
  if(marks.includes('snowball'))drawSnowballMarkBadge(ctx,ip.x+xOffset,y);
  drawBraumStackBadge(ctx,ip.x+xOffset,y+18,target.braumStacks,target.braumMaxStacks);
}
