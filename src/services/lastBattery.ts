import AsyncStorage from '@react-native-async-storage/async-storage';
import {useSyncExternalStore} from 'react';
import {presentationRides} from './rideHistory';
import {LastBattery, manualBatteryReading, restoreReportedBatteries} from '../core/lastBattery';
import {bluetoothBridge} from '../bluetooth/service';
const values = new Map<string, LastBattery>();
const listeners = new Set<() => void>();
let initialized = false;
let ready: Promise<unknown> = Promise.resolve();
export function startBatteryMemory() {
  if (initialized) return;
  initialized = true;
  ready = AsyncStorage.getItem('last-vehicle-battery-v1')
    .then((raw) => {
      try {
        for (const [id, v] of Object.entries(JSON.parse(raw || '{}'))) {
          const r = v as LastBattery;
          if (
            Number.isFinite(r.percent) &&
            r.percent >= 0 &&
            r.percent <= 100 &&
            Number.isFinite(r.timestamp) &&
            !values.has(id)
          )
            values.set(id, r);
        }
        for (const fn of listeners) fn();
      } catch {}
      if (!values.size) return recoverBatteryReadings();
    })
    .catch(() => {});
  let savedAt = 0;
  bluetoothBridge.subscribe(() => {
    const s = bluetoothBridge.getSnapshot(),
      r = s.fields.batteryPercent;
    if (
      s.simulated ||
      s.state !== 'connected' ||
      !s.vehicleId ||
      r?.source !== 'vehicle' ||
      typeof r.value !== 'number' ||
      !Number.isFinite(r.value) ||
      r.value < 0 ||
      r.value > 100 ||
      !Number.isFinite(r.timestamp) ||
      r.timestamp > Date.now() + 2000 ||
      Date.now() - r.timestamp > 30000
    )
      return;
    const old = values.get(s.vehicleId);
    if (old && r.timestamp <= old.timestamp) return;
    values.set(s.vehicleId, {percent: r.value, timestamp: r.timestamp});
    for (const fn of listeners) fn();
    if (Date.now() - savedAt > 10000 || old?.percent !== r.value) {
      savedAt = Date.now();
      void AsyncStorage.setItem(
        'last-vehicle-battery-v1',
        JSON.stringify(Object.fromEntries(values))
      ).catch(() => {});
    }
  });
}
/** Called only during the existing user-confirmed reset, after disconnect. */
export async function forgetBatteryMemory() {
  await ready;
  await AsyncStorage.removeItem('last-vehicle-battery-v1');
  values.clear();
  for (const notify of listeners) notify();
}
function subscribeBattery(update: () => void) {
  startBatteryMemory();
  listeners.add(update);
  return () => {
    listeners.delete(update);
  };
}
// Read by key during render. Waiting for an effect would briefly display the
// previous vehicle's charge when switching the active vehicle.
export function useLastBattery(id: string) {
  return useSyncExternalStore(
    subscribeBattery,
    () => values.get(id),
    () => undefined
  );
}

async function recoverBatteryReadings() {
  const rows = await presentationRides();
  if (!restoreReportedBatteries(values, rows)) return;
  for (const notify of listeners) notify();
  await AsyncStorage.setItem('last-vehicle-battery-v1', JSON.stringify(Object.fromEntries(values)));
}

export async function applyManualBatteryUsage(
  ride: import('../core/recordings').RecordedRide,
  used: number
) {
  startBatteryMemory();
  await ready;
  const next = manualBatteryReading(values.get(ride.vehicle.id), ride, used);
  if (!next) return;
  values.set(ride.vehicle.id, next);
  await AsyncStorage.setItem('last-vehicle-battery-v1', JSON.stringify(Object.fromEntries(values)));
  for (const fn of listeners) fn();
}
