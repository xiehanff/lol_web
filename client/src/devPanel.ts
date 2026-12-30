/// <reference types="vite/client" />
import type {DevClientMessage} from './clientMessages';
import type {SnapshotMessage,SnapshotPlayer} from './protocol';

type TrainingState=NonNullable<SnapshotMessage['training']>;
type Send=(data:DevClientMessage)=>number|undefined;
type Options=Pick<TrainingState,'noCooldown'|'infiniteResource'>;
export class DevPanel {
  private root:HTMLElement|null=null;
  private body:HTMLElement|null=null;
  private allowed=false;
  private inGame=false;
  private placing=false;
  private latest:TrainingState|null=null;
  private lastLevel=-1;
  private pendingOptions?:Options&{seq:number};
  constructor(private host:HTMLElement,private send:Send){}
  private ensureRoot(){
    if(this.root)return;
    const root=document.createElement('aside');root.className='dev-panel';root.hidden=true;
    root.setAttribute('aria-label','训练工具');
    root.innerHTML=`
      <button id="dev-toggle" class="dev-toggle" type="button" aria-expanded="false">DEV · 训练工具</button>
      <div id="dev-body" class="dev-body" hidden>
        <div class="dev-heading">训练模式 <small id="dev-mode">仅本机开发</small></div>
        <div class="dev-row"><span>等级 <b id="dev-current-level">3</b></span><input id="dev-level" type="number" min="3" max="18" value="3" aria-label="设定等级"><button id="dev-apply" type="button">设置</button></div>
        <div class="dev-row"><button id="dev-level-plus" type="button">等级 +1</button><button id="dev-max-skills" type="button">满级满技能</button></div>
        <label><input id="dev-no-cooldown" type="checkbox"> 无技能冷却</label>
        <label><input id="dev-infinite-resource" type="checkbox"> 无限蓝量 / 能量</label>
        <button id="dev-restore" type="button">回复生命与资源</button>
        <div class="dev-divider"></div>
        <div class="dev-row"><strong>训练假人</strong><small id="dev-dummy-count">0 / 20</small></div>
        <button id="dev-place" type="button">放置假人</button>
        <button id="dev-clear" type="button">清除我的假人</button>
        <small id="dev-placement-help">点击放置后，左键点地图；Esc 取消。</small>
      </div>`;
    this.host.appendChild(root);this.root=root;this.body=root.querySelector('#dev-body');
    const get=<T extends HTMLElement>(id:string)=>root.querySelector<T>('#'+id)!;
    const action=(id:string,fn:()=>void)=>get(id).addEventListener('click',fn);
    action('dev-toggle',()=>{if(!this.body)return;this.body.hidden=!this.body.hidden;get('dev-toggle').setAttribute('aria-expanded',String(!this.body.hidden));if(this.body.hidden)this.cancelPlacement();});
    action('dev-apply',()=>this.command({type:'dev_level',level:Number(get<HTMLInputElement>('dev-level').value)}));
    action('dev-level-plus',()=>this.command({type:'dev_level',level:Math.min(18,Number(get('dev-current-level').textContent)+1)}));
    action('dev-max-skills',()=>this.command({type:'dev_max_skills'}));
    action('dev-restore',()=>this.command({type:'dev_restore'}));
    action('dev-place',()=>{this.placing=!this.placing;this.updatePlacement();});
    action('dev-clear',()=>{this.command({type:'dev_clear_dummies'});this.cancelPlacement();});
    const opts=()=>{
      const value={noCooldown:get<HTMLInputElement>('dev-no-cooldown').checked,infiniteResource:get<HTMLInputElement>('dev-infinite-resource').checked};
      const seq=this.command({type:'dev_options',...value});
      if(seq!==undefined)this.pendingOptions={...value,seq};
      else if(this.latest)this.paintOptions(this.pendingOptions??this.latest);
    };
    get('dev-no-cooldown').addEventListener('change',opts);get('dev-infinite-resource').addEventListener('change',opts);
    root.addEventListener('pointerdown',e=>e.stopPropagation());root.addEventListener('contextmenu',e=>e.preventDefault());
  }
  private command(msg:DevClientMessage){if(this.allowed&&this.inGame&&this.latest)return this.send(msg);}
  authorize(enabled:boolean,training=false){
    if(enabled)this.ensureRoot();
    this.allowed=enabled&&!!this.root;
    if(this.root){
      this.root.querySelector('#dev-toggle')!.textContent=training?'训练工具':'DEV · 训练工具';
      this.root.querySelector('#dev-mode')!.textContent=training?'单人练习':'仅本机开发';
    }
    this.updateVisibility();
  }
  enter(){this.inGame=true;this.updateVisibility();}
  reset(){this.allowed=false;this.inGame=false;this.latest=null;this.pendingOptions=undefined;this.lastLevel=-1;this.cancelPlacement();this.root?.querySelector('#dev-toggle')?.setAttribute('aria-expanded','false');if(this.body)this.body.hidden=true;this.updateVisibility();}
  destroy(){this.reset();document.body.classList.remove('dev-placing');this.root?.remove();this.root=null;this.body=null;}
  private updateVisibility(){if(this.root)this.root.hidden=!this.allowed||!this.inGame;}
  private updatePlacement(){
    if(!this.root)return;const btn=this.root.querySelector('#dev-place')!;
    btn.textContent=this.placing?'放置中 · 再点取消':'放置假人';
    btn.classList.toggle('active',this.placing);
    document.body.classList.toggle('dev-placing',this.placing);
  }
  cancelPlacement(){this.placing=false;this.updatePlacement();}
  place(x:number,y:number):boolean{
    if(!this.placing||!this.allowed||!this.inGame)return false;
    this.command({type:'dev_dummy',x,y});return true;
  }
  update(snapshot:SnapshotMessage,me:SnapshotPlayer|null){
    const st=snapshot.training;
    if(!this.root||!this.allowed||!this.inGame||!st||!me)return;
    this.latest=st;
    const set=(id:string,v:string)=>{this.root!.querySelector('#'+id)!.textContent=v;};
    set('dev-current-level',String(me.level));set('dev-dummy-count',st.dummies+' / 20');
    const level=this.root.querySelector<HTMLInputElement>('#dev-level')!;
    if(this.lastLevel!==me.level){level.value=String(me.level);this.lastLevel=me.level;}
    if(this.pendingOptions&&(snapshot.inputAck??0)>=this.pendingOptions.seq)this.pendingOptions=undefined;
    this.paintOptions(this.pendingOptions??st);
  }
  private paintOptions(st:Options){
    this.root!.querySelector<HTMLInputElement>('#dev-no-cooldown')!.checked=st.noCooldown;
    this.root!.querySelector<HTMLInputElement>('#dev-infinite-resource')!.checked=st.infiniteResource;
  }
}
