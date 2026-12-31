import {artUrl,loadAssetImage} from './assetLoading';
import source from './lobbyRoster.json';
import type {ChampionId} from './protocol';
let image:HTMLImageElement|undefined,pending:Promise<boolean>|undefined;
const ids=new Map(source.ids.map((id,index)=>[id,index]));
export function loadLobbyRoster():Promise<boolean>{
  if(image)return Promise.resolve(true);
  return pending??=loadAssetImage(artUrl('/art/lobby-roster.webp',source.revision),
    source.cell*source.columns,source.cell*Math.ceil(source.ids.length/source.columns)).then(value=>{
    image=value;pending=undefined;return !!value;
  });
}
export function paintLobbyPortrait(canvas:HTMLCanvasElement,id:ChampionId):boolean{
  const index=ids.get(id),ctx=canvas.getContext('2d');
  if(!image||index===undefined||!ctx)return false;
  const {cell,columns}=source;
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=true;
  ctx.drawImage(image,index%columns*cell,Math.floor(index/columns)*cell,cell,cell,0,0,canvas.width,canvas.height);
  return true;
}
