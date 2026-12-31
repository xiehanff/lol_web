// Completeness and provenance gate, not a substitute for running cases or reviewing footage.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,statSync,realpathSync,mkdirSync,existsSync} from 'node:fs';
import {dirname,resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
const skills=['P','AA','Q','W','E','R'];
// Common categories are mandatory per skill; inapplicable mechanics need a reason.
const categories=['normal','negative','resource-range','timing-recovery','control-interrupt',
  'death-respawn','target-interaction','movement-orders','render-directions'];
const shared=['design-contract','atlas-continuity','browser-webgl','browser-canvas',
  'opponent-view','production-10-player','full-regression','independent-review','user-acceptance'];
const mandatory=new Set(['design-contract','atlas-continuity','browser-webgl','browser-canvas',
  'opponent-view','production-10-player','full-regression','independent-review','user-acceptance',
  ...skills.flatMap(skill=>['normal','timing-recovery','death-respawn','render-directions'].map(c=>skill+'/'+c))]);

export const requiredCases=()=>[...skills.flatMap(s=>categories.map(c=>s+'/'+c)),...shared];
export function candidateFingerprint(repo=root){
  const paths=execFileSync('git',['ls-files','-co','--exclude-standard','-z'],{cwd:repo,maxBuffer:16*1024*1024}).toString().split('\0').filter(Boolean);
  const hash=createHash('sha256');
  for(const path of [...new Set(paths)].sort()){
    if(!/^(server\/|client\/|shared\/|scripts\/|art-source\/|package\.json$|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|AGENTS\.md$|docs\/hero-acceptance\.md$)/.test(path))continue;
    hash.update(path+'\0');
    const full=resolve(repo,path);
    hash.update(existsSync(full)?createHash('sha256').update(readFileSync(full)).digest():Buffer.from('deleted'));
  }
  return hash.digest('hex');
}

export function validateReport(report,base,{fingerprint,version,final=false}={}){
  const errors=[];
  if(report?.schema!==1)errors.push('schema must be 1');
  if(typeof report?.hero!=='string'||!report.hero.trim())errors.push('missing hero');
  if(report?.fingerprint!==fingerprint)errors.push('candidate fingerprint mismatch; evidence must match current sources');
  if(report?.version!==version)errors.push('candidate version mismatch');
  const required=requiredCases(),seen=new Map();
  for(const row of report?.cases??[]){
    if(seen.has(row.id))errors.push('duplicate: '+row.id);
    seen.set(row.id,row);
    if(!required.includes(row.id))errors.push('unknown case: '+row.id);
  }
  for(const id of required){
    const row=seen.get(id);
    if(!row){errors.push('missing: '+id);continue;}
    if(!final&&['independent-review','user-acceptance'].includes(id)&&row.status==='pending')continue;
    if(row.status==='not-applicable'){
      if(mandatory.has(id)||!row.reason?.trim())errors.push('invalid N/A: '+id);
      continue;
    }
    if(row.status!=='passed'){errors.push(id+': '+row.status);continue;}
    if(!row.expected?.trim()||!row.observed?.trim())errors.push('missing expected/observed: '+id);
    if(!Array.isArray(row.evidence)||!row.evidence.length)errors.push('missing evidence: '+id);
    for(const path of row.evidence??[]){
      try{
        if(typeof path!=='string'||isAbsolute(path))throw Error();
        const absolute=realpathSync(resolve(base,path)),rel=relative(realpathSync(base),absolute),stat=statSync(absolute);
        if(rel.startsWith('..')||isAbsolute(rel)||!stat.isFile()||!stat.size)throw Error();
      }catch{errors.push('invalid evidence: '+id+' '+String(path));}
    }
  }
  return errors;
}
function main(){
  const [action,target,hero]=process.argv.slice(2);
  if(!['init','check','final'].includes(action)||!target){
    console.error('Usage: node scripts/qa/hero-acceptance-gate.mjs init <report.json> <hero> | check/final <report.json>');process.exitCode=2;return;
  }
  const path=resolve(target),fingerprint=candidateFingerprint(),version=JSON.parse(readFileSync(resolve(root,'package.json'),'utf8')).version;
  if(action==='init'){
    if(!hero)throw Error('hero required');
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,JSON.stringify({schema:1,hero,version,fingerprint,cases:requiredCases().map(id=>({id,status:'pending',expected:'',observed:'',evidence:[]}))},null,2)+'\n',{flag:'wx'});
    console.log('Created pending matrix:',path);return;
  }
  const errors=validateReport(JSON.parse(readFileSync(path,'utf8')),dirname(path),{fingerprint,version,final:action==='final'});
  if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}
  else console.log(action==='final'?'Final evidence matrix complete (not a release action).':'Self-check evidence matrix complete; independent review and user decision remain separate.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main();
