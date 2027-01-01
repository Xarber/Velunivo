import * as Haptics from 'expo-haptics';
import {NavigationHapticGate} from '../core/navigationHaptics';
import {GPSSpeedTracker} from '../core/gpsSpeed';
import {publishGroupLocation} from '../groups/locationPublisher';
import {watchLocation} from './watchLocation';
import {RerouteGate} from '../core/rerouting';
import {notifyRideNotice} from './rideNotice';
import { MovementTracker, usableMovementFix } from '../core/movement';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import { speakDirection, stopDirections } from './directionsVoice';
import {NavigationGuide} from '../core/replayStreets';
import { Coord, Fix, Profile, Route, NavigationOptions } from '../core/types';
import {useScratchSession} from './scratchMap';
import { beginBackgroundLocation } from './backgroundLocation';
import { updateRideActivity, markActivityPaused } from './useNavigationActivity';
import { maneuverDistance, bearing, displayableFix } from '../core/rideView';
import { guidance } from '../core/navigation';
import { cumulative, pointAt } from '../core/geo';
export function useRide(route: Route | null, profile: Profile, preferences: NavigationOptions, onFix?: (fix: Fix, arrived?: boolean, guide?:Coord[]) => void | Promise<void>, onPermissionDenied?:()=>void,onReroute?:(fix:Fix,index:number)=>Promise<void>) {
  const routeRef=useRef(route),rerouteRef=useRef(onReroute);useEffect(()=>{rerouteRef.current=onReroute;},[onReroute]);
  const [gpsAttempt,retryGPS]=useState(0);
  const [completedMeters, setCompletedMeters] = useState(0);
  const [mode, setMode] = useState<'idle' | 'gps' | 'simulation' | 'arrived'>('idle');
  const scratch=useScratchSession(mode==='gps'),scratchRef=useRef(scratch);useEffect(()=>{scratchRef.current=scratch;},[scratch]);
  const [fix, setFix] = useState<Fix | null>(null), [status, setStatus] = useState('Ready to ride');
  const [progress, setProgress] = useState<ReturnType<typeof guidance> | null>(null);
  const deniedRef=useRef(onPermissionDenied);useEffect(()=>{deniedRef.current=onPermissionDenied;},[onPermissionDenied]);
  const onFixRef = useRef(onFix); useEffect(() => { onFixRef.current = onFix; }, [onFix]);
  const along = useRef<number | undefined>(undefined), spoken = useRef('');
  const unitRef = useRef(preferences.unit), preferencesRef = useRef(preferences);
  useEffect(() => { unitRef.current = preferences.unit; preferencesRef.current = preferences; if (!preferences.voice || preferences.volume === 'off') void stopDirections(); }, [preferences]);
  const profileRef = useRef(profile);
  useEffect(() => { profileRef.current = profile; }, [profile]);
  useEffect(()=>{routeRef.current=route;along.current=undefined;spoken.current='';},[route]);
  useEffect(() => {
    if(mode==='arrived')return;
    along.current = undefined; spoken.current = '';
    // Session resets mirror the external GPS subscription lifecycle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProgress(null); setFix(null); setCompletedMeters(0);
    const sessionRoute=routeRef.current;if (mode === 'idle' || !sessionRoute) return;
    let cancelled = false, paused = mode === 'gps' && AppState.currentState === 'background', background = false, halted = false, lastAccepted = 0, stopBackground: (()=>Promise<void>) | undefined, subscription: Location.LocationSubscription | undefined, timer: ReturnType<typeof setInterval> | undefined;
    const guide=new NavigationGuide();
    const hapticGate=new NavigationHapticGate();const speedTracker=new GPSSpeedTracker();const movement = new MovementTracker(),rerouting=new RerouteGate();
    async function accept(incoming: Fix) {
      const raw=mode==='gps'?speedTracker.next(incoming,Platform.OS==='web'):incoming;
      if (cancelled || paused || halted || raw.timestamp <= lastAccepted) return;
      const tracked = mode === 'gps' ? movement.next(raw) : null;
      lastAccepted=raw.timestamp;if(mode==='gps')scratchRef.current(raw);
      if (mode === 'gps' && !usableMovementFix(raw)) { if(displayableFix(raw)){setFix(raw);publishGroupLocation(raw);} setStatus('Waiting for a precise GPS fix'); setProgress(v => v ? { ...v, valid: false } : null); await onFixRef.current?.(raw); return; }
      const next = mode === 'simulation' ? raw : tracked?.fix ?? raw;
      setFix(next);if(mode==='gps')publishGroupLocation(next);
      const currentRoute=routeRef.current;if(!currentRoute)return;
      const g = guidance(currentRoute, next, along.current);
      if (!g.valid) { setStatus('Waiting for a precise GPS fix'); setProgress(v => v ? { ...v, valid: false } : null); if(mode==='gps')await onFixRef.current?.(raw); return; }
      if(g.arrived){halted=true;if(timer)clearInterval(timer);subscription?.remove();}
      const pulse=hapticGate.next(g,next.timestamp,currentRoute.id);if(preferencesRef.current.navigationHaptics&&pulse)void (pulse==='turn'?Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium):Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)).catch(()=>{});
      setProgress(g); if (!g.offRoute) setCompletedMeters(v => Math.max(v, g.along));
      if(mode==='gps'&&rerouting.ready(next,g.offRoute,preferencesRef.current.automaticRerouting && !!rerouteRef.current)&&rerouteRef.current){setStatus('Finding a new route…');void rerouteRef.current(next,g.index).catch(()=>setStatus('Rerouting failed. Guidance continues on the previous route.')).finally(()=>rerouting.finish());}
      if (g.offRoute) {if(!rerouting.busy)setStatus('Off route · stop safely to replan');}
      else { along.current = g.along; setStatus(g.arrived ? 'You have arrived' : mode === 'simulation' ? 'Simulation · no live GPS' : background ? 'GPS guidance · background enabled' : Platform.OS === 'web' ? 'GPS guidance · keep this page open' : 'GPS guidance · foreground only'); }
      if(mode==='gps'){
        const leg=tracked?.point && !g.offRoute && preferencesRef.current.recordRides
          ? guide.accept(tracked.point,currentRoute.coordinates,g,tracked.breakBefore) : undefined;
        await onFixRef.current?.(raw,g.arrived,leg);
      }
      if(cancelled || lastAccepted!==next.timestamp)return;
      if(g.arrived){try{await stopBackground?.();}finally{void stopDirections().catch(console.warn);if(!cancelled)setMode('arrived');}return;}
      const cue = g.next ? `${g.next.index}-${(g.maneuverMeters ?? 0) < 40 ? 'near' : 'ahead'}` : '';
      if (preferencesRef.current.voice && preferencesRef.current.volume !== 'off' && !g.arrived && !g.offRoute && g.next && (g.maneuverMeters ?? 999) < 150 && cue !== spoken.current) {
        spoken.current = cue; await speakDirection(`${maneuverDistance(g.maneuverMeters ?? 0, unitRef.current)}. ${g.next.text}`, preferencesRef.current);
      }
      await updateRideActivity(currentRoute,profileRef.current,preferencesRef.current,g,next,mode === 'simulation');

    }
    const app = AppState.addEventListener('change', s => { paused = mode === 'gps' && s !== 'active' && !background; if (paused) { setStatus('Background location unavailable · keep the app open'); void stopDirections(); void markActivityPaused(); } });
    if (mode === 'simulation') {
      let meters = 0, previousTick = Date.now(); const total = cumulative(sessionRoute.coordinates).at(-1)!;
      void accept({ coordinate: sessionRoute.coordinates[0], accuracy: 3, speed: 0, timestamp: Date.now() });
      timer = setInterval(() => { if (paused) return; const speed = Math.min(profileRef.current.maxSpeed, profileRef.current.ridingLimit) * profileRef.current.cruiseFactor / 3.6; const tick = Date.now(), elapsed = Math.max(0, tick - previousTick) / 1000; previousTick = tick; const before = pointAt(sessionRoute.coordinates, meters); meters = Math.min(total, meters + speed * elapsed); const coordinate = pointAt(sessionRoute.coordinates, meters); void accept({ coordinate, accuracy: 3, speed: meters < total ? speed : 0, heading: bearing(before, coordinate) ?? undefined, timestamp: Date.now() }); }, 500);
    } else {
      setStatus('Requesting GPS permission');
      (async () => {
        try {
          const permission = Platform.OS === 'web' ? null : await Location.requestForegroundPermissionsAsync();
          if (cancelled) return;
          if (permission && permission.status !== 'granted') { deniedRef.current?.(); setStatus('Location permission denied'); notifyRideNotice({title:'GPS permission is off',message:'Velunivo needs location permission to navigate. Enable it in your browser or device Settings before starting another ride.',confirm:()=>{if(!cancelled)setMode('idle');}}); return; }
          if(Platform.OS!=='web' && preferencesRef.current.backgroundNavigation) {
            try { const stop=await beginBackgroundLocation(accept,msg=>{if(!cancelled){background=false;paused=AppState.currentState!=='active';setStatus(`Background location interrupted: ${msg}`);void markActivityPaused();}},()=>cancelled || halted);
              if(cancelled || halted) {await stop();return;} stopBackground=stop;background=true;paused=false;
            } catch(e) {if(!cancelled)setStatus(e instanceof Error ? e.message : 'Background location unavailable. Foreground navigation remains available.');}
          }
          if(cancelled)return;
          const watch = await watchLocation({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 }, p => {void accept({ coordinate: [p.coords.longitude, p.coords.latitude], altitude:p.coords.altitude ?? undefined, altitudeAccuracy:p.coords.altitudeAccuracy ?? undefined, accuracy: p.coords.accuracy ?? 999, speed: p.coords.speed !== null && Number.isFinite(p.coords.speed) && p.coords.speed >= 0 ? p.coords.speed : null, heading: p.coords.heading !== null && p.coords.heading >= 0 ? p.coords.heading : undefined, timestamp: p.timestamp }).catch(e=>{if(!cancelled)setStatus(e instanceof Error ? e.message : 'GPS update failed');});},message=>{if(cancelled)return;setStatus(`GPS unavailable · ${message}`);if(message==='Location permission denied'){deniedRef.current?.();notifyRideNotice({title:'GPS permission is off',message:'Velunivo needs location permission to navigate. Enable it in your browser or device Settings before starting another ride.',confirm:()=>{if(!cancelled)setMode('idle');}});}});
          if (cancelled || halted) watch.remove(); else subscription = watch;
        } catch (e) { if (!cancelled) { setStatus(`GPS unavailable · ${e instanceof Error ? e.message : 'retry GPS'}`); } }
      })();
    }
    return () => { cancelled = true; subscription?.remove(); void stopBackground?.().catch(console.warn); if (timer) clearInterval(timer); app.remove(); void stopDirections(); };
  }, [mode, route?.id,gpsAttempt]);
  return { retryGPS:()=>retryGPS(v=>v+1), completedMeters, mode, fix, progress, status, start: (simulate = false) => setMode(simulate ? 'simulation' : 'gps'), stop: () => { setMode('idle'); setStatus('Ride ended'); } };
}
