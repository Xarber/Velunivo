import {resetLocalPaces} from './paceWindowCache';
import {measuredPace,paceMeter} from './learnedEta';
import {diagnostic} from './diagnosticEvents';
import {rideReliability} from './rideReliability';
import { analyzeRideEnergy } from './rideEnergy';
import {repairRecordedRide} from './repairRide';
import { validBatteryUsage } from './batteryLearning';
import { RecordedRide, RideSample } from './recordings';
export interface ArchiveStorage { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<unknown>; multiGet(keys: string[]): Promise<readonly (readonly [string, string | null])[]>; multiSet(entries: [string, string][]): Promise<unknown>; multiRemove(keys: string[]): Promise<unknown>; }
/** A ride waiting to cover the minimum distance can have several hundred
 * pending samples. Rotate every complete block before publishing a checkpoint. */
export function checkpointSamples(s:{chunk:number;pending:Map<number,RideSample[]>;buffer:RideSample[]}){
  const full=Math.floor(s.buffer.length/100);
  for(let i=0;i<full;i++)s.pending.set(s.chunk++,s.buffer.slice(i*100,(i+1)*100));
  if(full)s.buffer=s.buffer.slice(full*100);
  const chunks=[...s.pending].map(([index,samples])=>({index,samples}));
  if(s.buffer.length)chunks.push({index:s.chunk,samples:[...s.buffer]});
  return chunks;
}

