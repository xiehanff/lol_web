import type {HeroPose} from '../heroArt';
import type {ChampionId} from '../protocol';
import {SPIN_FRAMES} from '../swordSpinArt';
export interface PoseClip{label:string;description:string;frames:readonly HeroPose[];fps:number}
const base:PoseClip[]=[
  {label:'待机',description:'呼吸循环',frames:['idle','breathe'],fps:2},
  {label:'移动',description:'四帧步态',frames:['walk1','walk2','walk3','walk4'],fps:8},
  {label:'普攻',description:'前摇 / 攻击 / 收招',frames:['idle','windup','attack','recover','idle'],fps:10},
  {label:'前摇',description:'定格',frames:['windup'],fps:1},
  {label:'普攻命中',description:'定格',frames:['attack'],fps:1},
  {label:'收招',description:'定格',frames:['recover'],fps:1},
  ...(['Q','W','E','R'] as const).map(key=>({label:key+' 施法',description:'姿态定格',frames:[('cast'+key) as HeroPose],fps:1})),
  {label:'蓄力',description:'姿态定格',frames:['charge'],fps:1},
  {label:'Q 位移',description:'姿态定格',frames:['dashQ'],fps:1},
  {label:'R 位移',description:'姿态定格',frames:['dashR'],fps:1},
  {label:'受控',description:'姿态定格',frames:['stagger'],fps:1},
  {label:'死亡',description:'姿态定格',frames:['death'],fps:1},
];
export function clipsFor(champion:ChampionId):PoseClip[]{
  const extra:PoseClip[]=[];
  if(champion==='vi')extra.push(
    {label:'V2 Q 蓄力冲拳',description:'下蹲 / 冲刺 / 收拳',frames:['idle','charge','charge','dashQ','attack','recover','idle'],fps:6},
    {label:'V2 E 强化冲拳',description:'准备 / 上勾拳 / 收招',frames:['idle','windup','castE','recover','idle'],fps:7},
    {label:'V2 R 突进上挑',description:'蓄势 / 上挑 / 落地',frames:['charge','dashQ','dashR','castR','recover','idle'],fps:7});

  if(champion==='leesin')extra.push(
    {label:'Q2 飞踢',description:'追击踢击',frames:['castQ','dashQ','recover'],fps:7},
    {label:'W 援护',description:'护体突进',frames:['castW','dashW','recover'],fps:7},
    {label:'E2 摧筋断骨',description:'收掌定格',frames:['castE','castE2','recover'],fps:6},
    {label:'R 猛龙摆尾',description:'发力 / 踢击 / 收腿',frames:['windup','castR','recoverR','idle'],fps:7});
  if(champion==='vayne')extra.push(
    {label:'Q 翻滚',description:'普通形态翻滚循环',frames:['roll1','dashQ','roll2'],fps:12},
    {label:'R 重弩待机',description:'微蹲低重心',frames:['vayneRIdle'],fps:1},
    {label:'R 重弩移动',description:'四帧微蹲步态',frames:['vayneRWalk1','vayneRWalk2','vayneRWalk3','vayneRWalk4'],fps:8},
    {label:'R 重弩普攻',description:'待机 / 前摇 / 发射 / 收招',frames:['vayneRIdle','vayneRWindup','vayneRAttack','vayneRRecover','vayneRIdle'],fps:10},
    {label:'R 重弩 Q 翻滚',description:'三段翻滚及强化射击',frames:['vayneRRoll1','vayneRDashQ','vayneRRoll2','vayneREmpoweredAttack'],fps:12},
    {label:'R 重弩 E',description:'重弩发射姿态',frames:['vayneRCastE'],fps:1},
    {label:'R 开启',description:'强化形态切换',frames:['idle','vayneRCastR','vayneRIdle'],fps:4});
  if(champion==='xinzhao')extra.push({label:'W 双段',description:'横扫 / 戳刺',frames:['castW','castWThrust'],fps:3});
  if(champion==='garen'||champion==='tryndamere')extra.push({label:'E 转圈',description:'八帧剑刃旋转',frames:SPIN_FRAMES,fps:24});
  if(champion==='masteryi')extra.push(
    {label:'W 悬浮冥想',description:'双手立剑 · 盘腿',frames:['castW'],fps:1},
    {label:'R 低趴待机',description:'剑后置 · 抬臂护颈',frames:['yiRIdle'],fps:1},
    {label:'R 冲刺',description:'四张独立低趴步态',frames:['yiRWalk1','yiRWalk2','yiRWalk3','yiRWalk4'],fps:8},
    {label:'R 普攻',description:'前摇 / 命中 / 收招',frames:['yiRIdle','yiRWindup','yiRAttack','yiRRecover'],fps:10},
    {label:'R Q',description:'低姿飞袭',frames:['yiRCastQ'],fps:1},
    {label:'R E',description:'低姿持剑',frames:['yiRCastE'],fps:1});
  if(champion==='swain')extra.push(
    {label:'R 恶魔悬浮待机',description:'黑红羽翼 · 慢速悬浮',frames:['demonWalk1','demonWalk2','demonWalk3','demonWalk4'],fps:4},
    {label:'R 恶魔移动',description:'四张实绘 · 展翼浮行',frames:['demonWalk1','demonWalk2','demonWalk3','demonWalk4'],fps:8},
    {label:'R 恶魔普攻',description:'起手 / 红爪 / 收招',frames:['demonIdle','demonWindup','demonAttack','demonRecover'],fps:8},
    ...(['Q','W','E','R'] as const).map(k=>({label:'R 形态 '+k+' 施法',description:'独立恶魔姿态',frames:[('demonCast'+k) as HeroPose],fps:1})),
    {label:'变身与恢复',description:'普通 / 展翼 / 恶魔 / 恢复',frames:['idle','demonCastR','demonIdle','demonWalk2','idle'],fps:3});
  const poses=base.map(clip=>champion==='vi'&&clip.label==='W 施法'?{...clip,label:'W 三环普攻',description:'被动 · 实战触发'}:clip.label==='移动'?{...clip,description:champion==='syndra'?'四张实绘 · 浮行衣摆':'四张实绘 · 迈步 / 过步'}:clip);
  return [...poses,...extra];
}
export function advanceClipFrame(frame:number,elapsedMs:number,clip:PoseClip,speed:number){
  const steps=Math.floor(Math.max(0,elapsedMs)*clip.fps*speed/1000);
  return {frame:(frame+steps)%clip.frames.length,consumed:steps*1000/(clip.fps*speed)};
}
