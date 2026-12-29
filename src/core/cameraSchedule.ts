// SPDX-License-Identifier: AGPL-3.0-only
import {CameraTracker,type CameraSample,type CameraTarget} from './camera';

type Schedule=(delay:number,callback:()=>void)=>()=>void;
const timeout:Schedule=(delay,callback)=>{
  const timer=setTimeout(callback,Math.ceil(delay));
  return ()=>clearTimeout(timer);
};

/** A single pending transition per map. New input supersedes the destination
 * without pushing the original deadline further away. No idle polling. */
export function cameraSchedule(publish:(target:CameraTarget|null)=>void,
  now:()=>number=()=>performance.now(),schedule:Schedule=timeout){
  const tracker=new CameraTracker();
  let cancel:(()=>void)|undefined;
  let modeKey:string|null=null;
  function reset(){
    cancel?.();
    cancel=undefined;
    tracker.reset();
    modeKey=null;
  }
  function update(sample:CameraSample|null,mode:string,recording:boolean,reduced:boolean){
    cancel?.();
    cancel=undefined;
    if(!sample){
      if(modeKey!==null){reset();publish(null);}
      return;
    }
    const key=(recording?'record:':'follow:')+(reduced?'still:':'move:')+mode;
    modeKey=key;
    if(recording){
      const target=tracker.recording(sample,key,now(),reduced);
      if(target)publish(target);
      return;
    }
    function deliver(next:CameraSample){
      cancel=undefined;
      const at=now();
      const wait=tracker.delay(next,key,at);
      if(wait===null)return;
      if(wait>0){cancel=schedule(wait,()=>deliver(next));return;}
      const target=tracker.next(next,key,at,reduced);
      if(target)publish(target);
    }
    deliver(sample);
  }
  return {update,reset};
}
