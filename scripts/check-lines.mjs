import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const overflow=[];
const ignored=new Set(['.git','node_modules','dist','build','coverage','output','.playwright-cli','logs']);
const allowed=/\.(ts|tsx|js|jsx|mjs|cjs|css|html|json|py)$/i;
function walk(dir){
  for(const item of readdirSync(dir,{withFileTypes:true})){
    const full=join(dir,item.name);
    if(item.isDirectory()&&!ignored.has(item.name))walk(full);
    else if(item.isFile()&&allowed.test(item.name)&&!item.name.endsWith("-lock.json")){
      const text=readFileSync(full,'utf8').replace(/\r\n/g,'\n');
      const lines=text.length===0?0:text.split('\n').length-(text.endsWith('\n')?1:0);
      if(lines>500)overflow.push([relative(root,full),lines]);
    }
  }
}
walk(root);
for(const [file,lines] of overflow)console.error(`${file}: ${lines} lines (max 500)`);
if(overflow.length)process.exitCode=1;else console.log('All hand-written source files <= 500 lines.');
