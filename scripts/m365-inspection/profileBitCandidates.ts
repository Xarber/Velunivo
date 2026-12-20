// SPDX-License-Identifier: AGPL-3.0-only
// Passive candidate analysis only. A matching state pattern is not a mapping.

export type ThreeProfiles<T> = readonly [T,T,T];
export interface ProfileBitCandidate {
  relativeOffset:number;
  bit:number;
  mask:number;
  observed:ThreeProfiles<boolean>;
}

/**
 * Find profile-relative bits whose observed values match a supplied three-profile
 * Boolean pattern. Multiple matches are expected when settings co-vary; callers
 * must correlate one Utility control at a time before assigning semantics.
 */
export function profileBooleanBitCandidates(
  profileWords:ThreeProfiles<readonly number[]>,
  expected:ThreeProfiles<boolean>,
):ProfileBitCandidate[] {
  if (expected.every(value=>value===expected[0])) throw new Error('A constant profile pattern cannot identify a bit');
  if (profileWords.some(words=>words.length!==59 || words.some(word=>!Number.isInteger(word)||word<0||word>0xffff))) {
    throw new Error('Each profile must contain 59 valid 16-bit words');
  }
  const candidates:ProfileBitCandidate[]=[];
  for(let offset=0;offset<59;offset++) for(let bit=0;bit<16;bit++) {
    const observed=profileWords.map(words=>Boolean(words[offset]&(1<<bit))) as unknown as ThreeProfiles<boolean>;
    if(observed.every((value,index)=>value===expected[index])) candidates.push({relativeOffset:offset,bit,mask:1<<bit,observed});
  }
  return candidates;
}
