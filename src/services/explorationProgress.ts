// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import {emptyExplorationProgress,parseExplorationProgress,mergeProgressChange,type ExplorationProgress} from '../core/explorationProgress';

const key='exploration-progress-v1';
const listeners=new Set<()=>void>();
let pending=Promise.resolve();

export async function loadExplorationProgress(){
  const raw=await AsyncStorage.getItem(key);
  if(raw===null)return emptyExplorationProgress();
  const data=JSON.parse(raw);
  const parsed=parseExplorationProgress(data);
  // A read failure, newer schema or unknown award must not be overwritten
  // with the display fallback from an older client.
  if(!parsed.quests||!data||Object.keys(parsed.quests).length!==Object.keys(data.quests??{}).length)
    throw new Error('Could not read explorer progress.');
  return parsed;
}

export async function readExplorationProgress(){
  try{return await loadExplorationProgress();}
  catch{return emptyExplorationProgress();}
}

export function persistExplorationProgress(value:ExplorationProgress){
  pending=pending.catch(()=>{}).then(async()=>{
    const current=await loadExplorationProgress();
    const next=mergeProgressChange(current,value);
    if(!next)return;
    await AsyncStorage.setItem(key,JSON.stringify(next));
    for(const listener of listeners)listener();
  });
  return pending;
}
export function subscribeExplorationProgress(listener:()=>void){
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}
