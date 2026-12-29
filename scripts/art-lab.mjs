// A private acceptance environment, with its own ports, logs and processes.
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
const root=fileURLToPath(new URL('../',import.meta.url));
const host='127.0.0.1',webPort=Number(process.env.ART_LAB_WEB_PORT??5180),serverPort=Number(process.env.ART_LAB_SERVER_PORT??3303);
const children=[];
let stopping=false;
function stop(code=0){
  if(stopping)return;stopping=true;
  for(const child of children)if(child.exitCode===null)child.kill('SIGTERM');
  const timeout=setTimeout(()=>{for(const child of children)if(child.exitCode===null)child.kill('SIGKILL');},2000);
  timeout.unref();process.exitCode=code;
}
async function checkPort(port){
  await new Promise((resolve,reject)=>{
    const probe=createServer();probe.once('error',reject);
    probe.listen(port,host,()=>probe.close(resolve));
  });
}
function run(dir,entry,args,env){
  const child=spawn(process.execPath,[entry,...args],{cwd:root+dir,env:{...process.env,...env},stdio:'inherit'});
  children.push(child);child.once('error',e=>{console.error(e.message);stop(1);});
  child.once('exit',code=>{if(!stopping)stop(code??1);});
}
try{await checkPort(webPort);await checkPort(serverPort);}catch{
  console.error('美术验收环境端口 '+webPort+' / '+serverPort+' 已占用；未启动或修改任何现有服务。');process.exit(1);
}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
run('server','node_modules/tsx/dist/cli.mjs',['watch','src/index.ts'],{
  HOST:host,PORT:String(serverPort),NODE_ENV:'development',LOL_WEB_TRAINING:'0',LOL_WEB_ART_LAB:'1',LOL_WEB_LOG_DIR:root+'logs/art-lab',
});
run('client','node_modules/vite/bin/vite.js',['--host',host,'--port',String(webPort),'--strictPort'],{
  VITE_ART_LAB:'1',ART_LAB_BACKEND:'http://'+host+':'+serverPort,
});
console.log('美术验收场：http://'+host+':'+webPort+'/art-lab.html （Ctrl+C 结束）');
