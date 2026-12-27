import {recordSettingEdits} from '../services/syncSettings';
import {useSyncExternalStore} from 'react';
import {getLocales} from 'expo-localization';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {getLanguageChoice,setLanguageChoice,subscribeLanguage,getLanguage,LanguageChoice,setDeviceLocaleReader,languages} from './core';
setDeviceLocaleReader(()=>getLocales()[0]?.languageTag);
function choose(value:LanguageChoice) {
  setLanguageChoice(value);
  void recordSettingEdits({language:value}).catch(console.warn);
  void AsyncStorage.setItem('ui-language-v1',value).catch(console.warn);
}
let current:Readonly<{choice:LanguageChoice;language:ReturnType<typeof getLanguage>;choose:typeof choose}>|undefined;
// Share the immutable result across all labels. useSyncExternalStore requires
// referential stability between events, including the hydration pass.
function snapshot() {
  const language=getLanguage(),choice=getLanguageChoice();
  if(!current || current.choice!==choice || current.language!==language){
    current={choice,language,choose};
  }
  return current;
}
export function useLanguage(){return useSyncExternalStore(subscribeLanguage,snapshot,snapshot);}
export async function loadLanguage(){try{const value=await AsyncStorage.getItem('ui-language-v1');if(value==='system'||languages.includes(value as never))setLanguageChoice(value as LanguageChoice);}catch{/* System remains the default. */}}
