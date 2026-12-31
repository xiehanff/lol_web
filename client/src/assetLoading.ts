// Network time starts when a request is actually scheduled, not while queued.
export const ASSET_TIMEOUT_MS=60000;
export function artUrl(path:string,revision:string):string{
  const version=import.meta.env?.VITE_GAME_VERSION??'dev';
  return path+'?rev='+encodeURIComponent(revision)+'&build='+encodeURIComponent(version);
}
export function loadAssetImage(url:string,width:number,height:number):Promise<HTMLImageElement|undefined>{
  return new Promise(resolve=>{
    const image=new Image();
    let settled=false;
    const finish=(ok:boolean)=>{
      if(settled)return;
      settled=true;clearTimeout(timer);image.onload=image.onerror=null;
      if(!ok)image.removeAttribute?.('src');
      resolve(ok?image:undefined);
    };
    const timer=setTimeout(()=>finish(false),ASSET_TIMEOUT_MS);
    image.onload=()=>{
      if(image.naturalWidth!==width||image.naturalHeight!==height){finish(false);return;}
      void (typeof image.decode==='function'?image.decode():Promise.resolve()).then(()=>finish(true),()=>finish(false));
    };
    image.onerror=()=>finish(false);
    image.src=url;
  });
}
export type AssetJob={label:string;load:()=>Promise<boolean>};
export type AssetProgress={done:number;total:number;failed:string[];label:string};
export async function loadAssetJobs(jobs:readonly AssetJob[],progress:(p:AssetProgress)=>void=()=>{},concurrency=4):Promise<AssetProgress>{
  let next=0,done=0;const failed:string[]=[];
  const report=(label:string)=>({done,total:jobs.length,failed:[...failed],label});
  progress(report('准备资源'));
  const worker=async()=>{
    while(next<jobs.length){
      const job=jobs[next++];
      let ok=false;try{ok=await job.load();}catch{/* failed asset remains retryable */}
      if(!ok)failed.push(job.label);
      done++;progress(report(job.label));
    }
  };
  await Promise.all(Array.from({length:Math.min(jobs.length,Math.max(1,concurrency))},worker));
  return report('资源加载完毕');
}
