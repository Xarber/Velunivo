// SPDX-License-Identifier: AGPL-3.0-only
// Narrow decoding for physically observed records and one separate SHUT comparison.
export type TriggerActionCandidate = 'brake' | 'throttle' | 'button-single' | 'button-double';
export type ObservedTrigger = {targetProfile: 1 | 2 | 3; actions: readonly [TriggerActionCandidate,TriggerActionCandidate,TriggerActionCandidate]; provenance:'candidate-observed-patterns' | 'candidate-shut-comparison'};
export function observedThreeActionTrigger(words: readonly number[]): ObservedTrigger | null {
 if(words.length!==4 || Array.from(words).some(w=>!Number.isInteger(w)||w<0||w>0xffff))return null;
 const [first,second,third,fourth]=words;
 if(third!==0||fourth!==0||(second&0xfff0)!==0)return null;
 const profile=first&0xff, codes=[(first>>>8)&15,(first>>>12)&15,second&15];
 if(!((first===0x2101&&(second===1||second===2||second===3))||((first===0x1102||first===0x2103||first===0x1201)&&second===2)||((first===0x4301||first===0x4303)&&second===1)))return null;
 if(profile!==1&&profile!==2&&profile!==3)return null;
 const names: Record<number,TriggerActionCandidate>={1:'brake',2:'throttle',3:'button-single',4:'button-double'};
 const actions=codes.map(code=>names[code]) as [TriggerActionCandidate,TriggerActionCandidate,TriggerActionCandidate];
 return {targetProfile:profile,actions,provenance:first===0x4303?'candidate-shut-comparison':'candidate-observed-patterns'};
}
