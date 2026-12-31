import {launchClock} from '../core/launchTimings';
import {previewLifecycle,sharePermissionRequest} from '../core/firstRun';
import {usePreviewReady} from './introduction';
import {watchLocation} from './watchLocation';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import {displayableFix} from '../core/rideView';
import { Fix } from '../core/types';
const requestForeground=sharePermissionRequest(()=>Location.requestForegroundPermissionsAsync());
export function useLocation(requested: boolean) {
  const enabled=usePreviewReady() && requested;
  const [fix, setFix] = useState<Fix | null>(null);
  const [status, setStatus] = useState('Finding your location…');
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false, generation = 0, subscription: Location.LocationSubscription | undefined, locationTimeout: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { generation++; subscription?.remove(); subscription = undefined; if (locationTimeout) clearTimeout(locationTimeout); };
    async function start() {
      const token = ++generation;
      setStatus('Finding your location…');
      locationTimeout = setTimeout(() => { if (!cancelled && token === generation) setStatus('GPS is taking longer · you can choose a start on the map'); }, 20000);
      try {
        launchClock.mark('previewRequested');
        // WebKit can reject Permissions.query or stall its preflight. The
        // browser enforces permission when the first GPS watch starts.
        const permission = Platform.OS === 'web' ? null : await requestForeground();
        launchClock.mark('permissionReturned');
        if (cancelled || token !== generation) return;
        if (permission && !permission.granted) { if (locationTimeout) clearTimeout(locationTimeout); setStatus('Location off · allow it in device settings or choose a start on the map'); return; }
        const watch = await watchLocation({ accuracy: Location.Accuracy.High, timeInterval: 1000, distanceInterval: 0 }, p => {
          if (cancelled || token !== generation) return;
          const accuracy = p.coords.accuracy ?? 999;
          // Keep the last good marker during a brief poor fix; freshness is checked by the UI.
          if (!displayableFix({coordinate:[p.coords.longitude,p.coords.latitude],accuracy,speed:null,timestamp:p.timestamp})) { setStatus('Waiting for a precise location'); return; }
          if (locationTimeout) clearTimeout(locationTimeout);
          setFix({ coordinate: [p.coords.longitude, p.coords.latitude], altitude:p.coords.altitude ?? undefined, altitudeAccuracy:p.coords.altitudeAccuracy ?? undefined, accuracy, speed: p.coords.speed !== null && p.coords.speed >= 0 ? p.coords.speed : null, heading: p.coords.heading !== null && p.coords.heading >= 0 ? p.coords.heading : undefined, timestamp: p.timestamp });
          setStatus(accuracy>35?'Approximate location':'Live location');
        }, message => { if (!cancelled && token === generation) { if (locationTimeout) clearTimeout(locationTimeout); setStatus(message==='Location permission denied'?'Location off · allow it in device settings or choose a start on the map':'Location unavailable · choose a start on the map'); } });
        if (cancelled || token !== generation) watch.remove(); else { subscription = watch;launchClock.mark('watchReady'); }
      } catch { if (!cancelled && token === generation) { if (locationTimeout) clearTimeout(locationTimeout); setStatus('Location unavailable · choose a start on the map'); } }
    }
    const change=previewLifecycle(()=>void start(),stop);
    const app = AppState.addEventListener('change', change);
    change(AppState.currentState);
    return () => { cancelled = true; stop(); app.remove(); };
  }, [enabled]);
  return { fix, status };
}
