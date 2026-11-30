// Host contract: call subscribe with a visibility callback and receive a disposer.
export function browserVisibility(callback, doc=document) {
  const changed=()=>callback(!doc.hidden);
  doc.addEventListener('visibilitychange',changed);
  changed();
  return ()=>doc.removeEventListener('visibilitychange',changed);
}

export function visibleInterval(refresh, subscribe, clock=globalThis) {
  let timer;
  const stop=()=>{if(timer!==undefined)clock.clearInterval(timer);timer=undefined;};
  const unsubscribe=subscribe(visible=>{
    stop();
    if(visible){refresh();timer=clock.setInterval(refresh,1000);}
  });
  return ()=>{stop();unsubscribe();};
}
