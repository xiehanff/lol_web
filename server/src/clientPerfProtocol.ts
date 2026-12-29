// Only numeric, bounded samples from the joined player's own connection.
// Never accept arbitrary log messages, URLs, input coordinates or user names.
export interface ClientPerfSample {
  type:'client_perf';windowMs:number;frames:number;frameP95Ms:number;frameMaxMs:number;frameMaxAtMs:number;
  renderP95Ms:number;renderMaxMs:number;renderP99Ms?:number;renderOverBudgetFrames?:number;longFrames:number;snapshotCount:number;
  snapshotGapMaxMs:number;snapshotWorkMaxMs:number;pingMaxMs:number;ackMaxMs:number;ackCount:number;
  backgroundResumes?:number;backgroundResumeMaxMs?:number;
  focusChanges:number;visibilityChanges:number;lastTick:number;hidden:boolean;focused:boolean;hiddenFrames:number;clientTimeMs:number;
}
type NumericKey=Exclude<keyof ClientPerfSample,'type'|'hidden'|'focused'|'backgroundResumes'|'backgroundResumeMaxMs'|'renderP99Ms'|'renderOverBudgetFrames'>;
const limits:Record<NumericKey,number>={
  windowMs:600000,frames:100000,frameP95Ms:600000,frameMaxMs:600000,frameMaxAtMs:8640000000000000,renderP95Ms:600000,renderMaxMs:600000,
  longFrames:100000,snapshotCount:100000,snapshotGapMaxMs:600000,snapshotWorkMaxMs:600000,pingMaxMs:600000,
  ackMaxMs:600000,ackCount:100000,focusChanges:100000,visibilityChanges:100000,lastTick:Number.MAX_SAFE_INTEGER,hiddenFrames:100000,clientTimeMs:8640000000000000,
};
export function parseClientPerf(data:Record<string,unknown>):ClientPerfSample|null{
  if(data.type!=='client_perf'||typeof data.hidden!=='boolean'||typeof data.focused!=='boolean')return null;
  const result={type:'client_perf',hidden:data.hidden,focused:data.focused} as ClientPerfSample;
  for(const key of Object.keys(limits) as NumericKey[]){
    const value=data[key];
    if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>limits[key])return null;
    result[key]=value;
  }
  if(data.backgroundResumes!==undefined||data.backgroundResumeMaxMs!==undefined){
    const count=data.backgroundResumes,max=data.backgroundResumeMaxMs;
    if(typeof count!=='number'||!Number.isInteger(count)||count<0||count>result.frames||
      typeof max!=='number'||!Number.isFinite(max)||max<0||max>600000)return null;
    result.backgroundResumes=count;result.backgroundResumeMaxMs=max;
  }
  if(data.renderP99Ms!==undefined||data.renderOverBudgetFrames!==undefined){
    const p99=data.renderP99Ms,count=data.renderOverBudgetFrames;
    if(typeof p99!=='number'||!Number.isFinite(p99)||p99<result.renderP95Ms||p99>result.renderMaxMs||
      typeof count!=='number'||!Number.isInteger(count)||count<0||count>result.frames-result.hiddenFrames)return null;
    result.renderP99Ms=p99;result.renderOverBudgetFrames=count;
  }
  if(result.windowMs<100||result.longFrames>result.frames||result.hiddenFrames>result.frames)return null;
  return result;
}
