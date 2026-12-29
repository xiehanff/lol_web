/** Suppress native page menus and drag previews without consuming gameplay pointer events. */
export function blockGamePageMenus(target:EventTarget):()=>void{
  // Keep mousedown propagation (Phaser uses it for movement/attack). Do not
  // cancel pointerdown, which could suppress compatibility mouse events.
  const cancel=(event:Event)=>{event.preventDefault();event.stopImmediatePropagation();};
  const secondary=(event:Event)=>{
    const e=event as MouseEvent;
    // Phaser skips a mouse event when defaultPrevented is already true.
    // Let the canvas consume it first; the separate contextmenu listener
    // still prevents the native menu. HUD/panel right-clicks stay isolated.
    if((e.target as HTMLElement|null)?.id==='game-canvas')return;
    if(e.button===2||e.button===0&&e.ctrlKey)e.preventDefault();
  };
  const aux=(event:Event)=>event.preventDefault();
  const select=(event:Event)=>{
    const el=event.target as HTMLElement|null;
    if(!el?.closest?.('input, textarea, [contenteditable="true"]'))event.preventDefault();
  };
  const key=(event:Event)=>{
    const e=event as KeyboardEvent;
    if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')e.preventDefault();
  };
  const listeners:[string,EventListener][]=[
    ['contextmenu',cancel],['dragstart',cancel],['mousedown',secondary],
    ['auxclick',aux],['selectstart',select],['keydown',key],
  ];
  const options={capture:true,passive:false};
  for(const [type,listener] of listeners)target.addEventListener(type,listener,options);
  return ()=>{for(const [type,listener] of listeners)target.removeEventListener(type,listener,options);};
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
    target.removeEventListener('wheel',wheel,options);
    for(const type of ['gesturestart','gesturechange','gestureend'])target.removeEventListener(type,gesture,options);
  };
}
