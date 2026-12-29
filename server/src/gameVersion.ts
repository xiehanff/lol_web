import {readFileSync} from 'node:fs';
import {basename,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

// A compiled server reports the version it was built with, never a newer
// working-tree version. tsx development reads the root source at startup.
const compiled=basename(dirname(fileURLToPath(import.meta.url)))==='dist';
const manifest=new URL(compiled?'./game-version.json':'../../package.json',import.meta.url);
export const GAME_VERSION:string=JSON.parse(readFileSync(manifest,'utf8')).version;
