process.env.UV_THREADPOOL_SIZE ||= '8';
// Cross-platform production entrypoint. NODE_ENV and training cannot be
// inherited accidentally from a development shell.
import {existsSync,readFileSync} from 'node:fs';
const server=new URL('../server/dist/index.js',import.meta.url);
const frontend=new URL('../client/dist/index.html',import.meta.url);
if(!existsSync(server)||!existsSync(frontend)){
  console.error('Missing production build. Run pnpm build or pnpm prd first.');
  process.exit(1);
}
const readVersion=url=>JSON.parse(readFileSync(url,'utf8')).version;
try{
  const expected=readVersion(new URL('../package.json',import.meta.url));
  const serverVersion=readVersion(new URL('../server/dist/game-version.json',import.meta.url));
  const clientVersion=readVersion(new URL('../client/dist/game-version.json',import.meta.url));
  if(expected!==serverVersion||expected!==clientVersion)throw Error('Version mismatch');
}catch{
  console.error('Production build version is missing or outdated. Run pnpm prd to rebuild.');
  process.exit(1);
}
process.env.NODE_ENV='production';
delete process.env.LOL_WEB_TRAINING;
await import(server.href);
