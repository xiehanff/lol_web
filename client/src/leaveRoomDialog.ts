/** Native modal controls remain accessible, but unlike window.confirm the
 * message loop, snapshots and heartbeat continue while awaiting an answer. */
export class LeaveRoomDialog{
  private dialog?:HTMLDialogElement;
  get open():boolean{return !!this.dialog;}
  confirm(message:string):Promise<boolean>{
    if(this.dialog)return Promise.resolve(false);
    const dialog=document.createElement('dialog');this.dialog=dialog;
    dialog.className='leave-room-dialog';dialog.setAttribute('aria-labelledby','leave-room-prompt');
    dialog.innerHTML='<form method="dialog"><strong>退出房间</strong><p id="leave-room-prompt"></p><div class="leave-room-actions"><button class="pixel-btn secondary" type="submit" value="cancel" autofocus>取消</button><button class="pixel-btn gold" type="submit" value="confirm">确定退出</button></div></form>';
    dialog.querySelector('p')!.textContent=message;
    document.body.appendChild(dialog);
    return new Promise(resolve=>{
      dialog.addEventListener('close',()=>{
        if(this.dialog===dialog)this.dialog=undefined;
        dialog.remove();resolve(dialog.returnValue==='confirm');
      },{once:true});
      dialog.showModal();
    });
  }
  cancel():void{this.dialog?.close('cancel');}
}
