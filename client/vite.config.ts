import { defineConfig } from 'vite';
import {readFileSync} from 'node:fs';

const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;

export default defineConfig({
  define:{'import.meta.env.VITE_GAME_VERSION':JSON.stringify(version)},
  plugins:[{name:'game-version',generateBundle(){
    this.emitFile({type:'asset',fileName:'game-version.json',source:JSON.stringify({version})+'\n'});
  }}],
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  preview: {
    proxy: {'/ws': {target:'ws://127.0.0.1:3001',ws:true}},
    host: '0.0.0.0',
    port: 5173,
  },
});
