import {FormViewport,phoneForm} from './KeyboardPage';
import AccountSync from './AccountSync';
import {WeatherPreference} from './RideWeather';
import IdeasPanel from '../developer/ideas/IdeasPanel';
import AutomaticRecordingSettings from './AutomaticRecordingSettings';
import PluginSettings from '../plugins/PluginSettings';
import {pluginStore,usePlugins} from '../plugins/store';
import TelemetryAnalyticsSettings from './TelemetryAnalyticsSettings';
import RewardTesting from './RewardTesting';
import StorageSettings from './StorageSettings';
import {exportDiagnostics} from '../services/diagnostics';
import SettingsAnchor,{SettingsAnchorContext} from './SettingsAnchor';
import SettingsDirectory from './SettingsDirectory';
import {ActionRow,ChoiceGroup,RowGroup} from './InsetRows';
import {useReducedMotion} from './WebMotion';
import BatteryPlanningSettings from './BatteryPlanningSettings';
import NativeUpdateBanner from './NativeUpdateBanner';
import ScratchSettings from './ScratchSettings';
import PrivacyDetails from './PrivacyDetails';
import GroupProfileSettings from './GroupProfileSettings';
import { goBack } from '../services/navigation';
import {ExtendedRangeSetting} from './StationaryControls';
import DeveloperTools from './DeveloperTools';
import {clearAppData} from '../services/clearAppData';
import {showIntroduction} from '../services/introduction';
import {t,languages,languageNames} from '../i18n/core';
import Text from './LocalizedText';
import {useLanguage} from '../i18n/react';
import VoiceSettings from './VoiceSettings';
import InfoButton from './InfoButton';
import SpeedDisplaySettings from './SpeedDisplaySettings';
import BluetoothSettings from './BluetoothSettings';
import React, {useState,useRef,useEffect,useCallback} from 'react';
import {View, ScrollView, Switch, Pressable, Platform, Linking} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {router,useFocusEffect,useLocalSearchParams} from 'expo-router';
import {APP_VERSION,APP_COMMIT} from '../core/appVersion';
import Ionicons from '@expo/vector-icons/Ionicons';
import {useStore} from '../services/store';
import {setMapKey,hasMapKey} from '../services/mapSettings';
import {versionTap} from '../core/developerGate';
import {settingOptions,settingsGroups} from '../core/settingsGroups';
import {Button,Field,IconButton,styles,usePalette} from './ui';
import ActivityDiagnostics from './ActivityDiagnostics';
import PwaInstallBanner from './PwaInstallBanner';
export default function SettingsScreen({section}:{section?:string}) {
  const plugins=usePlugins(),showPlugins=plugins.installed.some(p=>!p.bundled)||(plugins.showMenu);
  const {setting}=useLocalSearchParams<{setting?:string}>(),scroll=useRef<ScrollView>(null),content=useRef<View>(null),targetNodes=useRef(new Map<string,View>());
  const p=usePalette(),{navigationOptions:n,updateNavigationOptions,vehicleLocked}=useStore();
  const [revealed,setRevealed]=useState(false),taps=useRef<number[]>([]),[mapKey,setKey]=useState(''),[mapStatus,setMapStatus]=useState('');
  useFocusEffect(useCallback(()=>()=>{setRevealed(false);taps.current=[];},[]));
  useEffect(()=>{if(!revealed)return;const timer=setTimeout(()=>{setRevealed(false);taps.current=[];},30000);return()=>clearTimeout(timer);},[revealed]);
  const [clearConfirm,setClearConfirm]=useState(false),[clearing,setClearing]=useState(false);
  const language=useLanguage();
  const group=settingsGroups.find(g=>g.id===section),developer=!!section?.startsWith('developer') && n.developerMode;
  const devTitles:Record<string,string>={'developer-ideas':'Ideas','developer-rewards':'Reward previews','developer':'Developer Options','developer-simulation':'Ride simulation','developer-telemetry':'Developer telemetry','developer-activities':'Live Activity tests','developer-records':'Recorded ride diagnostics','developer-analytics':'Developer analytics','developer-storage':'Storage & reset','developer-logs':'Debug Logs'};
  const options=[...settingOptions.map(option=>option.key==='liveActivities'&&Platform.OS==='android'?{...option,title:'Live Updates'}:option),{key:'askBatteryUsage',title:'Ask for battery usage',icon:'battery-half-outline',detail:'After a saved GPS ride, ask how many percentage points of vehicle battery were used. Optional; skip if you charged en route. Three reports of at least 500 m and 1% used refine that vehicle’s future estimates.'}] as const;
  const card=(children:React.ReactNode,id?:string)=>{const body=<View style={[styles.card,{backgroundColor:p.card}]}>{children}</View>;return id?<SettingsAnchor id={id}>{body}</SettingsAnchor>:body;};
  const reduced=useReducedMotion();
  const positioned=useRef<View|null>(null);
  const revealSearch=useCallback((fieldTop?:number)=>{
    // Include the outer scroll content padding and leave 6pt for focus.
    scroll.current?.scrollTo({y:fieldTop===undefined?0:Math.max(0,fieldTop+24-6),animated:false});
  },[]);
  const report=useCallback((id:string,node:View|null)=>{
    if(!node)return;
    targetNodes.current.set(id,node);
    if(id!==setting || positioned.current===node || !content.current)return;
    node.measureLayout(content.current,(_x,y)=>{
      if(positioned.current===node || !scroll.current || targetNodes.current.get(id)!==node)return;
      positioned.current=node;
      scroll.current.scrollTo({y:Math.max(0,y-20),animated:!reduced});
    },()=>{});
  },[setting,reduced]);
  useEffect(()=>{
    if(!setting)return;
    // Layout can precede the scroll view ref during a cold deep link.
    const timer=setTimeout(()=>{const node=targetNodes.current.get(setting);if(node)report(setting,node);},250);
    return ()=>{clearTimeout(timer);positioned.current=null;};
  },[setting,section,report]);
  return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}><FormViewport><ScrollView {...phoneForm} ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:24,gap:20,width:'100%',maxWidth:700,alignSelf:'center',paddingBottom:36}}><SettingsAnchorContext.Provider value={report}><View ref={content} collapsable={false} style={{gap:20}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:14}}>{section && <IconButton label={t("Back to Settings")} icon="chevron-back" onPress={()=>goBack('/settings')} />}<Text style={[styles.title,{color:p.text,flex:1}]}>{group?.title || (section==='plugins'&&showPlugins?'Plugins':developer?devTitles[section!]||'Developer Options':section?'Settings options':'Settings')}</Text></View>
    {!section && <SettingsDirectory showPlugins={showPlugins} overview={<AccountSync mode="entry"/>}
      onSearchStart={revealSearch}>
    <PwaInstallBanner /><NativeUpdateBanner/>
    <Pressable accessibilityRole="button" accessibilityLabel={t("App version")} onPress={()=>{const next=versionTap(taps.current,Date.now());taps.current=next.taps;if(next.revealed)setRevealed(true);}} style={{alignItems:'center',padding:18,...(Platform.OS==='web'?{cursor:'auto' as const}:{})}}><Text style={{color:p.muted}}>Velunivo {APP_VERSION}</Text></Pressable>
    {revealed && card(<><View style={{flexDirection:'row',alignItems:'center',gap:12}}><View style={{flex:1}}><Text style={{color:p.text,fontWeight:'700'}}>Developer Mode</Text><Text style={{color:p.muted,fontSize:12}}>Show simulation and full sensor JSON export.</Text></View><Switch accessibilityLabel={t("Developer Mode")} value={n.developerMode} onValueChange={developerMode=>updateNavigationOptions({developerMode})} /></View>{n.developerMode && <Button title={t("Developer Options")} icon="code-slash-outline" secondary onPress={()=>router.push('/settings/developer')} />}</>)}
    </SettingsDirectory>}
    {(section==='bluetooth'||section==='navigation'||section==='recording')&&<SpeedDisplaySettings/>}
    {section==='recording'&&card(<AutomaticRecordingSettings/>)}
    {group && group.keys.length>0 && card(options.filter(option=>(group.keys as readonly string[]).includes(option.key)).map(option=><SettingsAnchor key={option.key} id={option.key}><View style={{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:6}}><Ionicons name={option.icon} size={22} color={p.accent} /><View style={{flex:1,gap:4}}><View style={{flexDirection:'row',alignItems:'center'}}><Text style={{color:p.text,fontWeight:'700',flex:1}}>{option.title}</Text>{(['backgroundNavigation','liveActivities','transit','recordRides','downloadedMaps','askBatteryUsage'] as readonly string[]).includes(option.key) && <InfoButton title={t(option.title)}>{option.detail}</InfoButton>}</View>{!(['backgroundNavigation','liveActivities','transit','recordRides','downloadedMaps','askBatteryUsage'] as readonly string[]).includes(option.key) && <Text style={{color:p.muted,lineHeight:20,fontSize:13}}>{option.detail}</Text>}</View><Switch disabled={option.key==='backgroundNavigation' && (vehicleLocked || Platform.OS==='web')} accessibilityLabel={t(option.title)} value={n[option.key]} onValueChange={value=>updateNavigationOptions({[option.key]:value})} trackColor={{true:p.accent}} /></View></SettingsAnchor>))}
    {section==='navigation' && <SettingsAnchor id="view">{card(<><Text style={{color:p.text,fontSize:18,fontWeight:'700'}}>Navigation view</Text><Button title={t(n.tilted?'3D perspective on':'2D flat map')} icon="layers-outline" secondary onPress={()=>updateNavigationOptions({tilted:!n.tilted})} /><Button title={t(n.compass?'Use device compass when available':'Use travel direction')} icon="compass-outline" secondary onPress={()=>updateNavigationOptions({compass:!n.compass})} /><Text style={{color:p.muted}}>Web follows GPS course or route direction. Device compass needs a native build and good calibration.</Text></>)}</SettingsAnchor>}
    {section==='general' && <SettingsAnchor id="units">
      <ChoiceGroup title="Distance & speed units" footer="Applies throughout the app. Vehicle range and speed inputs follow these units too.">
        <ActionRow title="Kilometres · km/h" checked={n.unit==='km'} onPress={()=>updateNavigationOptions({unit:'km'})}/>
        <ActionRow separated title="Miles · mph" checked={n.unit==='mi'} onPress={()=>updateNavigationOptions({unit:'mi'})}/>
      </ChoiceGroup>
    </SettingsAnchor>}
    {section==='maps' && <SettingsAnchor id="downloads">{card(<><View style={{flexDirection:'row',alignItems:'center',gap:12}}><Text style={{color:p.text,fontSize:18,fontWeight:'700',flex:1}}>Download maps setup</Text><InfoButton title={t("Download maps setup")}>Stadia Maps supports mobile offline caching with an active account and key. Its free plan may suit personal use; account terms apply. Cached maps are limited to 100 MB per device. Online maps stay key-free. Download a road network separately in Library for offline route calculation.</InfoButton></View><Button title={t("Manage downloaded maps")} icon="download-outline" secondary onPress={()=>router.push('/offline/maps')} /><Button title={t("Get a Stadia Maps key")} icon="globe-outline" secondary onPress={()=>void Linking.openURL('https://stadiamaps.com/').catch(()=>setMapStatus('Could not open provider website.'))} /><Field label={t("Stadia Maps API key")} secureTextEntry autoCapitalize="none" value={mapKey} onChangeText={setKey} placeholder={t(hasMapKey()?'Key saved on device':'Paste your account key')} editable={Platform.OS!=='web'} /><Button title={t("Save map key")} icon="key-outline" disabled={Platform.OS==='web' || !mapKey.trim()} onPress={()=>void setMapKey(mapKey).then(()=>{setKey('');setMapStatus('Key saved. Download your selected route region from Library → Downloaded Maps.');}).catch(e=>setMapStatus(e.message))} />{hasMapKey() && <Button title={t("Remove map key")} icon="close" secondary onPress={()=>void setMapKey('').then(()=>setMapStatus('Key removed. Existing regions are kept.'))} />}<Text style={{color:p.muted}}>{mapStatus || (Platform.OS==='web'?'Set up downloads on iPhone or Android.':'The key is kept in device secure storage.')}</Text></>)}</SettingsAnchor>}
    {section==='privacy' && card(<WeatherPreference/>,'rideWeather')}
    {section==='privacy' && <SettingsAnchor id="privacy"> <>{card(<><Text style={{color:p.text,fontSize:18,fontWeight:'700'}}>Your ride data</Text><Text style={{color:p.muted,lineHeight:22}}>Recorded GPS, sensor readings and battery feedback stay on your device until you share them. Manage exports and deletion in Library → Recorded Rides. Battery feedback is used only for the same vehicle, and never reads your phone’s battery.</Text><Text style={{color:p.muted,lineHeight:22}}>Address search and route planning use Photon and Valhalla public services unless a GraphHopper server key is configured. Searches and endpoints are sent to these providers. Imported GPX stays on your device unless you explicitly plan a new route from its endpoints. Scheduled ETA never predicts traffic.</Text><Button title={t("Recorded Rides")} icon="recording-outline" secondary onPress={()=>router.push('/offline/rides')} /></>)}<PrivacyDetails/></></SettingsAnchor>}
    {section==='general' && <SettingsAnchor id="language">
      <ChoiceGroup title="App language" footer={language.status==='failed'?'Language unavailable. Tap the language to retry.':language.status==='loading'?'Loading language…':'Follow your device language.'}>
        {(['system',...languages] as const).map((value,index)=>
          <ActionRow key={value} separated={index>0} title={value==='system'?'System':languageNames[value]}
            checked={language.choice===value} onPress={()=>language.choose(value)}/>)}
      </ChoiceGroup>
    </SettingsAnchor>}
    {section==='navigation' && <SettingsAnchor id="voices"> <VoiceSettings /></SettingsAnchor>}
    {section==='general'&& <SettingsAnchor id="help">
      <RowGroup>
        <ActionRow title="Show welcome tour" icon="sparkles-outline" onPress={()=>showIntroduction('welcome')}/>
        <ActionRow separated title="What’s new" icon="gift-outline" onPress={()=>router.push('/settings/whats-new')}/>
        <ActionRow separated title="Data transfer" icon="swap-horizontal-outline" disabled={vehicleLocked} onPress={()=>router.push('/settings/data')}/>
        <ActionRow separated title="Open source" icon="code-slash-outline" onPress={()=>router.push('/settings/open-source')}/>
      </RowGroup>
    </SettingsAnchor>}
    {section==='recording'&& <SettingsAnchor id="battery"><BatteryPlanningSettings/></SettingsAnchor>}
    {section==='group-riding'&& <SettingsAnchor id="profile"><GroupProfileSettings/></SettingsAnchor>}
    {section==='scratch'&& <SettingsAnchor id="scratch"><ScratchSettings/></SettingsAnchor>}
    {section==='bluetooth'&&<TelemetryAnalyticsSettings/>}{section==='bluetooth' && <SettingsAnchor id="bluetooth"> <BluetoothSettings /></SettingsAnchor>}
    {section==='storage'&&<StorageSettings/>}{section==='plugins'&&showPlugins&&<PluginSettings/>}
    {developer && <>{section==='developer'&&card(<><ExtendedRangeSetting/><View style={{flexDirection:'row',gap:12,alignItems:'center'}}><Text style={{flex:1,color:p.text}}>Show plugins menu</Text><Switch accessibilityLabel={t('Show plugins menu')} value={plugins.showMenu} onValueChange={value=>void pluginStore.showMenu(value)}/></View>{[['developer-ideas','Ideas','bulb-outline'],['developer-rewards','Reward previews','gift-outline'],['developer-simulation','Ride simulation','play-outline'],['developer-telemetry','Developer telemetry','pulse-outline'],['bluetooth-diagnostics','Bluetooth Diagnostics','bluetooth-outline'],['developer-activities','Live Activity tests','notifications-outline'],['developer-records','Recorded ride diagnostics','recording-outline'],['developer-analytics','Developer analytics','analytics-outline'],['developer-storage','Storage & reset','server-outline'],['developer-logs','Debug Logs','document-text-outline']].map(([target,title,icon])=><Button key={target} title={t(title)} icon={icon as keyof typeof Ionicons.glyphMap} secondary onPress={()=>router.push({pathname:'/settings/[section]',params:{section:target}})}/>)}</>)}{['developer-simulation','developer-telemetry','developer-records','developer-analytics'].includes(section!)&&<DeveloperTools section={section!.slice(10)}/ >}{section==='developer-logs'&&card(<><View style={{flexDirection:'row',alignItems:'center',gap:12}}><Text style={{flex:1,color:p.text}}>Record debug logs</Text><Switch accessibilityLabel={t('Record debug logs')} value={n.debugLogs} onValueChange={debugLogs=>updateNavigationOptions({debugLogs})}/></View><Text style={{color:p.muted}}>Debug logging runs only in Developer Mode when enabled here. Each cold launch has its own session. Logs include read-only Bluetooth responses and are deleted after seven days. Credentials, media and precise locations are excluded.</Text><View style={{flexDirection:'row',alignItems:'center',gap:12}}><Text style={{flex:1,color:p.text}}>Verbose diagnostics</Text><Switch accessibilityLabel={t('Verbose diagnostics')} value={n.verboseDebugLogs} disabled={!n.debugLogs} onValueChange={verboseDebugLogs=>updateNavigationOptions({verboseDebugLogs})}/></View><Text style={{color:p.muted,fontSize:12}}>Adds Bluetooth services, read-only responses, telemetry samples and detailed console output to the same log archive. Off by default.</Text><Text style={{color:p.muted,fontSize:12}}>Includes Expo warnings, console messages, JavaScript errors and unhandled rejections.</Text><Button title={t('Download all logs')} icon="download-outline" loading={clearing} disabled={clearing} onPress={()=>{setClearing(true);void exportDiagnostics().catch(()=>setMapStatus('Could not export diagnostics.')).finally(()=>setClearing(false));}}/>{!!mapStatus&&<Text style={{color:p.muted}}>{mapStatus}</Text>}</>)}{section==='developer-ideas'&&<IdeasPanel/>}{section==='developer-rewards'&&<RewardTesting/>}{section==='developer-activities'&&<ActivityDiagnostics developerMode rideActive={vehicleLocked}/ >}{section==='developer-storage'&&card(<><Button title={t('Clear all app data')} icon="trash-outline" secondary disabled={vehicleLocked||clearing} onPress={()=>setClearConfirm(true)}/>{clearConfirm&&<><Text style={{color:p.muted}}>Delete vehicles, places, routes, recordings, Bluetooth credentials, keys and downloads from this device?</Text><Button title={t('Delete all data')} icon="trash-outline" disabled={vehicleLocked||clearing} onPress={()=>{setClearing(true);void clearAppData().then(()=>router.replace('/')).catch(e=>{setMapStatus(e.message);setClearing(false);});}}/><Button title={t('Cancel')} secondary onPress={()=>setClearConfirm(false)}/></>}{!!mapStatus&&<Text style={{color:p.muted}}>{mapStatus}</Text>}</>)}</>}{section && !group && !developer && !(section==='plugins'&&showPlugins) && <Text style={{color:p.muted}}>These options are unavailable.</Text>}
    {section==='developer'&&developer&&<Text translate={false} selectable style={{color:p.muted,fontSize:12,textAlign:'center',paddingVertical:18}}>Velunivo {APP_VERSION} · {APP_COMMIT?.slice(0,7)||t('Development build')}</Text>}
  </View></SettingsAnchorContext.Provider></ScrollView></FormViewport></SafeAreaView>;
}
