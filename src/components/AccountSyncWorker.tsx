import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import {subscribeRideLock} from '../services/rideLock';
import {canRunAccountSync,runAccountSync} from '../services/accountSyncRun';
import { subscribeRides } from '../services/rideHistory';
export {observeAccountSync} from '../services/accountSyncRun';

const observers = new Set<() => void>();
export function refreshAccountSync() { for (const observer of observers) observer(); }

export default function AccountSyncWorker() {
  useEffect(() => {
    let disposed = false;
    async function sync() {
      if(!disposed&&canRunAccountSync())await runAccountSync();
    }
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void sync(), 1500);
    };
    observers.add(schedule);
    const unsubscribe = subscribeRides(schedule);
    const stopRide = subscribeRideLock(schedule);
    const interval = setInterval(schedule, 90_000);
    const state = AppState.addEventListener('change', schedule);
    if (Platform.OS === 'web') {
      document.addEventListener('visibilitychange', schedule);
      window.addEventListener('online', schedule);
    }
    schedule();
    return () => {
      disposed = true;
      clearTimeout(timer);
      observers.delete(schedule);
      unsubscribe();
      stopRide();
      clearInterval(interval);
      state.remove();
      if (Platform.OS === 'web') {
        document.removeEventListener('visibilitychange', schedule);
        window.removeEventListener('online', schedule);
      }
    };
  }, []);
  return null;
}
