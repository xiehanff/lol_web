/** Static, collision-free weathering at the same half-resolution as the bridge tiles. */
interface FloorBounds {
  left:number;right:number;top:number;bottom:number;tileW:number;tileH:number;
}

type PixelRect=(x:number,y:number,w:number,h:number,color:string)=>void;

export function drawBridgeFloorDetails(rect:PixelRect,bounds:FloorBounds,variant=0):void {
  const {left,right,top,bottom,tileW,tileH}=bounds;
  let seed=13829137+variant*101;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const int=(lo:number,hi:number)=>lo+Math.floor(rand()*(hi-lo+1));
  const pick=(colors:string[])=>colors[int(0,colors.length-1)];

  // A drift is an irregular series of horizontal snow banks and wind-scoured holes,
  // not a bright solid decal. Keep the strongest snow highlights at the parapets.
  function snow(x:number,y:number,rx:number,ry:number,edge:boolean){
    for(let dy=-ry;dy<=ry;dy++){
      const width=Math.max(1,Math.round(rx*Math.sqrt(Math.max(0,1-(dy/ry)**2)))+int(-3,3));
      const offset=int(-2,2)+Math.round(dy*.35);
      rect(x+offset-width,y+dy,width*2+1,1,edge?'#718894':'#526b79');
      if(width>3&&dy<ry*.55){
        rect(x+offset-width+int(1,3),y+dy,Math.max(1,width*2-4),1,edge?'#96aeb7':'#6d8792');
        if(edge&&dy<0&&rand()<.52)rect(x+offset-width+3,y+dy,int(3,width),1,'#a9bec6');
      }
    }
    for(let i=0;i<3;i++){
      rect(x+int(-rx-4,rx+4),y+int(-ry-2,ry+2),int(1,3),1,edge?'#8ea3ad':'#5e7480');
    }
  }

  function stone(x:number,y:number,size:number){
    const base=pick(['#3e505a','#4a5c66','#475861','#55656b']);
    rect(x-1,y+size-2,size+3,2,'#334653');
    rect(x+2,y,Math.max(1,size-4),1,'#71828a');
    rect(x+1,y+1,size-2,1,'#657983');
    rect(x,y+2,size,Math.max(1,size-4),base);
    if(size>4){
      rect(x+1,y+2,size-3,1,'#657983');
      rect(x+size-2,y+2,2,size-3,'#394a58');
    }
  }

  function weeds(x:number,y:number){
    rect(x-3,y,7,1,'#334955');
    const blades=int(3,5);
    for(let i=0;i<blades;i++){
      const dx=int(-3,3),h=int(4,8),bend=int(-3,3);
      const col=pick(['#52675e','#687965','#788578','#666f62']);
      for(let j=0;j<h;j++)rect(x+dx+Math.round(bend*(j/h)**2),y-j,1,1,col);
    }
    if(rand()<.25)rect(x+int(-2,2),y-4,1,2,'#899489');
  }

  // Along the walls snow builds in intermittent drifts and a few small clusters.
  for(const side of [top,bottom]){
    const inward=side===top?1:-1;
    for(let x=left+int(8,25);x<right-5;x+=int(39,78)){
      const y=side+inward*int(6,24);
      snow(x,y,int(10,22),int(3,8),true);
      if(rand()<.55)snow(x+int(-12,12),y+inward*int(7,16),int(4,10),int(2,5),false);
    }
  }

  // Small wind-scattered frost, chipped stones and only a few crack-side tufts.
  // Darker/desaturated than actors, marks and indicators; none denotes an obstacle.
  for(let row=1,y=top+tileH;y<bottom-4;y+=tileH,row++){
    const nearEdge=Math.min(y-top,bottom-y)<tileH*3;
    const shift=row%2?tileW/2:0;
    for(let tx=left+shift;tx<right;tx+=tileW){
      const x=tx+int(4,tileW-4),roll=rand();
      if(roll<(nearEdge?.10:.045))snow(x,y+int(-8,-3),int(4,11),int(2,4),false);
      else if(roll<(nearEdge?.21:.11)){
        stone(x,y+int(-8,-3),int(5,8));
        if(rand()<.38)stone(x+int(6,9),y-2,3);
      }else if(roll<(nearEdge?.29:.145))weeds(x,y);
      else if(roll<.45)rect(x,y-4,int(1,3),1,pick(['#4b6070','#374b58','#536977']));
    }
  }
}
