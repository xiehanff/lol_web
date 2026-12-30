import {WebGLTerrain} from '../src/webglTerrain';
import type Phaser from 'phaser';

const require=(ok:unknown,label:string)=>{if(!ok)throw Error(label);};
/** Run in a browser with DOMMatrix, Canvas and Phaser available. */
export function runPhaserNativeBrowserChecks(){
  // Phaser object lifecycle test: a shared source survives camera motion,
  // hidden objects are re-used rather than allocated, and the pool is bounded.
  let creates=0,destroys=0,uploads=0,removals=0;
  const texture={key:'tile',has:()=>true,add(){}};
  const scene={textures:{addImage(){uploads++;return texture;},remove(){removals++;}},add:{image(){
    creates++;return{texture,frame:{name:'__BASE'},setOrigin(){return this;},setDepth(){return this;},
      setPosition(){return this;},setDisplaySize(){return this;},setVisible(){return this;},
      setTexture(){return this;},destroy(){destroys++;}};
  }}} as unknown as Phaser.Scene;
  const terrain=new WebGLTerrain(scene),source=document.createElement('canvas');
  const tile=(key:string)=>({key,kind:'deck' as const,x:0,y:0,width:100,height:100,source});
  terrain.draw([tile('a')]);terrain.draw([tile('b')]);terrain.draw([tile('a')]);
  require(creates===2&&destroys===0&&uploads===1,'offscreen reentry must reuse native object and texture');
  for(let i=0;i<40;i++)terrain.draw([tile('tile'+i)]);
  require(creates-destroys<=33,'inactive map pool cap');
  terrain.clear();require(creates===destroys&&removals===1,'map disposal releases all');
  return {passed:3,creates,destroys,uploads,removals};
}

/** Real backend rendering: world-space positioning and bounded fallback must
 * survive zoom/DPR and hide old content immediately on an empty frame. */
export async function checkNativeLayerPixels(){
  const [{default:Phaser},{PhaserBattleLayers},{cameraScroll}]=await Promise.all([
    import('phaser'),import('../src/phaserBattleLayers'),import('../src/renderResolution'),
  ]);
  const results=[];
  for(const backend of [Phaser.WEBGL,Phaser.CANVAS]){
    const canvas=document.createElement('canvas');document.body.append(canvas);
    results.push(await new Promise<{renderer:string;uploads:number;pixels:number[][]}>((resolve,reject)=>{
      let game:Phaser.Game;
      const timeout=setTimeout(()=>{game?.destroy(true);reject(Error('layer pixel check timed out'));},10000);
      class Verify extends Phaser.Scene{
        create(){
          const layers=new PhaserBattleLayers(this),zoom=2,density=1.5,x=100,y=200;
          const camera=this.cameras.main;
          camera.setZoom(zoom*density).setScroll(cameraScroll(x,200,zoom,density),cameraScroll(y,160,zoom,density));camera.preRender();
          const red={left:119,right:131,top:209,bottom:221},green={left:144,right:156,top:209,bottom:221};
          layers.begin(x,y,zoom,density,[]);
          layers.paintGround(ctx=>{ctx.fillStyle='#ff0000';ctx.globalCompositeOperation='lighter';ctx.fillRect(120,210,10,10);},[red]);
          layers.actor('fallback',220,ctx=>{ctx.fillStyle='#00ff00';ctx.globalCompositeOperation='lighter';ctx.fillRect(145,210,10,10);},green);
          layers.paintForeground(ctx=>{ctx.fillStyle='#0000ff';ctx.fillRect(170,210,10,10);},[{left:169,right:181,top:209,bottom:221}]);
          layers.finish();
          const pixel=(sx:number,sy:number):number[]=>{
            if(backend===Phaser.CANVAS)return [...canvas.getContext('2d')!.getImageData(sx,sy,1,1).data];
            const gl=(this.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).gl,d=new Uint8Array(4);
            gl.readPixels(sx,canvas.height-1-sy,1,1,gl.RGBA,gl.UNSIGNED_BYTE,d);return [...d];
          };
          const post=()=>{try{
            const pixels=[pixel(75,45),pixel(150,45),pixel(225,45)];
            for(let i=0;i<3;i++)require(pixels[i][i]>=200&&pixels[i][(i+1)%3]<100&&pixels[i][(i+2)%3]<100,'world-space pixel '+i+': '+pixels[i]);
            const profile=(window as any).__webglMetrics.at(-1);
            require(backend===Phaser.WEBGL?profile.uploads===2&&profile.bytes<=2*128*128*4:profile.uploads===0,'bounded local uploads only');
            // Clear the scene graph before the next frame.
            layers.begin(x,y,zoom,density);layers.finish();
            this.game.events.once(Phaser.Core.Events.POST_RENDER,()=>{try{
              require(pixel(75,45)[0]<100&&pixel(150,45)[1]<100&&pixel(225,45)[2]<100,'stale painters still visible');
              clearTimeout(timeout);resolve({renderer:backend===Phaser.WEBGL?'webgl':'canvas',uploads:profile.uploads,pixels});setTimeout(()=>game.destroy(true),0);
            }catch(e){clearTimeout(timeout);game.destroy(true);reject(e);}});
          }catch(e){clearTimeout(timeout);game.destroy(true);reject(e);}};
          this.game.events.once(Phaser.Core.Events.POST_RENDER,post);
        }
      }
      game=new Phaser.Game({type:backend,canvas,width:300,height:240,backgroundColor:'#071222',clearBeforeRender:true,scene:[Verify]});
    }));
  }
  return results;
}
