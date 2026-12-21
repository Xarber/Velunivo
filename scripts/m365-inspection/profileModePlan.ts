// SPDX-License-Identifier: AGPL-3.0-only
// Research-only planning: no transport, no automatic writes or recovery.
import {parseRawSHFWBody} from './protocol';

export type ProfileMode = 0 | 1 | 2;
export type ProfileNumber = 1 | 2 | 3;
export type ProfileModeStep = {purpose: string; request: Uint8Array};

/**
 * Construct the observed profile-entry experiment. The caller must independently
 * read and save the active profile and exact entry word first, check every reply,
 * and retain a recovery journal before sending anything. This transiently enters
 * another profile and changes one entry word. It is not a direct mode command.
 */
export function profileModeExperimentPlan(input: {
  originalProfile: ProfileNumber;
  alternateProfile: ProfileNumber;
  originalEntryWord: number;
  targetMode: ProfileMode;
}): {steps: ProfileModeStep[]; recovery: ProfileModeStep[]} {
  const {originalProfile, alternateProfile, originalEntryWord, targetMode} = input;
  if (![1,2,3].includes(originalProfile) || ![1,2,3].includes(alternateProfile) || originalProfile===alternateProfile) throw new Error('Two different valid profiles are required');
  if (![0,1,2].includes(targetMode)) throw new Error('Target must be Drive, Eco or Sports');
  if (!Number.isInteger(originalEntryWord) || originalEntryWord<0 || originalEntryWord>0xffff || (originalEntryWord & 255)>3) throw new Error('An observed valid entry word is required');
  const entryAddress = [1,60,119][originalProfile-1] + 26;
  const targetWord = (originalEntryWord & 0xff00) | targetMode;
  const word = (purpose:string, address:number, value:number): ProfileModeStep => ({purpose, request: parseRawSHFWBody(`20 32 ${address.toString(16).padStart(2,'0')} ${(value & 255).toString(16).padStart(2,'0')} ${(value >>> 8).toString(16).padStart(2,'0')}`)});
  const read = (purpose:string, address:number): ProfileModeStep => ({purpose, request: parseRawSHFWBody(`20 31 ${address.toString(16).padStart(2,'0')} 02 00`)});
  const profileAddress=0xb2;
  return {
    steps: [word('Select alternate profile',profileAddress,alternateProfile),read('Verify alternate profile',profileAddress),word('Set temporary entry mode',entryAddress,targetWord),read('Verify temporary entry word',entryAddress),word('Re-enter original profile',profileAddress,originalProfile),read('Verify original profile',profileAddress),word('Restore entry word',entryAddress,originalEntryWord),read('Verify restored entry word',entryAddress)],
    recovery: [word('Restore entry word',entryAddress,originalEntryWord),read('Verify restored entry word',entryAddress),word('Restore original profile',profileAddress,originalProfile),read('Verify original profile',profileAddress)],
  };
}
