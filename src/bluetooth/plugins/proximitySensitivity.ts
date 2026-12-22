// SPDX-License-Identifier: AGPL-3.0-only
export const defaultSensitivity=3;
export type Sensitivity=1|2|3|4|5;
export type AirlockSensitivity={lockSensitivity?:Sensitivity;unlockSensitivity?:Sensitivity};

export function sensitivityLevel(value:unknown):Sensitivity {
  return typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=5
    ?value as Sensitivity:defaultSensitivity;
}

// dBm thresholds are relative to the phone and radio. They cannot establish
// a distance. Only the signal cutoffs change. Evidence and dwell times do not.
export function airlockThresholds(settings:AirlockSensitivity={}){
  const leaving=sensitivityLevel(settings.lockSensitivity)-defaultSensitivity;
  const arriving=sensitivityLevel(settings.unlockSensitivity)-defaultSensitivity;
  return {
    far:-88+4*leaving,
    earlyFar:-66+2*leaving,
    steepFar:-77+2*leaving,
    near:-55-2*arriving,
  } as const;
}
export const standardAirlock=airlockThresholds();
