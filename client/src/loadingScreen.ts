import type {RoomMember} from './protocol';
import type {AssetProgress} from './assetLoading';

export class LoadingScreen{
  private readonly element=document.getElementById('loading-screen')!;
  private readonly heading=document.getElementById('loading-heading')!;
  private readonly description=document.getElementById('loading-description')!;
  private readonly bar=document.getElementById('loading-progress') as HTMLProgressElement;
  private readonly button=document.getElementById('loading-retry') as HTMLButtonElement;
  private readonly players=document.getElementById('loading-players')!;
  private readonly cancel=document.getElementById('loading-cancel') as HTMLButtonElement;
  show(title:string,description:string){
    this.element.hidden=false;this.heading.textContent=title;this.description.textContent=description;
    this.bar.removeAttribute('value');this.button.hidden=true;this.button.onclick=null;this.players.textContent='';this.cancel.hidden=true;this.cancel.onclick=null;
  }
  progress(p:AssetProgress){
    this.bar.max=p.total||1;this.bar.value=p.done;
    this.description.textContent=`资源 ${p.done}/${p.total} · ${Math.round(p.done/Math.max(1,p.total)*100)}%`;
  }
  roster(members:readonly RoomMember[]){
    this.players.textContent='全员进度 '+members.filter(m=>m.connected&&m.loaded).length+'/'+members.length+' · '+members.map(m=>m.username+' '+(!m.connected?'离线':m.loaded?'✓':'加载中')).join(' · ');
  }
  allowLeave(leave:()=>void){this.cancel.hidden=false;this.cancel.onclick=leave;}
  detail(description:string){this.description.textContent=description;}
  fail(description:string,retry:()=>void){
    this.description.textContent=description;this.button.hidden=false;this.button.onclick=()=>{this.button.hidden=true;retry();};
  }
  hide(){this.element.hidden=true;this.button.onclick=null;this.button.hidden=true;this.cancel.hidden=true;this.cancel.onclick=null;}
}
