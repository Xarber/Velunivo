// SPDX-License-Identifier: AGPL-3.0-only
// This is an optional foreground inspection, not part of the controller poll.
// Only the battery controller and the four reads below are reachable by the UI.
import {batteryReads, cellSummary, decodeBattery} from './pro2Diagnostics';

export const batterySnapshotAge = 60_000;
const observedFirmware = 0x0126;
type Capture<T> = {at: number; value: T};
export type BatteryDetails = {
  spec: Capture<{firmware: string; designMAh: number; fullMAh: number}>;
  remaining?: Capture<number>;
  usage?: Capture<{cycles: number; chargingSessions: number}>;
  cells?: Capture<NonNullable<ReturnType<typeof cellSummary>>>;
};
export type InspectionResult =
  | {status: 'unsupported' | 'cancelled'}
  | {status: 'unavailable'; snapshot?: BatteryDetails}
  | {status: 'complete' | 'partial'; snapshot: BatteryDetails};
type Group = 'specification' | 'pack' | 'usage' | 'cells';
type Read = (target: 0x22, register: number, size: number, active: () => boolean) => Promise<Uint8Array>;
export type InspectBattery = (options: {
  active: () => boolean;
  progress: (fraction: number) => void;
  previous?: BatteryDetails;
}) => Promise<InspectionResult>;

/** Compare individual capture times. Failed groups retain their earlier
 * timestamp and must not be presented as part of a new measurement. */
export function batteryCaptureIsOld(at: number, connected: boolean, now: number) {
  return !connected || !Number.isFinite(at) || at > now || now - at >= batterySnapshotAge;
}

export function createBatteryInspection(
  read: Read,
  connected: () => boolean,
  now = Date.now
): InspectBattery {
  let busy = false;
  return async ({active, progress, previous}) => {
    const allowed = () => connected() && active();
    if (busy || !allowed()) return {status: 'cancelled'};
    busy = true;
    let completed = 0;
    async function capture(group: Group) {
      const [register, size] = batteryReads[group];
      const start = now();
      if (!allowed()) return null;
      try {
        const bytes = await read(0x22, register, size, allowed);
        const at = now();
        if (
          !allowed() ||
          !Number.isFinite(at) ||
          !Number.isFinite(start) ||
          at < start ||
          at - start > 6000
        )
          return null;
        const value = decodeBattery(group, bytes);
        return value ? {at, value} : null;
      } catch {
        return null;
      } finally {
        if (allowed()) progress(++completed / 4);
      }
    }
    try {
      const spec = await capture('specification');
      if (!allowed()) return {status: 'cancelled'};
      if (!spec || !('firmwareWord' in spec.value)) return {status: 'unavailable', snapshot: previous};
      const {firmwareWord, designMAh, fullMAh} = spec.value;
      if (firmwareWord !== observedFirmware) return {status: 'unsupported'};
      if (!designMAh || !fullMAh) return {status: 'unavailable', snapshot: previous};
      const samePack =
        previous?.spec.value.designMAh === designMAh && previous.spec.value.fullMAh === fullMAh;
      const result: BatteryDetails = {
        ...(samePack ? previous : {}),
        spec: {
          at: spec.at,
          value: {firmware: '0x' + firmwareWord.toString(16).padStart(4, '0'), designMAh, fullMAh},
        },
      };
      let updated = 1;
      const pack = await capture('pack');
      if (pack && 'remainingEstimateMAh' in pack.value) {
        const value = pack.value.remainingEstimateMAh;
        if (
          typeof value === 'number' &&
          // A full pack may report slightly more mAh than its nominal full
          // word. Preserve the observed value, but only within one percentage
          // point at full charge. This number never adjusts the display SOC.
          (value <= fullMAh || (pack.value.percent === 100 && value * 100 <= fullMAh * 101)) &&
          pack.value.percent !== null &&
          pack.value.voltageV !== null &&
          pack.value.voltageV <= 55
        ) {
          result.remaining = {at: pack.at, value};
          updated++;
        }
      }
      const cells = await capture('cells');
      if (
        cells &&
        'groups' in cells.value &&
        cells.value.groups?.every((g) => g.mV >= 1000 && g.mV <= 5500)
      ) {
        result.cells = {at: cells.at, value: cells.value};
        updated++;
      }
      const usage = await capture('usage');
      if (usage && 'cycles' in usage.value) {
        const {cycles, chargingSessions} = usage.value;
        if (typeof cycles === 'number' && typeof chargingSessions === 'number') {
          result.usage = {at: usage.at, value: {cycles, chargingSessions}};
          updated++;
        }
      }
      if (!allowed()) return {status: 'cancelled'};
      return {status: updated === 4 ? 'complete' : 'partial', snapshot: result};
    } finally {
      busy = false;
    }
  };
}
