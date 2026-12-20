// SPDX-License-Identifier: AGPL-3.0-only
// Offline hypotheses only. No transport, wire encoding or credential access.
import {survey, type ConfigBlock} from '../../src/bluetooth/plugins/pro2Diagnostics';

type Profile = 1 | 2 | 3;
export type Trial =
  | {kind:'activeProfile'; value:Profile}
  | {kind:'ridingMode'; value:0|1|2}
  | {kind:'alwaysOnHeadlight'; profile:Profile; value:boolean}
  | {kind:'tailAlwaysOn'; value:boolean}
  | {kind:'normalMinutes'|'lockedMinutes'; value:number};

export interface Observation {
  blocks: Record<string, ConfigBlock>;
  ridingMode: {rawWord:number} | null;
  lightPreference?: {rawWord:number} | null;
}

function integer(value:number, min:number, max:number) {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error('Value outside trial bounds');
  return value;
}

function flag(value:boolean, mask:number, original:number) {
  if (typeof value !== 'boolean') throw new Error('Boolean required');
  return value ? original | mask : original & ~mask;
}

function baseline(snapshot:Observation) {
  const config = survey(snapshot.blocks);
  if (!config || !['3.12.2','3.12.4'].includes(config.versionCandidate)) throw new Error('Unknown or incomplete survey');
  return {
    configuration:[0xfaaf,...config.profiles.flatMap(p=>p.rawWords),...config.globalWords],
    mode:snapshot.ridingMode?.rawWord ?? null,
    tail:snapshot.lightPreference?.rawWord ?? null,
  };
}

export function simulateTrial(snapshot:Observation, trial:Trial) {
  const original = baseline(snapshot);
  const next = {...original,configuration:original.configuration.slice()};
  const v = trial.value;
  switch (trial.kind) {
    case 'activeProfile': next.configuration[178] = integer(trial.value,1,3); break;
    case 'normalMinutes': next.configuration[247] = integer(trial.value,0,30); break;
    case 'lockedMinutes':
      if (integer(trial.value,0,300) % 10) throw new Error('Expected increments of ten minutes');
      next.configuration[248] = trial.value;
      break;
    case 'alwaysOnHeadlight': {
      const index = 22 + 59 * (integer(trial.profile,1,3)-1);
      next.configuration[index] = flag(trial.value,4,original.configuration[index]);
      break;
    }
    case 'ridingMode':
      if (original.mode === null) throw new Error('Missing mode');
      integer(original.mode,0,2);
      next.mode = integer(trial.value,0,2);
      break;
    case 'tailAlwaysOn':
      if (original.tail === null) throw new Error('Missing tail preference');
      next.tail = flag(trial.value,2,integer(original.tail,0,65535));
      break;
    default: throw new Error('Unsupported trial');
  }
  return {provenance:'simulation' as const,kind:trial.kind,value:v,
    matches:(observed:Observation) => JSON.stringify(next) === JSON.stringify(baseline(observed)),
    restored:(observed:Observation) => JSON.stringify(original) === JSON.stringify(baseline(observed))};
}
