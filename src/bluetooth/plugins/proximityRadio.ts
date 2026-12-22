// SPDX-License-Identifier: AGPL-3.0-only
/** One RSSI request per peripheral at a time, whether a background callback
 * or the ordinary telemetry cycle got there first. No additional poll loop. */
export function proximityRadio(read:()=>Promise<number|null>,publish:(db:number,time:number)=>void){
  let enabled=false,closed=false,reading=false,generation=0;
  let last=-Infinity,burstUntil=0;
  async function poll(ordinary=false){
    const now=Date.now();
    if(closed||reading||(!enabled&&!ordinary))return;
    if(enabled&&now>=last&&now-last<(now<burstUntil?450:1200))return;
    const token=generation;
    reading=true;last=now;
    try{
      const value=await read(),at=Date.now();
      if(!closed&&token===generation&&at>=now&&at-now<3000&&value!==null&&value>=-126&&value<0)
        publish(value,at);
    }catch{/* An unavailable radio reading cannot authorize a command. */}
    finally{reading=false;}
  }
  return {
    monitor(on:boolean){
      if(enabled===on)return;
      enabled=on;generation++;last=-Infinity;burstUntil=0;
    },
    departure(on:boolean){
      if(!on){burstUntil=0;return;}
      if(enabled&&Date.now()>=burstUntil){
        burstUntil=Date.now()+8000;
        // Allow a prompt check, but never count the same reading twice.
        if(!reading)last=-Infinity;
      }
    },
    poll,
    close(){closed=true;generation++;},
  };
}
