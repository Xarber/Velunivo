// SPDX-License-Identifier: AGPL-3.0-only
// Research-only observed SHFW 3.12.4 version-override word planning.
import {parseRawSHFWBody} from './protocol';
export type VersionOverrideComponent = 'ble' | 'drv' | 'bms';
export type VersionDigits = readonly [number, number, number, number];
const addresses: Record<VersionOverrideComponent, number> = {ble:0xe9, drv:0xea, bms:0xeb};

/** Candidate nibble display interpretation; zero was observed for disabled. */
export function decodeVersionOverride(word:number): {enabled:boolean; digits:VersionDigits} {
 if(!Number.isInteger(word)||word<0||word>0xffff) throw new Error('Expected an unsigned override word');
 return {enabled:word!==0,digits:[(word>>>12)&15,(word>>>8)&15,(word>>>4)&15,word&15]};
}

/** Returns one request only. The caller must read the baseline and verify restoration. */
export function versionOverrideWrite(component:VersionOverrideComponent, digits:VersionDigits | null): Uint8Array {
 if(!Object.hasOwn(addresses,component))throw new Error('Unknown component');
 if(digits!==null && (digits.length!==4 || Array.from(digits).some(n=>!Number.isInteger(n)||n<0||n>15)))throw new Error('Expected four digits from 0 to 15');
 const word=digits===null?0:digits.reduce((v,n)=>(v<<4)|n,0);
 if(digits!==null && word===0)throw new Error('Zero was observed as disabled; zero-version enable is unverified');
 const h=(n:number)=>n.toString(16).padStart(2,'0');
 return parseRawSHFWBody(`20 32 ${h(addresses[component])} ${h(word&255)} ${h(word>>>8)}`);
}
