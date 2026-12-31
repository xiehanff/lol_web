// Development-only toolchain. No package install, provider call, or production dependency.
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const base=join(root,'logs/art-toolchain');
const sources=JSON.parse(readFileSync(join(root,'client/public/art/pixel-vfx/sources.json'),'utf8'));
const sheets=Object.keys(sources.sheets).flatMap(n=>['.json','.png'].map(ext=>'/docs/sheets/'+n+ext));
const specs={
  forge:{
    dir:'agent-sprite-forge',url:'https://github.com/0x0funky/agent-sprite-forge.git',
    commit:'b04eff2879d7197150dc0cc62ced638d3f0ddeb8',
    paths:['/skills/generate2dsprite/','/shared/','/LICENSE','/README.md','/requirements.txt'],
    required:['skills/generate2dsprite/scripts/master_still.py','skills/generate2dsprite/scripts/sheet_qc.py','skills/generate2dsprite/references/painted-motion.md','LICENSE']
  },
  '8way':{
    dir:'8way-pixel-effects',url:'https://github.com/zaffre001/8way-pixel-effects.git',commit:sources.commit,
    paths:['/skills/8way-pixel-effects/','/docs/effects.json','/docs/llms.txt','/docs/sheets/LICENSE','/LICENSE',...sheets],
    required:['skills/8way-pixel-effects/scripts/bake.mjs','skills/8way-pixel-effects/examples/INDEX.md','docs/effects.json','docs/sheets/LICENSE',...sheets.map(s=>s.slice(1))]
  }
};
function git(path,...args){
  const p=spawnSync('git',['-C',path,...args],{encoding:'utf8'});
  if(p.error||p.status!==0)throw Error(p.stderr||p.error?.message||'git error');
  return p.stdout.trim();
}
function status(key,s){
  const path=join(base,s.dir);
  if(!existsSync(path))return {tool:key,path,commit:s.commit,ready:false,reason:'missing'};
  try{
    const head=git(path,'rev-parse','HEAD'),remote=git(path,'remote','get-url','origin');
    const missing=s.required.filter(f=>!existsSync(join(path,f)));
    const dirty=git(path,'status','--porcelain');
    return {tool:key,path,commit:s.commit,head,ready:head===s.commit&&remote===s.url&&!missing.length&&!dirty,
      missing,dirty:!!dirty};
  }catch(e){return {tool:key,path,commit:s.commit,ready:false,reason:String(e)};}
}
function prepare(key,s){
  const current=status(key,s);
  if(current.ready)return current;
  if(existsSync(current.path))throw Error('Existing checkout is not the pinned clean tool; preserve it and inspect: '+JSON.stringify(current));
  mkdirSync(base,{recursive:true});
  const tmp=mkdtempSync(join(base,'.prepare-'+key+'-'));
  try{
    git(tmp,'init','-q');git(tmp,'remote','add','origin',s.url);
    git(tmp,'config','core.sparseCheckout','true');
    writeFileSync(join(tmp,'.git/info/sparse-checkout'),s.paths.join('\n')+'\n');
    git(tmp,'fetch','--depth=1','--filter=blob:none','origin',s.commit);
    git(tmp,'checkout','--detach','FETCH_HEAD');
    if(git(tmp,'rev-parse','HEAD')!==s.commit||s.required.some(f=>!existsSync(join(tmp,f))))throw Error('Pinned checkout incomplete');
    renameSync(tmp,current.path);
  }finally{if(existsSync(tmp))rmSync(tmp,{recursive:true,force:true});}
  return status(key,s);
}
const [cmd='status',target='all']=process.argv.slice(2);
if(!['status','prepare'].includes(cmd)||!['forge','8way','all'].includes(target))throw Error('Usage: node scripts/prepare-hero-art-tools.mjs status|prepare [forge|8way|all]');
const keys=target==='all'?Object.keys(specs):[target];
for(const key of keys)console.log(JSON.stringify(cmd==='prepare'?prepare(key,specs[key]):status(key,specs[key])));
