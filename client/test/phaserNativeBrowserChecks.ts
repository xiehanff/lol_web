import {WebGLTerrain} from '../src/webglTerrain';
import type Phaser from 'phaser';

const require=(ok:unknown,label:string)=>{if(!ok)throw Error(label);};
/** Run in a browser with DOMMatrix, Canvas and Phaser available. */
export function runPhaserNativeBrowserChecks(){
  // Phaser object lifecycle test: a shared source survives camera motion,
  // hidden objects are re-used rather than allocated, and the pool is bounded.
  let creates=0,destroys=0,uploads=0,removals=0;
  const scene={textures:{addImage(){uploads++;return {key:'tile'+uploads,has:()=>true,add(){}};},remove(){removals++;}},add:{image(_x:number,_y:number,key:string){
    creates++;return{texture:{key},frame:{name:'__BASE'},setOrigin(){return this;},setDepth(){return this;},
      setPosition(){return this;},setDisplaySize(){return this;},setVisible(){return this;},
      setTexture(key:string){this.texture={key};return this;},destroy(){destroys++;}};
  }}} as unknown as Phaser.Scene;
  const terrain=new WebGLTerrain(scene),source=document.createElement('canvas');
  const tile=(key:string)=>({key,kind:'deck' as const,x:0,y:0,width:100,height:100,source});
  terrain.draw([tile('a')]);terrain.draw([tile('b')]);terrain.draw([tile('a')]);
  require(creates===2&&destroys===0&&uploads===1,'offscreen reentry must reuse native object and texture');
  for(let i=0;i<40;i++)terrain.draw([tile('tile'+i)]);
  require(creates-destroys<=33,'inactive map pool cap');
  terrain.clear();require(creates===destroys&&removals===1,'map disposal releases all');
  terrain.draw([{...tile('first'),sourceKey:'band:0'}]);
  terrain.draw([{...tile('second'),sourceKey:'band:0',source:document.createElement('canvas')}]);
  require(removals===2,'logical band replacement must release obsolete source');
  terrain.clear();require(creates===destroys&&removals===3,'replacement disposal releases all');
  return {passed:5,creates,destroys,uploads,removals};
}

/** Real backend rendering: world-space positioning and bounded fallback must
 * survive zoom/DPR and hide old content immediately on an empty frame. */
export async function checkNativeLayerPixels(){
  const [{default:Phaser},{PhaserBattleLayers},{cameraScroll},{FxSystem},{GameRenderer},{SoundEngine}]=await Promise.all([
    import('phaser'),import('../src/phaserBattleLayers'),import('../src/renderResolution'),import('../src/fx/fxSystem'),import('../src/renderer'),import('../src/audio'),
  ]);
  const results=[];
  for(const backend of [Phaser.WEBGL,Phaser.CANVAS]){
    const canvas=document.createElement('canvas');document.body.append(canvas);
    results.push(await new Promise<{renderer:string;uploads:number;pixels:number[][]}>((resolve,reject)=>{
      let game:Phaser.Game;
      const timeout=setTimeout(()=>{game?.destroy(true);reject(Error('layer pixel check timed out'));},10000);
      class Verify extends Phaser.Scene{
        create(){
          const renderer=new GameRenderer(this,new SoundEngine());
          renderer.setSuspended(true);
          for(let i=1;i<=500;i++)renderer.consumeEffects([{id:2*i-1,kind:'dmg',x:50,y:50,text:'1'},{id:2*i,kind:'hero_area',x:50,y:50}]);
          require(!renderer.activeVfx.length&&!renderer.floatingTexts.length,'hidden events must be consumed without queuing');
          renderer.setSuspended(false);renderer.consumeEffects([{id:1000,kind:'dmg',x:50,y:50,text:'1'}]);
          require(!renderer.floatingTexts.length,'hidden event IDs cannot replay after return');
          renderer.consumeEffects([{id:1001,kind:'dmg',x:50,y:50,text:'2'}]);
          require(renderer.floatingTexts.length===1,'fresh event after return must display');renderer.resetSession();
          const fx=new FxSystem(this);fx.setQuality('high');
          const emitter=(fx as unknown as {pool(key:string):{emitter:Phaser.GameObjects.Particles.ParticleEmitter}}).pool('frost').emitter;
          emitter.emitParticleAt(0,0,480);require(emitter.getAliveParticleCount()===480,'high quality capacity');
          emitter.killAll();emitter.emitParticleAt(0,0,20);require(emitter.getAliveParticleCount()===20,'full particle pool must be reusable');fx.destroy();
          const layers=new PhaserBattleLayers(this),zoom=2,density=1.5,x=100,y=200;
          const camera=this.cameras.main;
          camera.setZoom(zoom*density).setScroll(cameraScroll(x,200,zoom,density),cameraScroll(y,160,zoom,density));camera.preRender();
          const red={left:119,right:131,top:209,bottom:221},green={left:144,right:156,top:209,bottom:221};
          layers.begin(x,y,zoom,density,[]);
          layers.paintGround(ctx=>{ctx.fillStyle='#ff0000';ctx.globalCompositeOperation='lighter';ctx.fillRect(120,210,10,10);},[red]);
          layers.actor('fallback',220,ctx=>{ctx.fillStyle='#00ff00';ctx.globalCompositeOperation='lighter';ctx.fillRect(145,210,10,10);},green);
          layers.paintForeground(ctx=>{ctx.fillStyle='#0000ff';ctx.fillRect(170,210,10,10);},[{left:169,right:181,top:209,bottom:221}]);
          layers.paintOverlay(ctx=>{ctx.fillStyle='#ff00ff';ctx.fillRect(170,210,10,10);});
          const bush=document.createElement('canvas');bush.width=bush.height=2;bush.getContext('2d')!.fillRect(0,0,2,2);
          layers.nativeBushes([{key:'test-bush',image:bush,x:190,y:210,width:2,height:2,alpha:1}]);
          layers.finish();
          const pixel=(sx:number,sy:number):number[]=>{
            if(backend===Phaser.CANVAS)return [...canvas.getContext('2d')!.getImageData(sx,sy,1,1).data];
            const gl=(this.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).gl,d=new Uint8Array(4);
            gl.readPixels(sx,canvas.height-1-sy,1,1,gl.RGBA,gl.UNSIGNED_BYTE,d);return [...d];
          };
          const post=()=>{try{
            const pixels=[pixel(75,45),pixel(150,45),pixel(225,45)];
            for(let i=0;i<2;i++)require(pixels[i][i]>=200&&pixels[i][(i+1)%3]<100&&pixels[i][(i+2)%3]<100,'world-space pixel '+i+': '+pixels[i]);
            require(pixels[2][0]>=200&&pixels[2][2]>=200&&pixels[2][1]<100,'overlay must render above foreground');
            const profile=(window as any).__webglMetrics.at(-1);
            require(backend===Phaser.WEBGL?profile.uploads===2&&profile.bytes<=2*128*128*4:profile.uploads===0,'bounded local uploads only');
            // Clear the scene graph before the next frame.
            layers.reset();require(!this.textures.getTextureKeys().some(key=>key.startsWith('native-hero:')||key.startsWith('battle-gpu:')),'battle reset must release native texture references');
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
