// SPDX-License-Identifier: AGPL-3.0-only
// Offline candidate planning only; no BLE sender or automatic recovery.
import {observedThreeActionTrigger} from './customTriggerCandidate';
import {parseRawSHFWBody} from './protocol';
export type TriggerAction = 'brake' | 'throttle' | 'button-single' | 'button-double';
export type TriggerPlanStep = {purpose:string; request:Uint8Array};

/**
 * Construct a candidate three-action record from a known observed baseline.
 * Other combinations are extrapolations and must not be presented as verified.
 */
export function customTriggerCandidatePlan(input:{slot:1|2; original:readonly number[]; target:1|2|3; actions:readonly [TriggerAction,TriggerAction,TriggerAction]}):{steps:TriggerPlanStep[];recovery:TriggerPlanStep[]} {
 const {slot,original,target,actions}=input;
 if((slot!==1&&slot!==2)||!observedThreeActionTrigger(original))throw new Error('A known observed slot and baseline record are required');
 if(![1,2,3].includes(target)||actions.length!==3||Array.from(actions).some(a=>!['brake','throttle','button-single','button-double'].includes(a)))throw new Error('Invalid target or actions');
 const actionCode=(a:TriggerAction)=>({brake:1,throttle:2,'button-single':3,'button-double':4})[a];
 const word0=target | (actionCode(actions[0])<<8) | (actionCode(actions[1])<<12), word1=actionCode(actions[2]);
 const address=0xba+(slot-1)*4, h=(n:number)=>n.toString(16).padStart(2,'0');
 const write=(purpose:string,a:number,value:number):TriggerPlanStep=>({purpose,request:parseRawSHFWBody(`20 32 ${h(a)} ${h(value&255)} ${h(value>>>8)}`)});
 const read=(purpose:string,a:number):TriggerPlanStep=>({purpose,request:parseRawSHFWBody(`20 31 ${h(a)} 02 00`)});
 const pair=(purpose:string,a:number,value:number):TriggerPlanStep[]=>[write(purpose,a,value),read(`Verify ${purpose.toLowerCase()}`,a)];
 return {steps:[...pair('Set target and first actions',address,word0),...pair('Set third action',address+1,word1)],recovery:[...pair('Restore original first word',address,original[0]),...pair('Restore original second word',address+1,original[1])]};
}
