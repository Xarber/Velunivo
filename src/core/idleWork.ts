// SPDX-License-Identifier: AGPL-3.0-only
// For nonessential UI work only. A preview or background recorder must never
// wait for idle time, and changing screens must cancel pending work.
type IdleQueue = {
  requestIdleCallback?: (task:()=>void, options:{timeout:number})=>number;
  cancelIdleCallback?: (id:number)=>void;
  requestAnimationFrame: (task:()=>void)=>number;
  cancelAnimationFrame: (id:number)=>void;
};
export function afterFirstPaint(task:()=>void,queue:IdleQueue=globalThis) {
  let cancelled=false;
  let cancelIdle:(()=>void)|undefined;
  const run=()=>{if(!cancelled)task();};
  const frame=queue.requestAnimationFrame(()=>{
    if(cancelled)return;
    if(queue.requestIdleCallback && queue.cancelIdleCallback){
      const id=queue.requestIdleCallback(run,{timeout:350});
      cancelIdle=()=>queue.cancelIdleCallback?.(id);
    }else{
      const timer=setTimeout(run,0);
      cancelIdle=()=>clearTimeout(timer);
    }
  });
  return ()=>{
    cancelled=true;
    queue.cancelAnimationFrame(frame);
    cancelIdle?.();
  };
}
