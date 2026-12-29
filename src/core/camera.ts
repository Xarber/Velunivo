import { Coord } from './types';
import { distance } from './geo';
import { normalizeHeading } from './rideView';
export const headingDelta = (a: number, b: number) => ((b - a + 540) % 360) - 180;
export interface CameraSample { position: Coord; heading: number; }
export interface CameraTarget extends CameraSample { duration: number; }
// Camera coalescing is independent of the movement filter used by guidance and recording.
export class CameraTracker {
  last: CameraSample | null = null;
  sentAt = 0;
  mode = '';
  /** Milliseconds until this sample is eligible. A stationary camera has no deadline. */
  delay(sample:CameraSample,mode:string,now:number) {
    if(!this.last||this.mode!==mode)return 0;
    const moved=distance(this.last.position,sample.position);
    const turned=Math.abs(headingDelta(this.last.heading,sample.heading));
    if(moved<.1&&turned<.1)return null;
    const interval=moved<3&&turned<4?2500:1000;
    return Math.max(0,this.sentAt+interval-now);
  }
  next(sample: CameraSample, mode: string, now: number, reducedMotion = false): CameraTarget | null {
    if(this.delay(sample,mode,now)!==0)return null;
    const first=this.last===null||this.mode!==mode;
    this.last = { position: sample.position, heading: normalizeHeading(sample.heading) };
    this.sentAt = now; this.mode = mode;
    return { ...this.last, duration: reducedMotion ? 0 : first ? 900 : 650 };
  }
  /** Free recording follows the device, with separate anchors for position and turn.
   * Sensor jitter cannot reset an in-progress GPS animation. */
  recording(sample:CameraSample,mode:string,now:number,reducedMotion=false):CameraTarget|null {
    const first=!this.last||this.mode!==mode;
    const moved=first||distance(this.last!.position,sample.position)>=1.25;
    const turned=first||Math.abs(headingDelta(this.last!.heading,sample.heading))>=1.8;
    if(!moved&&!turned)return null;
    const elapsed=now-this.sentAt;
    this.last={
      position:moved?sample.position:this.last!.position,
      heading:turned?normalizeHeading(sample.heading):this.last!.heading,
    };
    if(moved)this.sentAt=now;
    this.mode=mode;
    return {...this.last,duration:reducedMotion||first?0:turned?65:Math.max(100,Math.min(800,elapsed*.85))};
  }
  reset() { this.last = null; this.mode = ''; }
}
