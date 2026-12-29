// Cross-platform production entrypoint. NODE_ENV and training cannot be
// inherited accidentally from a development shell.
import {existsSync} from 'node:fs';
const server=new URL('../server/dist/index.js',import.meta.url);
const frontend=new URL('../client/dist/index.html',import.meta.url);
if(!existsSync(server)||!existsSync(frontend)){
  console.error('Missing production build. Run pnpm build or pnpm prd first.');
  process.exit(1);
}
process.env.NODE_ENV='production';
delete process.env.LOL_WEB_TRAINING;
await import(server.href);
