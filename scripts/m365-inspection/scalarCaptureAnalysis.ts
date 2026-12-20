// SPDX-License-Identifier: AGPL-3.0-only
// Offline comparison of owner-supplied authenticated captures. Never sends BLE traffic.
import type {ConfigBlock} from '../../src/bluetooth/plugins/pro2Diagnostics';
import {ScalarObservation, scalarWordCandidates} from './scalarCandidates';

export interface ScalarCapture {
  provenance?: unknown;
  firmwareBytes?: unknown;
  speedMetresPerSecond?: unknown;
  blocks?: Record<string, ConfigBlock>;
}

function readWindow(capture:ScalarCapture, startWord:number, wordCount:number):number[] {
  if (capture.provenance!=='authenticated-vehicle-response' || !Array.isArray(capture.firmwareBytes) ||
      capture.firmwareBytes.length===0 || capture.firmwareBytes.some(byte=>!Number.isInteger(byte)||byte<0||byte>255) ||
      typeof capture.speedMetresPerSecond!=='number' || !Number.isFinite(capture.speedMetresPerSecond) ||
      capture.speedMetresPerSecond<0 || capture.speedMetresPerSecond>0.15 || !capture.blocks || typeof capture.blocks!=='object') {
    throw new Error('Expected an authenticated stationary vehicle capture');
  }
  if (!Number.isInteger(startWord)||startWord<0||!Number.isInteger(wordCount)||wordCount<1||startWord+wordCount>256) {
    throw new Error('Word window is outside the 256-word SHFW range');
  }
  const words:(number|undefined)[]=Array(wordCount).fill(undefined);
  for(const block of Object.values(capture.blocks)) {
    if(!block||!Number.isInteger(block.register)||block.register<0||block.register>255||!Array.isArray(block.bytes)||
        block.bytes.length===0||block.bytes.length%2||block.register+block.bytes.length/2>256||
        block.bytes.some(byte=>!Number.isInteger(byte)||byte<0||byte>255)) throw new Error('Capture contains an invalid configuration block');
    for(let i=0;i<block.bytes.length;i+=2) {
      const address=block.register+i/2;
      if(address<startWord||address>=startWord+wordCount) continue;
      const value=block.bytes[i]|(block.bytes[i+1]<<8), index=address-startWord;
      if(words[index]!==undefined&&words[index]!==value) throw new Error(`Overlapping reads disagree at word ${address}`);
      words[index]=value;
    }
  }
  if(words.some(value=>value===undefined)) throw new Error('Capture does not cover the complete requested word window');
  return words as number[];
}

/** Match Utility values only across complete same-firmware stationary captures. */
export function scalarCandidatesFromCaptures(
  observations:readonly {capture:ScalarCapture;value:number}[],
  startWord:number,
  wordCount:number,
  multipliers:readonly number[]=[1,10,100,1000],
) {
  if(observations.length<2) throw new Error('At least two captures are required');
  const identity=JSON.stringify(observations[0].capture.firmwareBytes);
  const scalarObservations:ScalarObservation[]=observations.map(({capture,value})=>{
    if(JSON.stringify(capture.firmwareBytes)!==identity) throw new Error('Firmware identity differs between captures');
    return {words:readWindow(capture,startWord,wordCount),value};
  });
  return scalarWordCandidates(scalarObservations,multipliers);
}
