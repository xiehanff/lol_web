// Use the page root so the canvas, HUD, lobby and modal dialogs stay together.
export function fullscreenButtonMarkup(buttonClass:string):string{
  return `<button type="button" class="${buttonClass} fullscreen-toggle" data-fullscreen-toggle title="点击切换全屏，Esc 退出全屏">
    <span class="fullscreen-enter"><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 3H3v4M13 3h4v4M17 13v4h-4M3 13v4h4"/></svg>全屏游玩</span>
    <span class="fullscreen-exit"><svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h4V3M17 7h-4V3M13 17v-4h4M7 17v-4H3"/></svg>退出全屏</span>
  </button>`;
}

/** One page-level listener serves both lobby and battle, including HUD rebuilds. */
export function bindGameFullscreen(doc:Document):()=>void{
  const root=doc.documentElement;
  const available=doc.fullscreenEnabled&&typeof root.requestFullscreen==='function'&&typeof doc.exitFullscreen==='function';
  if(!available)return ()=>{};
  root.classList.add('game-fullscreen-available');
  const notice=doc.createElement('div');
  notice.className='fullscreen-notice';
  notice.setAttribute('role','status');
  notice.hidden=true;
  doc.body.appendChild(notice);
  let timer:ReturnType<typeof setTimeout>|undefined;
  let pending=false,disposed=false;
  const sync=()=>{
    root.classList.toggle('game-fullscreen-active',doc.fullscreenElement===root);
    notice.hidden=true;
    clearTimeout(timer);
  };
  const click=async (event:MouseEvent)=>{
    const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>('[data-fullscreen-toggle]'):null;
    if(!button||pending||button.disabled)return;
    // Pointer focus must not consume Space/Enter during combat.
    if(event.detail>0)button.blur();
    pending=true;
    try{
      if(doc.fullscreenElement===root)await doc.exitFullscreen();
      else await root.requestFullscreen();
      if(!disposed)sync();
    }catch{
      if(!disposed){
        notice.textContent='浏览器未允许全屏，请重试或使用浏览器的全屏功能。';
        notice.hidden=false;
        clearTimeout(timer);
        timer=setTimeout(()=>{notice.hidden=true;},4000);
      }
    }finally{pending=false;}
  };
  doc.addEventListener('click',click);
  doc.addEventListener('fullscreenchange',sync);
  sync();
  return ()=>{
    disposed=true;
    doc.removeEventListener('click',click);
    doc.removeEventListener('fullscreenchange',sync);
    clearTimeout(timer);
    notice.remove();
    root.classList.remove('game-fullscreen-available','game-fullscreen-active');
  };
}
