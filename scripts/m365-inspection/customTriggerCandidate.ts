// SPDX-License-Identifier: AGPL-3.0-only
// Narrow, observation-only decoding for the physically tested trigger records.
export type ObservedTrigger = {targetProfile: 1 | 2 | 3; actions: readonly ['brake'|'throttle','brake'|'throttle','brake'|'throttle']; provenance:'candidate-observed-patterns'};
export function observedThreeActionTrigger(words: readonly number[]): ObservedTrigger | null {
 if(words.length!==4 || Array.from(words).some(w=>!Number.isInteger(w)||w<0||w>0xffff))return null;
 const [first,second,third,fourth]=words;
 if(third!==0||fourth!==0||(second&0xfff0)!==0)return null;
 const profile=first&0xff, codes=[(first>>>8)&15,(first>>>12)&15,second&15];
 if(!((first===0x2101&&(second===1||second===2))||((first===0x1102||first===0x2103||first===0x1201)&&second===2)))return null;
 if(profile!==1&&profile!==2&&profile!==3)return null;
 const actions=codes.map(code=>code===1?'brake':'throttle') as ['brake'|'throttle','brake'|'throttle','brake'|'throttle'];
 return {targetProfile:profile,actions,provenance:'candidate-observed-patterns'};
}
