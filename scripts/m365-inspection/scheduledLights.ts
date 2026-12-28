// SPDX-License-Identifier: AGPL-3.0-only
// Offline-only design exercise. The live ride uses the separate sunset rule.
// This module emits assertions over simulated observations, never commands.
import {survey} from '../../src/bluetooth/plugins/pro2Diagnostics';
import {simulateTrial, type Observation} from './controlLab';

export type SimulatedRide = {
  rideId: string;
  confirmed: boolean;
  connected: boolean;
  now: number;
  observedAt: number;
  minuteOfDay: number;
  lightsAlreadyRequested?: boolean;
  observation: Observation;
};
const clockMinute = (value: number) => Number.isInteger(value) && value >= 0 && value < 1440;

export function lightingTrial(startMinute: number, endMinute: number) {
  if (!clockMinute(startMinute) || !clockMinute(endMinute) || startMinute === endMinute)
    throw Error('A non-empty local schedule is required');
  const handled = new Set<string>();
  return (event: SimulatedRide) => {
    const {minuteOfDay: m, rideId, observation} = event;
    const age = event.now - event.observedAt;
    if (
      !rideId.trim() ||
      handled.has(rideId) ||
      !event.confirmed ||
      !event.connected ||
      !Number.isFinite(age) ||
      age < 0 ||
      age > 5000 ||
      !clockMinute(m)
    )
      return;
    if (event.lightsAlreadyRequested) {
      handled.add(rideId);
      return;
    }
    if (!(startMinute < endMinute ? m >= startMinute && m < endMinute : m >= startMinute || m < endMinute))
      return;
    const scan = survey(observation.blocks);
    if (
      !scan ||
      scan.versionCandidate !== '3.12.4' ||
      !observation.ridingMode ||
      !observation.lightPreference
    )
      return;
    const active = scan.profiles[scan.activeProfile - 1];
    handled.add(rideId);
    if (active.alwaysOnHeadlight) return;
    const profile = scan.activeProfile as 1 | 2 | 3;
    const check = simulateTrial(observation, {kind: 'alwaysOnHeadlight', profile, value: true});
    return {
      provenance: 'simulation' as const,
      profile,
      holdMs: 1500,
      enabled: check.matches,
      restored: check.restored,
    };
  };
}
