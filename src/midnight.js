export function watchLocalMidnight(onUpdate) {
  let active=true;
  let timer;
  let request;
  const refresh=async()=>{
    clearTimeout(timer);
    request?.abort();
    const task=new AbortController();
    request=task;
    let delay=30000;
    try {
      const response=await fetch('/__local_gallery/midnight',{
        headers:{Accept:'application/json'},signal:task.signal,cache:'no-store',
      });
      if(response.ok){
        const state=await response.json();
        if(active&&!task.signal.aborted){
          onUpdate({...state,monotonicTime:performance.now()});
          if(state.message)return;
          delay=Math.min(delay,Math.max(100,state.releaseAt-state.serverTime+40));
        }
      }
    } catch {
      // Keep waiting if the local server is temporarily unavailable.
    } finally {
      if(active&&!task.signal.aborted) request=null;
    }
    if(active&&!task.signal.aborted) timer=setTimeout(refresh,delay);
  };
  refresh();
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{
    active=false;
    clearTimeout(timer);
    request?.abort();
    window.removeEventListener('focus',refresh);
    document.removeEventListener('visibilitychange',refresh);
  };
}
