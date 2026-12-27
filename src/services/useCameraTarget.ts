import { useEffect, useRef, useState } from 'react';
import { CameraTracker, CameraTarget } from '../core/camera';
import { Coord } from '../core/types';
import { useReducedMotion } from '../components/WebMotion';
export function useCameraTarget(position: Coord | undefined, heading: number, enabled: boolean, mode: string, recording=false) {
  const [target, setTarget] = useState<CameraTarget | null>(null);
  const reduced = useReducedMotion();
  const instant = useRef<CameraTracker|null>(null);
  useEffect(()=>{
    if(!recording||!enabled||!position){instant.current=null;return;}
    instant.current??=new CameraTracker();
    const next=instant.current.recording({position,heading},mode,Date.now(),reduced);
    if(next)setTarget(next);
  },[position,heading,mode,reduced,recording,enabled]);
  const latest = useRef({ position, heading, enabled, mode });
  useEffect(() => { latest.current = { position, heading, enabled, mode }; }, [position, heading, enabled, mode]);
  const tracking = enabled && !recording && !!position;
  useEffect(() => {
    if(!tracking)return;
    const tracker = new CameraTracker();
    const tick = () => {
      const input = latest.current;
      if (!input.enabled || !input.position) { tracker.reset(); return; }
      const next = tracker.next({ position: input.position, heading: input.heading }, input.mode, Date.now(), reduced);
      if (next) setTarget(next);
    };
    tick();const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [reduced,tracking]);
  return enabled?target:null;
}
