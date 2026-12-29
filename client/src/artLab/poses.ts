import type {HeroPose} from '../heroArt';
import type {ChampionId} from '../protocol';
import {heroArtVersion} from '../heroArtVersion.ts';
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
  if(champion==='vayne')extra.push({label:'Q 翻滚',description:'翻滚循环',frames:['roll1','dashQ','roll2'],fps:12});
  if(champion==='xinzhao')extra.push({label:'W 双段',description:'横扫 / 戳刺',frames:['castW','castWThrust'],fps:3});
  if(champion==='garen')extra.push({label:'E 转圈',description:'四帧旋转',frames:['spin1','spin2','spin3','spin4'],fps:14});
  if(champion==='swain')extra.push({label:'R 恶魔步态',description:'四帧实绘展翼',frames:['demonWalk1','demonWalk2','demonWalk3','demonWalk4'],fps:8},{label:'R 恶魔施法',description:'待机 / Q / W / R',frames:['demonIdle','demonCastQ','demonCastW','demonCastR'],fps:4});
  const poses=heroArtVersion(champion)==='v2'?base.map(clip=>champion==='vi'&&clip.label==='W 施法'?{...clip,label:'W 三环普攻',description:'被动 · 实战触发'}:clip.label==='移动'?{...clip,description:champion==='syndra'?'四张实绘 · 浮行衣摆':'四张实绘 · 迈步 / 过步'}:clip):base;
  return [...poses,...extra];
}
export function advanceClipFrame(frame:number,elapsedMs:number,clip:PoseClip,speed:number){
  const steps=Math.floor(Math.max(0,elapsedMs)*clip.fps*speed/1000);
  return {frame:(frame+steps)%clip.frames.length,consumed:steps*1000/(clip.fps*speed)};
}
