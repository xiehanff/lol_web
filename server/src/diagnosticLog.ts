import {appendFile,mkdir,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {pruneGameLogs} from './logRetention.js';

export type LogLevel='info'|'warn'|'error';
export type LogFields=Record<string,unknown>;
export type DiagnosticSink=(event:string,fields?:LogFields,level?:LogLevel)=>void;
export const defaultLogDirectory=fileURLToPath(new URL('../../logs/',import.meta.url));
const MAX_PENDING=256*1024,MAX_FILE=8*1024*1024,MAX_FILES=24;

export class DiagnosticLog {
  readonly runId=randomUUID();
  private pending:string[]=[];
  private pendingBytes=0;
  private overflow=0;
  private dropped=0;
  private timer?:ReturnType<typeof setTimeout>;
  private writing?:Promise<void>;
  private ready?:Promise<void>;
  private closed=false;
  private segment=0;
  private fileBytes=0;
  private warned=false;
  private nextPruneAt=0;
  private readonly prefix=`game-${new Date().toISOString().replaceAll(':','-')}-${process.pid}-${this.runId.slice(0,8)}`;
  constructor(readonly directory=defaultLogDirectory,private readonly maxFile=MAX_FILE,private readonly maxPending=MAX_PENDING){}
  private line(event:string,fields:LogFields,level:LogLevel):string{
    return JSON.stringify({...fields,ts:new Date().toISOString(),runId:this.runId,level,event})+'\n';
  }
  readonly log:DiagnosticSink=(event,fields={},level='info')=>{
    if(this.closed)return;
    let line:string;
    try{line=this.line(event,fields,level);}catch{this.dropped++;this.schedule();return;}
    const bytes=Buffer.byteLength(line);
    if(this.pendingBytes+bytes>this.maxPending){this.overflow++;this.schedule();return;}
    this.pending.push(line);this.pendingBytes+=bytes;
    this.schedule();
  };
  private schedule():void{
    if(this.timer||this.writing||this.closed)return;
    this.timer=setTimeout(()=>{this.timer=undefined;void this.flush();},500);
    this.timer.unref();
  }
  async flush():Promise<void>{
    // A caller arriving during an append must flush anything queued meanwhile,
    // not just wait for the previous batch. Concurrent callers recheck state.
    while(this.writing)await this.writing;
    if(!this.pending.length&&!this.overflow&&!this.dropped)return;
    if(this.timer){clearTimeout(this.timer);this.timer=undefined;}
    const lines=this.pending;this.pending=[];this.pendingBytes=0;
    const overflow=this.overflow,dropped=this.dropped;
    this.overflow=this.dropped=0;
    this.writing=(async()=>{
      try{
        this.ready??=mkdir(this.directory,{recursive:true}).then(()=>{}).catch(error=>{this.ready=undefined;throw error;});
        await this.ready;
        const notice=overflow||dropped?this.line('log_dropped',{overflow,failed:dropped},'warn'):'';
        const batch=notice+lines.join(''),bytes=Buffer.byteLength(batch);
        const rotated=!!this.fileBytes&&this.fileBytes+bytes>this.maxFile;
        const segment=this.segment+(rotated?1:0);
        await appendFile(this.segmentPath(segment),batch,{encoding:'utf8',mode:0o600});
        // Commit rotation only after the new segment was actually written.
        if(rotated){
          this.segment=segment;this.fileBytes=0;this.nextPruneAt=0;
          // Retain at most 24 segments per process; don't touch unrelated files.
          if(segment>=MAX_FILES)await unlink(this.segmentPath(segment-MAX_FILES)).catch(()=>{});
        }
        this.fileBytes+=bytes;this.warned=false;
        if(Date.now()>=this.nextPruneAt){
          this.nextPruneAt=Date.now()+60_000;
          await pruneGameLogs(this.directory).catch(()=>{/* keep logging if retention fails */});
        }
      }catch{
        this.ready=undefined;this.overflow+=overflow;this.dropped+=dropped+lines.length;
        if(!this.warned){this.warned=true;console.warn('Game diagnostics: log write failed; gameplay continues.');}
      }
    })();
    try{await this.writing;}finally{
      this.writing=undefined;
      if(this.pending.length||this.overflow||this.dropped)this.schedule();
    }
  }
  private segmentPath(segment:number):string{return join(this.directory,`${this.prefix}-${String(segment).padStart(3,'0')}.ndjson`);}
  async close():Promise<void>{
    this.closed=true;if(this.timer){clearTimeout(this.timer);this.timer=undefined;}
    await this.flush();
  }
}
