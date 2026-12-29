// SPDX-License-Identifier: AGPL-3.0-only
import type {BridgeSnapshot, Reading} from './types';

export type DisplayInterest = 'speed' | 'battery' | 'activity' | false;
const empty: BridgeSnapshot = {state: 'idle', message: '', fields: {}, extensions: {}};

function unchanged(a?: Reading, b?: Reading) {
  return a === b || (!!a && !!b && a.timestamp === b.timestamp && a.source === b.source &&
    a.unit === b.unit && Object.is(a.value, b.value));
}

/**
 * Subscribe a small display to just its own readings. Never use projections
 * for recorder samples, controller decisions, connection state or analytics.
 * A new timestamp matters even if the numeric value did not change.
 */
export function displaySnapshot(read: () => BridgeSnapshot, vehicleId: string, interest: DisplayInterest) {
  if (!interest) return () => empty;
  // Native activity shortcuts consult hardware state outside the telemetry fields.
  if (interest === 'activity') return read;
  let previous = empty;
  return (): BridgeSnapshot => {
    const current = read();
    if (current.vehicleId !== vehicleId) return previous = empty;
    const {state, simulated, connectedAt, fields} = current;
    const sameFields = interest === 'speed'
      ? unchanged(previous.fields.speed, fields.speed)
      : unchanged(previous.fields.batteryPercent, fields.batteryPercent) &&
        unchanged(previous.fields.charging, fields.charging);
    if (sameFields && previous.vehicleId === vehicleId && previous.state === state &&
      previous.simulated === simulated && previous.connectedAt === connectedAt) return previous;
    previous = {
      ...empty, vehicleId, state, simulated, connectedAt,
      fields: interest === 'speed'
        ? {speed: fields.speed}
        : {batteryPercent: fields.batteryPercent, charging: fields.charging},
    };
    return previous;
  };
}
