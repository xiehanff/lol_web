let cached:HTMLCanvasElement|undefined;
export function getTrainingDummySprite():HTMLCanvasElement{
  if(cached)return cached;
  const c=document.createElement('canvas');c.width=72;c.height=92;const g=c.getContext('2d')!;
  g.imageSmoothingEnabled=false;
  const px=(x:number,y:number,w:number,h:number,color:string)=>{g.fillStyle=color;g.fillRect(x*2,y*2,w*2,h*2);};
  px(16,28,4,15,'#1d2531');px(17,28,2,15,'#936a47');
  px(8,42,20,3,'#17212d');px(11,40,14,2,'#a47c51');
  px(4,13,28,5,'#1a2330');px(5,14,26,3,'#b99260');
  px(10,8,16,23,'#17212d');px(11,9,14,21,'#c9a06d');px(12,10,12,19,'#e6c18b');
  px(10,10,2,18,'#725232');px(24,10,2,18,'#725232');
  px(14,0,8,2,'#17212d');px(12,2,12,6,'#17212d');px(13,2,10,5,'#ddb782');px(15,3,6,2,'#f3d39b');
  px(14,7,8,2,'#17212d');px(13,13,10,14,'#723e30');px(14,12,8,16,'#823d30');px(14,14,8,12,'#f6d985');px(15,15,6,10,'#c14437');px(16,17,4,6,'#fff0c8');px(17,18,2,4,'#b83a34');
  cached=c;return c;
}
