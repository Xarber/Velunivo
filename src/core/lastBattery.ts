export interface LastBattery {
  measuredAt?: number;
  measuredPercent?: number;
  source?: 'vehicle' | 'manual';
  appliedRides?: string[];
  percent: number;
  timestamp: number;
}
/** Five percentage points per elapsed day, proportional to age; expire after three days. */
export function recentBatteryCharge(
  value: LastBattery | undefined,
  enabled: boolean,
  fallback: number,
  now = Date.now()
) {
  if (
    !enabled ||
    !value ||
    !Number.isFinite(value.percent) ||
    value.percent < 0 ||
    value.percent > 100 ||
    !Number.isFinite(value.timestamp) ||
    value.timestamp > now + 2000 ||
    now - (value.measuredAt ?? value.timestamp) > 3 * 86400000
  )
    return {percent: fallback, source: 'assumed' as const};
  return {
    percent: Math.max(0, value.percent - (5 * Math.max(0, now - value.timestamp)) / 86400000),
    source: 'last-reading' as const,
  };
}

/** Manual feedback can advance a remembered charge once, without refreshing its real measurement age. */
export function manualBatteryReading(
  previous: LastBattery | undefined,
  ride: {id: string; startedAt: number; endedAt?: number; lastFixAt?: number},
  used: number
): LastBattery | undefined {
  const end = ride.endedAt ?? ride.lastFixAt;
  if (
    !previous ||
    end === undefined ||
    !Number.isFinite(end) ||
    end < ride.startedAt ||
    !Number.isFinite(used) ||
    used < 0 ||
    used > 100 ||
    previous.timestamp > ride.startedAt + 2000 ||
    previous.appliedRides?.includes(ride.id)
  )
    return;
  return {
    percent: Math.max(0, previous.percent - used),
    timestamp: end,
    measuredAt: previous.measuredAt ?? previous.timestamp,
    measuredPercent: previous.measuredPercent ?? previous.percent,
    source: 'manual',
    appliedRides: [...(previous.appliedRides ?? []).slice(-99), ride.id],
  };
}

/** A missing cache may be reconstructed from real scooter readings. An
 * older ride must never replace a newer live or manually adjusted value. */
export function restoreReportedBatteries(
  values: Map<string, LastBattery>,
  rows: readonly import('./recordings').RecordedRide[],
  now = Date.now()
) {
  let changed = false;
  for (const {vehicle, bluetooth} of rows) {
    if (!vehicle?.id || !bluetooth || bluetooth.simulated) continue;
    const {endBattery: percent, endAt: timestamp} = bluetooth;
    if (
      percent === undefined ||
      !Number.isFinite(percent) ||
      percent < 0 ||
      percent > 100 ||
      timestamp === undefined ||
      !Number.isFinite(timestamp) ||
      timestamp <= 0 ||
      timestamp > now + 2000
    )
      continue;
    const old = values.get(vehicle.id);
    if (!old || timestamp > old.timestamp) {
      values.set(vehicle.id, {percent, timestamp, source: 'vehicle'});
      changed = true;
    }
  }
  return changed;
}
