// SPDX-License-Identifier: AGPL-3.0-only
import {percentile} from '../../core/advancedTelemetry';
import {usableMovementFix} from '../../core/movement';
import type {Fix} from '../../core/types';
import type {Reading} from '../types';
import {validDiameter} from './pro2ShfwLayout';

export const REQUIRED_PAIRS = 24;
const capacity = 120;
interface Observation {gps:number; dash:number; time:number; sampled:number; heading?:number}
export interface WheelEvidence {diameter:number; ratios:number[]}
export function readEvidence(raw:string|null): WheelEvidence|undefined {
  try {
    const v = JSON.parse(raw||'null');
    if (v && validDiameter(v.diameter) && Array.isArray(v.ratios) && v.ratios.length <= capacity &&
        v.ratios.every((x:unknown)=>typeof x==='number' && x>=.7 && x<=1.3)) {
      return {diameter:v.diameter, ratios:v.ratios};
    }
  } catch { /* Invalid evidence cannot produce a recommendation. */ }
}

export function wheelSuggestion({diameter,ratios}:WheelEvidence) {
  if (!validDiameter(diameter) || ratios.length < REQUIRED_PAIRS) return;
  const ratio = percentile(ratios,.5)!;
  // A wide distribution or a material second cluster usually means the two
  // devices disagreed about motion. Never turn that into a configuration.
  const deviation = percentile(ratios.map(n=>Math.abs(n-ratio)),.8)!;
  if (!Number.isFinite(deviation) || deviation > .035 || ratio<.7 || ratio>1.3) return;
  const inches = Math.round(diameter*ratio*10)/10;
  return validDiameter(inches) ? inches : undefined;
}

/** One instance per live association and ride. No coordinates or raw speed history persisted. */
export class WheelSampler {
  private previous?: Observation;
  private stable = 0;
  private pairedAt = 0;
  private sampledAt = 0;

  accept(fix:Fix, reading:Reading|undefined, baseline:WheelEvidence, now=Date.now()): WheelEvidence|undefined {
    const gps=fix.speedSource==='gps' ? fix.speed : fix.rawSpeed;
    if (!reading || reading.source!=='vehicle' || reading.unit!=='m/s' ||
        typeof reading.value!=='number' || !Number.isFinite(reading.value) ||
        typeof gps!=='number' || !Number.isFinite(gps) || gps<10/3.6 || gps>25 ||
        !usableMovementFix(fix) || fix.accuracy>10 || !Number.isFinite(reading.timestamp) ||
        reading.value<2 || reading.value>25 || !validDiameter(baseline.diameter) ||
        Math.abs(fix.timestamp-reading.timestamp)>1000 || now-fix.timestamp>2500 || now-reading.timestamp>2500 ||
        now<fix.timestamp-250 || now<reading.timestamp-250) {
      this.previous=undefined;
      this.stable=0;
      return;
    }
    const ratio = gps / reading.value;
    if (ratio<.7 || ratio>1.3) { this.previous=undefined; this.stable=0; return; }
    const prev = this.previous;
    if (prev && (fix.timestamp<=prev.time || reading.timestamp<=prev.sampled)) return;
    this.previous = {gps,dash:reading.value,time:fix.timestamp,sampled:reading.timestamp,heading:fix.heading};
    const seconds = prev ? (fix.timestamp-prev.time)/1000 : 0;
    if (!prev || seconds>4 || Math.abs(gps-prev.gps)>.45*seconds ||
        Math.abs(reading.value-prev.dash)>.45*seconds ||
        (prev.heading!==undefined && fix.heading!==undefined &&
         Math.abs((fix.heading-prev.heading+540)%360-180)>15)) {
      this.stable = 0;
      return;
    }
    this.stable += seconds;
    if (this.stable<2 || fix.timestamp-this.pairedAt<1000 || reading.timestamp<=this.sampledAt) return;
    this.pairedAt=fix.timestamp;
    this.sampledAt=reading.timestamp;
    return {diameter:baseline.diameter,ratios:[...baseline.ratios.slice(1-capacity),ratio]};
  }
}
