import { defineConfig } from 'vite';
import {readFileSync} from 'node:fs';
import {brotliCompressSync,gzipSync,constants} from 'node:zlib';

const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;

export default defineConfig({
  define:{'import.meta.env.VITE_GAME_VERSION':JSON.stringify(version)},
  plugins:[{name:'game-version',generateBundle(){
    this.emitFile({type:'asset',fileName:'game-version.json',source:JSON.stringify({version})+'\n'});
  }},{name:'precompress-static',enforce:'post',generateBundle(_options,bundle){
    for(const [name,item] of Object.entries(bundle)){
      if(!/\.(js|css)$/.test(name))continue;
      const raw=Buffer.from(item.type==='chunk'?item.code:item.source);
      if(raw.length<1024)continue;
      this.emitFile({type:'asset',fileName:name+'.br',source:brotliCompressSync(raw,{params:{[constants.BROTLI_PARAM_QUALITY]:6}})});
      this.emitFile({type:'asset',fileName:name+'.gz',source:gzipSync(raw,{level:6})});
    }
  }}],
  server: {
    host: '0.0.0.0',
    port: 5173,
    ...(process.env.VITE_ART_LAB==='1'&&process.env.ART_LAB_BACKEND?{proxy:{'/art-lab-ws':{target:process.env.ART_LAB_BACKEND,ws:true}}}:{}),
  },
  preview: {
    proxy: {'/ws': {target:'ws://127.0.0.1:3001',ws:true}},
    host: '0.0.0.0',
    port: 5173,
  },
});
