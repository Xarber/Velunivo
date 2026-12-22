// SPDX-License-Identifier: AGPL-3.0-only
/** Allow one turn for already-queued native responses after a suspension.
 * A normally running request keeps its original deadline. Never send again. */
export function responseDeadline(timeout:number,expire:()=>void){
 const due=Date.now()+timeout;
 let timer=setTimeout(()=>{
  if(Date.now()>due+250)timer=setTimeout(expire,100);
  else expire();
 },timeout);
 return ()=>clearTimeout(timer);
}
