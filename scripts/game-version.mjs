// The root package.json is the sole source of the game version.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const root=new URL('../',import.meta.url);
const format=/^(0|[1-9]\d*)\.0\.(0|[1-9]\d*)$/;
const header=/^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}$/m;
export function nextVersion(current,kind){
  if(!format.test(current))throw Error('Invalid game version: expected MAJOR.0.PATCH');
  const [major,,patch]=current.split('.').map(BigInt);
  if(kind==='major')return `${major+1n}.0.0`;
  if(kind==='patch')return `${major}.0.${patch+1n}`;
  throw Error('Choose major or patch');
}
export function validateVersion(version,changelog){
  if(!format.test(version)||header.exec(changelog)?.[1]!==version){
    throw Error('Game version and first version entry in CHANGELOG.md must match (MAJOR.0.PATCH)');
  }
}
export function addRelease(changelog,version,notes,date=new Date().toISOString().slice(0,10)){
  const first=header.exec(changelog);
  if(!first||!notes.length||notes.some(n=>!n.trim()||/[\r\n]/.test(n)))throw Error('Provide one or more non-empty, single-line change descriptions');
  return changelog.slice(0,first.index)+`## [${version}] - ${date}\n\n`+
    notes.map(n=>'- '+n.trim()).join('\n')+'\n\n'+changelog.slice(first.index);
}
function run([action,...notes]){
  const pkgUrl=new URL('package.json',root),logUrl=new URL('CHANGELOG.md',root);
  const pkg=JSON.parse(readFileSync(pkgUrl,'utf8')),log=readFileSync(logUrl,'utf8');
  validateVersion(pkg.version,log);
  if(action==='check'){console.log('Game version: v'+pkg.version);return;}
  if(action==='stamp-server'){
    writeFileSync(new URL('server/dist/game-version.json',root),JSON.stringify({version:pkg.version})+'\n');
    return;
  }
  if(notes[0]==='--')notes.shift();
  const version=nextVersion(pkg.version,action);
  const updated=addRelease(log,version,notes);
  writeFileSync(logUrl,updated);writeFileSync(pkgUrl,JSON.stringify({...pkg,version},null,2)+'\n');
  console.log('Game version: v'+pkg.version+' → v'+version);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{run(process.argv.slice(2));}catch(error){console.error(error.message);process.exitCode=1;}
}
