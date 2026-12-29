import VehicleTrackingWorker from '../components/VehicleTrackingWorker';
import AccountSyncWorker from '../components/AccountSyncWorker';
import WebEntryGate from '../components/WebEntryGate';
import AutomaticRideRecorder from '../components/AutomaticRideRecorder';
import RuntimeScreenDiagnostics from '../components/RuntimeScreenDiagnostics';
import {PluginProvider} from '../plugins/PluginProvider';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import KeyboardPage from '../components/KeyboardPage';
import CosmeticThemeProvider from '../components/CosmeticThemeProvider';
import {GroupProvider} from '../groups/GroupProvider';
import PairedDeviceSync from '../components/PairedDeviceSync';
import AppIntroduction from '../components/AppIntroduction';
import ScratchRecap from '../components/ScratchRecap';
import {subscribeDataChange} from '../services/dataChange';
import ShortRideNotice from '../components/ShortRideNotice';
import React,{useEffect,useState} from 'react';
import {useLanguage,loadLanguage} from '../i18n/react';
import {notifySystemLanguage} from '../i18n/core';
import {BluetoothProvider} from '../bluetooth/react';
import BatteryUsagePrompt from '../components/BatteryUsagePrompt';
import PwaLifecycle from '../components/PwaLifecycle';
import { Platform,AppState } from 'react-native';
import WebMotion from '../components/WebMotion';
import { Stack } from 'expo-router';
import MapShareInbox from '../components/MapShareInbox';
import { StatusBar } from 'expo-status-bar';
import { StoreProvider } from '../services/store';
import { usePalette } from '../components/ui';
export default function Layout(){return <WebEntryGate><AppLayout/></WebEntryGate>;}
function AppLayout() {
  const [dataEpoch,setDataEpoch]=useState(0);
  useEffect(()=>subscribeDataChange(()=>setDataEpoch(v=>v+1)),[]);
  const p=usePalette();
  const {language}=useLanguage();
  useEffect(()=>{
    // Web restores language at the public entry boundary. Only native apps
    // need to request it here, after the providers have mounted.
    if(Platform.OS!=='web')void loadLanguage();
    const state=AppState.addEventListener('change',next=>{
      if(next==='active')void notifySystemLanguage();
    });
    if(Platform.OS==='web'){
      window.addEventListener('languagechange',notifySystemLanguage);
      window.addEventListener('online',notifySystemLanguage);
    }
    return ()=>{
      state.remove();
      if(Platform.OS==='web'){
        window.removeEventListener('languagechange',notifySystemLanguage);
        window.removeEventListener('online',notifySystemLanguage);
      }
    };
  },[]);
  useEffect(()=>{
    if(Platform.OS==='web')document.documentElement.lang=language;
  },[language]);
  return <GestureHandlerRootView style={{flex:1}}><PairedDeviceSync/><AccountSyncWorker/><StoreProvider key={dataEpoch}><PluginProvider><CosmeticThemeProvider><BluetoothProvider><VehicleTrackingWorker/><GroupProvider><RuntimeScreenDiagnostics/><MapShareInbox/><AppIntroduction><ScratchRecap/><BatteryUsagePrompt /><ShortRideNotice /><PwaLifecycle /><WebMotion /><StatusBar style={p.dark ? 'light' : 'dark'} /><KeyboardPage><Stack screenOptions={{headerShown:false}}><Stack.Screen name="(tabs)"/><Stack.Screen name="share"/></Stack></KeyboardPage></AppIntroduction><AutomaticRideRecorder/></GroupProvider></BluetoothProvider></CosmeticThemeProvider></PluginProvider></StoreProvider></GestureHandlerRootView>;
}
