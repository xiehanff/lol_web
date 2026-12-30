import type Phaser from 'phaser';
import type {GameRenderer} from './renderer';
import type {MapConfig,SnapshotMessage} from './protocol';
import {minimapLayout,minimapViewport} from './minimapLayout';

type Layout=ReturnType<typeof minimapLayout>;
const rgb=(hex:string)=>Number.parseInt(hex.slice(1),16);

/** Persistent Phaser graphics: terrain changes on layout/map changes, entity
 * markers on authoritative snapshots, and the viewport only on camera changes.
 * Local coordinates keep the HUD anchored without a second world camera. */
export class PhaserMinimap{
  private readonly container:Phaser.GameObjects.Container;
  private readonly background:Phaser.GameObjects.Graphics;
  private readonly markers:Phaser.GameObjects.Graphics;
  private readonly viewport:Phaser.GameObjects.Graphics;
  private map?:MapConfig;
  private snapshot?:SnapshotMessage;
  private localId:string|null=null;
  private layoutKey='';
  private viewKey='';
  private seen=false;
  constructor(scene:Phaser.Scene){
    this.background=scene.add.graphics();this.markers=scene.add.graphics();this.viewport=scene.add.graphics();
    this.container=scene.add.container(0,0,[this.background,this.markers,this.viewport]).setDepth(20000).setVisible(false);
  }
  begin():void{this.seen=false;}
  draw(owner:GameRenderer):void{
    const map=owner.map,snapshot=owner.snapshot;
    if(!map||!snapshot)return;
    const l=minimapLayout(map,owner.viewW,owner.viewH);
    owner.minimapRect={x:l.x,y:l.y,w:l.w,h:l.h};
    this.seen=true;
    this.container.setPosition(-owner.renderOriginX+l.x/owner.zoom,-owner.renderOriginY+l.y/owner.zoom).setScale(1/owner.zoom).setVisible(true);
    const layoutKey=l.w+':'+l.h;
    const changed=this.map!==map||this.layoutKey!==layoutKey;
    if(changed){this.drawBackground(map,l);this.map=map;this.layoutKey=layoutKey;}
    if(changed||snapshot!==this.snapshot||owner.localPlayerId!==this.localId){
      this.drawMarkers(snapshot,l,owner.localPlayerId);this.snapshot=snapshot;this.localId=owner.localPlayerId;
    }
    const {x,y,w,h}=minimapViewport(l,owner.camX,owner.camY,owner.viewW/owner.zoom,owner.viewH/owner.zoom);
    const viewKey=[x,y,w,h].join(':');
    if(changed||viewKey!==this.viewKey){this.viewport.clear().lineStyle(1.2,0xffffff).strokeRect(x,y,w,h);this.viewKey=viewKey;}
  }
  private drawBackground(map:MapConfig,l:Layout):void{
    const g=this.background.clear();
    g.fillStyle(0x071222,.92).fillRect(-2,-2,l.w+4,l.h+4);
    g.lineStyle(2,0x475569).strokeRect(-2,-2,l.w+4,l.h+4);
    g.fillStyle(0x263f5c).fillRect(0,map.bridgeTop*l.sy,l.w,(map.bridgeBottom-map.bridgeTop)*l.sy);
    g.fillStyle(0x1d6b5c);
    for(const b of map.bushes)g.fillRect(b.x*l.sx,b.y*l.sy,b.w*l.sx,b.h*l.sy);
  }
  private drawMarkers(snapshot:SnapshotMessage,l:Layout,localId:string|null):void{
    const g=this.markers.clear();
    g.fillStyle(0x34d399);
    for(const r of snapshot.relics)if(r.available)g.fillRect(r.x*l.sx-2,r.y*l.sy-2,4,4);
    for(const s of snapshot.structures){
      if(!s.alive)continue;
      g.fillStyle(s.team==='blue'?0x60a5fa:0xf87171);
      const sz=s.kind==='nexus'?6:s.kind==='inhibitor'?5:4,x=s.x*l.sx,y=s.y*l.sy;
      if(s.kind==='inhibitor')g.fillPoints([{x,y:y-sz/2},{x:x+sz/2,y},{x,y:y+sz/2},{x:x-sz/2,y}],true);
      else g.fillRect(x-sz/2,y-sz/2,sz,sz);
    }
    for(const m of snapshot.minions)g.fillStyle(m.team==='blue'?0x93c5fd:0xfca5a5).fillRect(m.x*l.sx-1,m.y*l.sy-1,2,2);
    for(const p of snapshot.players){
      if(!p.alive)continue;
      const x=p.x*l.sx,y=p.y*l.sy,r=p.id===localId?4.5:3.5;
      g.fillStyle(rgb(p.themeColor.hex)).fillCircle(x,y,r);
      g.lineStyle(1,p.team==='blue'?0xe0f2fe:0xfee2e2).strokeCircle(x,y,r);
    }
  }
  finish():void{
    if(!this.seen){
      this.container.setVisible(false);this.map=undefined;this.snapshot=undefined;this.viewKey='';
    }
  }
  destroy():void{this.container.destroy(true);}
}
