import {lstat,readdir,unlink} from 'node:fs/promises';
import {join} from 'node:path';

const SEVEN_DAYS=7*24*60*60*1000;
const GAME_LOG=/^(game-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z-(\d+)-[a-f0-9]{8})-(\d{3,})\.ndjson$/;
type Segment={name:string;run:string;pid:number;segment:number;mtime:number;size:number};
function running(pid:number):boolean{
  try{process.kill(pid,0);return true;}catch(error){return (error as NodeJS.ErrnoException).code!=='ESRCH';}
}

/** Best effort directory-wide budget: never remove the current segment of a
 * live run, nor unrelated files. Rotated segments are immutable. */
export async function pruneGameLogs(directory:string,maxBytes=256*1024*1024,maxFiles=96,now=Date.now(),isRunning=running):Promise<void>{
  const files:Segment[]=[];
  for(const name of await readdir(directory)){
    const match=GAME_LOG.exec(name);if(!match)continue;
    try{
      const info=await lstat(join(directory,name));if(!info.isFile())continue;
      files.push({name,run:match[1],pid:Number(match[2]),segment:Number(match[3]),mtime:info.mtimeMs,size:info.size});
    }catch{/* disappeared */}
  }
  const newest=new Map<string,number>(),active=new Map<number,boolean>();
  for(const f of files)newest.set(f.run,Math.max(newest.get(f.run)??-1,f.segment));
  let bytes=files.reduce((sum,f)=>sum+f.size,0),count=files.length;
  files.sort((a,b)=>a.mtime-b.mtime||a.name.localeCompare(b.name));
  for(const f of files){
    if(!active.has(f.pid))active.set(f.pid,isRunning(f.pid));
    if(active.get(f.pid)&&newest.get(f.run)===f.segment)continue;
    if(f.mtime>=now-SEVEN_DAYS&&bytes<=maxBytes&&count<=maxFiles)continue;
    try{await unlink(join(directory,f.name));bytes-=f.size;count--;}catch{/* concurrent rotation */}
  }
}
