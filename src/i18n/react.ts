import {recordSettingEdits} from '../services/syncSettings';
import {useSyncExternalStore} from 'react';
import {getLocales} from 'expo-localization';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {getLanguageChoice,setLanguageChoice,subscribeLanguage,getLanguage,LanguageChoice,setDeviceLocaleReader,languageStatus,languages} from './core';
setDeviceLocaleReader(()=>getLocales()[0]?.languageTag);
let edit=0;
function choose(value:LanguageChoice) {
  edit++;
  void setLanguageChoice(value);
  void recordSettingEdits({language:value}).catch(console.warn);
  void AsyncStorage.setItem('ui-language-v1',value).catch(console.warn);
}
let current:Readonly<{choice:LanguageChoice;status:ReturnType<typeof languageStatus>;language:ReturnType<typeof getLanguage>;choose:typeof choose}>|undefined;
// Share the immutable result across all labels. useSyncExternalStore requires
// referential stability between events, including the hydration pass.
function snapshot() {
  const language=getLanguage(),choice=getLanguageChoice(),status=languageStatus();
  if(!current || current.choice!==choice || current.language!==language || current.status!==status){
    current={choice,language,choose,status};
  }
  return current;
}
export function useLanguage(){return useSyncExternalStore(subscribeLanguage,snapshot,snapshot);}
export async function loadLanguage(){
  const initial=edit;
  let value:string|null=null;
  try{value=await AsyncStorage.getItem('ui-language-v1');}catch{/* Preserve the current language. */}
  if(initial!==edit)return;
  await setLanguageChoice(value==='system'||languages.includes(value as never)?value as LanguageChoice:getLanguageChoice());
}