export function createRideArchive(AsyncStorage: ArchiveStorage, revision:()=>number=()=>0) {
const indexKey = 'ride-history-ids-v1';
const summaryKey = (id: string) => `ride-summary-v1:${id}`;
const chunkKey = (id: string, n: number) => `ride-samples-v1:${id}:${n}`;
const summaries=new Map<string,{raw:string;live:boolean;value:RecordedRide}>();
const liveSessions = new Set<string>();
const listeners = new Set<() => void>();
function subscribeRides(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
// Finished-ride consumers such as ETA and maintenance must not wake up for
// every recorder checkpoint. Backup and active history still receive them all.
const results=new Set<()=>void>();
function subscribeRideResults(listener:()=>void){
  results.add(listener);
  return ()=>{results.delete(listener);};
}
function notify(completed=true){
  for(const listener of listeners)listener();
  if(completed)for(const listener of results)listener();
}
let shared:{job:Promise<RecordedRide[]>;revision:number}|undefined;
// A UI snapshot can survive tab changes. Never supply it to sync, backup,
// repair or a mutating operation. Active and cross-tab events drop it.
let visible:{rows:RecordedRide[];revision:number}|undefined;
function invalidateRideView(){visible=undefined;shared=undefined;}
function presentationRides(){
  if(visible && visible.revision===revision())return Promise.resolve(visible.rows.slice());
  return recordedRides();
}
function liveRecording(id:string,active:boolean){
  if(active===liveSessions.has(id))return;
  invalidateRideView();
  if(active)liveSessions.add(id);else liveSessions.delete(id);
}
let pending: Promise<unknown> = Promise.resolve();
function queue<T>(task: () => Promise<T>): Promise<T> { invalidateRideView(); const next = pending.then(task, task); pending = next.catch(() => {}); return next; }
async function readIds(): Promise<string[]> { const raw = await AsyncStorage.getItem(indexKey); return raw ? JSON.parse(raw) : []; }
async function finishSummary(ride:RecordedRide){
  const keys=Array.from({length:ride.chunks},(_,i)=>chunkKey(ride.id,i));
  const parts:RideSample[][]=[];
  for(let offset=0;offset<keys.length;offset+=25){
    const block=keys.slice(offset,offset+25);
    const raw=new Map(await AsyncStorage.multiGet(block));
    for(const key of block){
      const samples=JSON.parse(raw.get(key)??'null');
      if(!Array.isArray(samples))return ride;
      parts.push(samples);
    }
  }
  const original=parts.flat();
  if(original.length!==ride.samples)return ride;
  const repaired=repairRecordedRide(ride,original);
  if(repaired.samples.length!==original.length)return ride;
  // Older recordings did not always split at 100. Keep those exact storage
  // boundaries so a repair neither loses the tail nor requires a migration.
  let start=0;
  const edits=parts.map((part,i):[string,string]=>{
    const slice=repaired.samples.slice(start,start+part.length);
    start+=part.length;
    return [keys[i],JSON.stringify(slice)];
  });
  for(let i=0;i<edits.length;i+=25)await AsyncStorage.multiSet(edits.slice(i,i+25));
  return {...analyzeRideEnergy(repaired.summary,repaired.samples),etaPaceV1:measuredPace(repaired.summary,repaired.samples),reliability:rideReliability(repaired.samples,ride.reliability?.peerReconnects)};
}
// Share only concurrent reads. A scheduled write, import barrier, live session
// change or external revision invalidates the slot before the next reader.
function recordedRides(): Promise<RecordedRide[]> {
  const epoch=revision();
  if(!shared||shared.revision!==epoch){
    const job=queue(readSummaries).then(({rows,complete})=>{
      if(complete && shared?.job===job && epoch===revision())visible={rows,revision:epoch};
      return rows;
    });
    shared={job,revision:epoch};
    const clear=()=>{if(shared?.job===job)shared=undefined;};
    void job.then(clear,clear);
  }
  return shared.job.then(rows=>rows.slice());
}
async function readSummaries() {
  const ids = await readIds(), all: RecordedRide[] = [],known=new Set(ids);for(const id of summaries.keys())if(!known.has(id))summaries.delete(id);
  for (let offset = 0; offset < ids.length; offset += 50) {
    const values = await AsyncStorage.multiGet(ids.slice(offset, offset + 50).map(summaryKey));
    for (const [key, value] of values) if (value) {
      const id=key.slice('ride-summary-v1:'.length),live=liveSessions.has(id),cached=summaries.get(id);if(cached?.raw===value&&cached.live===live){all.push(cached.value);continue;}
      try {
      let r: RecordedRide = JSON.parse(value);
      if(!r||r.id!==id||!Array.isArray(r.preview)||!r.vehicle||!Number.isInteger(r.chunks)||r.chunks<0||r.chunks>10000)throw new Error('Invalid ride summary');
      let stored=value;
      if(r.status === 'recording' && !liveSessions.has(r.id))r={...r,status:'interrupted',endedAt:r.lastFixAt||r.startedAt};
      if(r.status!=='recording' && (r.energyAnalysisVersion!==2||r.pathCleanupVersion!==2||r.reliability?.schema!==1)){
        r=await finishSummary(r);
        stored=JSON.stringify(r);await AsyncStorage.setItem(summaryKey(r.id),stored);
      }
      summaries.set(r.id,{raw:stored,live,value:r});all.push(r);
      }catch(error){diagnostic('storage','ride-read-error',{message:error instanceof Error?error.message:'Ride could not be read'});} // Preserve damaged records for backup/recovery; other rides stay usable.
    }
  }
  return {rows:all,complete:all.length===ids.length};
}

function persistRide(ride: RecordedRide, chunks: { index: number; samples: RideSample[] }[]) {
  const snapshot = { ...ride, preview: [...ride.preview] };
  return queue(async () => {
    if (chunks.length) await AsyncStorage.multiSet(chunks.map(c => [chunkKey(ride.id, c.index), JSON.stringify(c.samples)]));
    const raw = await AsyncStorage.getItem(summaryKey(ride.id)), existing: RecordedRide | null = raw ? JSON.parse(raw) : null;
    // Late recorder checkpoints must not erase a battery answer already saved.
    let summary = existing?.batteryFeedback === 'answered' || existing?.batteryFeedback === 'skipped' ? { ...snapshot, batteryFeedback: existing.batteryFeedback, batteryUsagePercent: existing.batteryUsagePercent, batteryUsageSource:existing.batteryUsageSource } : snapshot;
    if(summary.status!=='recording'){
      summary=await finishSummary(summary);
    }
    await AsyncStorage.setItem(summaryKey(ride.id), JSON.stringify(summary));
    const ids = await readIds(); if (!ids.includes(ride.id)) await AsyncStorage.setItem(indexKey, JSON.stringify([ride.id, ...ids]));
    notify(summary.status!=='recording');
  });
}
function saveBatteryUsage(id: string, percent: number | null) { return queue(async () => {
  if (percent !== null && !validBatteryUsage(percent)) throw new Error('Enter a battery percentage from 0 to 100.');
  const raw = await AsyncStorage.getItem(summaryKey(id)); if (!raw) throw new Error('This ride is no longer saved.');
  let ride: RecordedRide = JSON.parse(raw);
  if (ride.status === 'recording' && !liveSessions.has(id)) ride = { ...ride, status: 'interrupted', endedAt: ride.lastFixAt || ride.startedAt };
  if (!['finished', 'arrived', 'interrupted'].includes(ride.status)) throw new Error('Finish the ride before adding battery usage.');
  await AsyncStorage.setItem(summaryKey(id), JSON.stringify({ ...ride, batteryFeedback: percent === null ? 'skipped' : 'answered', batteryUsagePercent: percent ?? undefined, batteryUsageSource:percent===null?undefined:'manual' }));
  notify();
}); }
function updateRideLabels(id:string,labels:{name?:string;startLabel?:string;endLabel?:string}){return queue(async()=>{const raw=await AsyncStorage.getItem(summaryKey(id));if(!raw)return;const ride:RecordedRide=JSON.parse(raw);if(ride.status==='recording')return;const fields=Object.fromEntries(Object.entries(labels).filter(([,v])=>typeof v==='string'&&v.trim()));await AsyncStorage.setItem(summaryKey(id),JSON.stringify({...ride,...fields}));notify();});}
// Keep only the previous fix between pages on legacy records. A timestamp
// gap at a storage boundary is subject to exactly the same GPS quality filter.
async function readArchivedPace(ride:RecordedRide,cancelled:()=>boolean){
  await pending;
  const meter=paceMeter(ride);
  let count=0;
  for(let offset=0;offset<ride.chunks;offset+=4){
    if(cancelled())return;
    const keys=Array.from({length:Math.min(4,ride.chunks-offset)},(_,i)=>chunkKey(ride.id,i+offset));
    const page=new Map(await AsyncStorage.multiGet(keys));
    if(cancelled())return;
    for(const key of keys){
      const value=page.get(key);
      if(!value)return;
      const samples=JSON.parse(value);
      if(!Array.isArray(samples))return;
      count+=samples.length;
      meter.add(samples);
    }
  }
  if(count===ride.samples)return meter.result();
}
async function rideSamples(ride: RecordedRide): Promise<RideSample[]> {
  await pending; const samples: RideSample[] = [];
  for (let offset = 0; offset < ride.chunks; offset += 25) {
    const raw = await AsyncStorage.multiGet(Array.from({ length: Math.min(25, ride.chunks - offset) }, (_, i) => chunkKey(ride.id, offset + i)));
    samples.push(...raw.flatMap(([, value]) => value ? JSON.parse(value) : []));
  }
  return samples;
}
function deleteRecordedRide(ride: RecordedRide) { return queue(async () => {
  const ids = await readIds(); await AsyncStorage.multiSet([...resetLocalPaces(), [indexKey, JSON.stringify(ids.filter(id => id !== ride.id))]]);
  await AsyncStorage.multiRemove([summaryKey(ride.id), ...Array.from({ length: ride.chunks }, (_, i) => chunkKey(ride.id, i))]);
  notify();
}); }

return { readArchivedPace, presentationRides, invalidateRideView, exclusiveRideEdit:queue, subscribeRideResults, liveRecording, recordedRides, persistRide, rideSamples, deleteRecordedRide, saveBatteryUsage, subscribeRides, updateRideLabels };
}
