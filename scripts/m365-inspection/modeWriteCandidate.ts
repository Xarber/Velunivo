// SPDX-License-Identifier: AGPL-3.0-only
// Offline request construction only. No BLE sender or production integration.
// Candidate based on the public Ninebot register protocol; Pro 2 live behavior is unverified.

export type RidingMode = 0 | 1 | 2;

/** Build a standard UART write candidate for 0x75: Drive=0, Eco=1, Sport=2. */
export function buildCandidateRidingModePacket(mode:RidingMode):Uint8Array {
  if(mode!==0&&mode!==1&&mode!==2) throw new Error('Riding mode must be Drive (0), Eco (1), or Sport (2)');
  const body=[4,0x20,0x03,0x75,mode,0];
  const checksum=(body.reduce((sum,value)=>sum+value,0)^0xffff)&0xffff;
  return Uint8Array.from([0x55,0xaa,...body,checksum&0xff,checksum>>>8]);
}
