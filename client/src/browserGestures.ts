/** Suppress native page menus and drag previews without consuming gameplay pointer events. */
export function blockGamePageMenus(target:EventTarget):()=>void{
  const cancel=(event:Event)=>event.preventDefault();
  const options={capture:true,passive:false};
  for(const type of ['contextmenu','dragstart'])target.addEventListener(type,cancel,options);
  return ()=>{for(const type of ['contextmenu','dragstart'])target.removeEventListener(type,cancel,true);};
}

/** Keep trackpad pinch gestures inside the game from changing browser zoom.
 * Leave ordinary scrolling alone so the lobby and hero list stay usable. */
export function blockGamePageZoom(target:EventTarget):()=>void{
  const wheel=(event:Event)=>{
    const e=event as WheelEvent;
    // Chromium represents a trackpad pinch as a Ctrl+wheel event.
    if(e.ctrlKey||e.metaKey)e.preventDefault();
  };
  // Safari / WebKit exposes its own gesture events on desktop.
  const gesture=(event:Event)=>event.preventDefault();
  const options={capture:true,passive:false};
  target.addEventListener('wheel',wheel,options);
  for(const type of ['gesturestart','gesturechange','gestureend'])target.addEventListener(type,gesture,options);
  return ()=>{
    target.removeEventListener('wheel',wheel,true);
    for(const type of ['gesturestart','gesturechange','gestureend'])target.removeEventListener(type,gesture,true);
  };
}
