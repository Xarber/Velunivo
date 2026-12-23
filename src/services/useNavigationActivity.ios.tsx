import {vehicleReconnectWindow} from '../core/vehicleActivity';
import {ridingPromptProps} from '../core/ridingPrompt';
import {bluetoothBridge} from '../bluetooth/service';
import {activityTestData,ActivityTestKind} from '../core/activityTestData';
import {t} from '../i18n/core';
import {currentActivityExtras,profileActivityFields} from './activityExtras';
import React, { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { inspectActivityInstallation } from './activityInstallation';
import { ActivityReport, activityDiagnosis } from '../core/activityDiagnostics';
import { Button, Image, Text, VStack, HStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, padding,buttonStyle,tint } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, LiveActivity, LiveActivityEnvironment } from 'expo-widgets';
import { NavigationActivity, rideActivity } from '../core/liveActivity';
import { Route, Profile, NavigationOptions, Fix } from '../core/types';
import { guidance } from '../core/navigation';
let lastActivityError = '';
let currentRideProps:NavigationActivity|undefined;
export function inspectLiveActivity():ActivityReport { const checks=inspectActivityInstallation();let activeCount:number|null=null;try{activeCount=activity.getInstances().length+testActivity.getInstances().length+spectatorActivity.getInstances().length+recordingActivity.getInstances().length+ridingPromptActivity.getInstances().length+vehicleActivity.getInstances().length;}catch{}return {checks,activeCount,lastError:lastActivityError}; }
const NavigationLayout = (p: NavigationActivity, environment: LiveActivityEnvironment) => {
  'widget';
  const accent=environment.isLuminanceReduced ? '#FFFFFF' : '#28DAB0';
  if(p.ridingPrompt){const actions=environment.isStale?null:<HStack spacing={12}><Button target="ride-prompt:record" modifiers={[buttonStyle('borderedProminent'),tint(accent)]}><HStack spacing={5}><Image systemName="play.fill"/><Text>{p.recordLabel}</Text></HStack></Button><Button target="ride-prompt:search" modifiers={[buttonStyle('plain'),foregroundStyle(accent)]}><Text>{p.searchLabel}</Text></Button></HStack>;return {banner:<VStack alignment="leading" spacing={10} modifiers={[padding({all:16})]}><HStack spacing={10}><Image systemName={p.promptVehicleSymbol||"scooter"} color={accent}/><Text modifiers={[font({size:20,weight:'bold'})]}>Velunivo</Text></HStack><Text>{p.turn}</Text>{actions}</VStack>,compactLeading:<Image systemName={p.promptVehicleSymbol||"scooter"} color={accent}/>,compactTrailing:null,minimal:<Image systemName={p.promptVehicleSymbol||"scooter"} color={accent}/>,expandedLeading:null,expandedBottom:<VStack alignment="leading" spacing={10}><HStack spacing={8}><Image systemName={p.promptVehicleSymbol||"scooter"} color={accent} modifiers={[font({size:18})]}/><Text>Velunivo</Text></HStack><Text>{p.turn}</Text>{actions}</VStack>};}

  const old=environment.isStale || p.batteryOld;
  const batteryTint=old?'#E49235':p.batteryColor || accent;
  const badges=<HStack spacing={16}>{p.batteryPercent!==undefined && <HStack spacing={5}><Image systemName={p.batterySymbol || 'battery.100percent'} color={batteryTint} /><Text modifiers={[foregroundStyle(batteryTint)]}>{p.batteryPercent}%</Text>{old && <Text modifiers={[foregroundStyle(batteryTint)]}>{p.oldLabel}</Text>}{p.batteryUpdatedAt!==undefined && <Text date={new Date(p.batteryUpdatedAt)} dateStyle="relative" modifiers={[font({size:11}),foregroundStyle(batteryTint)]} />}</HStack>}{p.viewerCount!==undefined && <HStack spacing={5}><Image systemName="eye.fill" color={accent} /><Text>{p.viewerCount}</Text>{environment.isStale && <Image systemName="clock" color="#E49235" />}</HStack>}{p.groupCount!==undefined&&<HStack spacing={5}><Image systemName="person.2.fill" color={accent}/><Text>{p.groupCount}</Text></HStack>}</HStack>;
  const actions=p.joinRequest?<HStack spacing={10}><Text modifiers={[font({size:14,weight:'semibold'}),foregroundStyle(accent)]}>{p.joinRequest} - {p.requestLabel||'Join request'}</Text>{p.approveTarget&&<Button target={p.approveTarget}><Image systemName="checkmark" color={accent}/></Button>}{p.declineTarget&&<Button target={p.declineTarget}><Image systemName="xmark" color="#FF5965"/></Button>}</HStack>:null;
  return {
    banner: <VStack modifiers={[padding({all:16})]}><Text modifiers={[font({weight:'bold',size:20}),foregroundStyle(accent)]}>{p.recording?p.turn:p.distance+' · '+p.turn}</Text><Text>{p.arrival}{p.recording?'':` ${p.arrivalLabel||'Arrival'}`} · {p.minutes} · {p.remaining}</Text>{environment.isStale&&<Text modifiers={[foregroundStyle('#E49235')]}>{p.oldLabel}</Text>}{p.regroup&&<Text modifiers={[foregroundStyle('#FF5965'),font({weight:'bold'})]}>{p.regroup}</Text>}{badges}{actions}</VStack>,
    compactLeading: <Image systemName={p.symbol} color={accent} />,
    compactTrailing: <Text>{p.recording?p.timer:p.distance}</Text>,
    minimal: <Image systemName={p.symbol} color={accent} />,
    expandedLeading: <VStack alignment="leading" spacing={6}><Image systemName={p.symbol} color={accent} modifiers={[font({size:36,weight:'semibold'})]} />{!p.recording&&<Text modifiers={[font({size:16,weight:'semibold'}),foregroundStyle(accent)]}>{p.distance}</Text>}</VStack>,
    expandedTrailing: <HStack>{p.recording?<Text modifiers={[font({size:22,weight:'semibold'})]}>{p.timer}</Text>:null}</HStack>,
    expandedBottom: <VStack modifiers={[padding({all:12})]}><Text>{p.turn}</Text><Text>{p.arrival}{p.recording?'':` ${p.arrivalLabel||'Arrival'}`} · {p.minutes} · {p.remaining}</Text>{environment.isStale&&<Text modifiers={[foregroundStyle('#E49235')]}>{p.oldLabel}</Text>}{p.regroup&&<Text modifiers={[foregroundStyle('#FF5965'),font({weight:'bold'})]}>{p.regroup}</Text>}{badges}{actions}</VStack>,
  };
};
let lastPromptUpdate=0,lastPromptProps='';
let promotedPrompt:LiveActivity<NavigationActivity>|null=null;
let ridingPromptTimer:ReturnType<typeof setTimeout>|undefined;
const vehicleActivity=createLiveActivity<NavigationActivity>('VelunivoVehicle',NavigationLayout);
let vehiclePayload:NavigationActivity|undefined;
let vehiclePromptId:string|undefined;
const ridingPromptActivity=createLiveActivity<NavigationActivity>('VelunivoRidingPrompt',NavigationLayout);
const activity=createLiveActivity<NavigationActivity>('VelunivoNavigation',NavigationLayout);
// Separate factory: tests must never replace, update or end a real ride.
const recordingActivity=createLiveActivity<NavigationActivity>('VelunivoRecording',NavigationLayout);
const spectatorActivity=createLiveActivity<NavigationActivity>('VelunivoSharedTrip',NavigationLayout);
const testActivity=createLiveActivity<NavigationActivity>('VelunivoNavigationTest',NavigationLayout);
let testTimer:ReturnType<typeof setTimeout>|undefined;
export async function stopTestLiveActivity() {
  if(testTimer)clearTimeout(testTimer);
  testTimer=undefined;
  for(const live of testActivity.getInstances())await live.end('immediate');
}
export async function startTestLiveActivity(kind:ActivityTestKind='navigation',overrides:Partial<NavigationActivity>={}) {
  if(AppState.currentState!=='active')throw new Error('Open the app to start the Live Activity test.');
  try {
    await stopTestLiveActivity();
    testActivity.start(activityTestData(kind,overrides),'velunivo:///',new Date(Date.now()+90000));
    lastActivityError='';
    // Best-effort cleanup while JS runs. staleDate alone does not end an activity.
    testTimer=setTimeout(()=>{void stopTestLiveActivity().catch(error=>{lastActivityError=error instanceof Error ? error.message : String(error);});},90000);
    return inspectLiveActivity();
  } catch(error) {lastActivityError=error instanceof Error ? error.message : String(error);throw error;}
}

export function useNavigationActivity(active:boolean,props:NavigationActivity){return useActivity(activity,active,props,'velunivo:///');}
export function useRecordingActivity(active:boolean,props:NavigationActivity){return useActivity(recordingActivity,active,props,'velunivo:///offline/record-trip');}
export function useSpectatorActivity(active:boolean,props:NavigationActivity,link:string){return useActivity(spectatorActivity,active,props,link);}
function useActivity(factory:typeof activity,active: boolean, props: NavigationActivity,link:string) {
  const instance=useRef<LiveActivity<NavigationActivity> | null>(null), latest=useRef(props), last=useRef('');
  const [status,setStatus]=useState(''); useEffect(()=>{latest.current={...props,actionURL:link,actionLabel:t(props.joinRequest?'Review request':props.regroup?'View group':'Open ride'),requestLabel:t('Join request'),oldLabel:props.oldLabel||t('Old'),arrivalLabel:t('Arrival'),pausedLabel:t('Updates paused · last location may be outdated')};if(factory===activity)currentRideProps=active?props:undefined;},[active,props,factory,link]);
  useEffect(()=>{ if(!active)return;try { for(const old of factory.getInstances()) void old.end('immediate').catch(()=>{}); } catch { /* Unsupported/sideloaded host. */ } },[factory,active]);
  useEffect(()=>{ if(!active)return;
    // The native ActivityKit factory synchronously reports availability.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { const pending=factory===recordingActivity?(ridingPromptActivity.getInstances()[0]??(vehiclePayload?.vehicleStatus==='connected'?availableVehicle():undefined)):undefined;if(pending){vehiclePromptId=undefined;lastPromptProps='';lastPromptUpdate=0;if(ridingPromptTimer)clearTimeout(ridingPromptTimer);promotedPrompt=pending;instance.current=pending;void pending.update(latest.current,new Date(Date.now()+30000)).catch(error=>{lastActivityError=String(error);});}else{instance.current=factory.start(latest.current,link,new Date(Date.now()+30000));} lastActivityError=''; const report=inspectLiveActivity();setStatus(report.checks && Object.values(report.checks).some(value=>!value) ? activityDiagnosis(report) : 'Live Activity requested · check the Lock Screen'); } catch (error) { lastActivityError=error instanceof Error ? error.message : String(error);setStatus(`Live Activity could not start: ${lastActivityError}. Check iOS Settings → Apps → Velunivo → Live Activities.`); }
    const foreground=AppState.addEventListener('change',state=>{if(state==='active'&&!instance.current){try{instance.current=factory.start(latest.current,link,new Date(Date.now()+30000));}catch(error){lastActivityError=String(error);}}});
    return ()=>{foreground.remove();const live=instance.current;if(promotedPrompt===live)promotedPrompt=null;instance.current=null;last.current='';if(live)void live.end('immediate').catch(()=>{});};
  },[active,factory,link]);
  useEffect(()=>{ if(!active || !instance.current)return; const key=JSON.stringify(props);if(key===last.current)return;last.current=key;void instance.current.update(latest.current,new Date(Date.now()+30000)).catch(error=>{lastActivityError=error instanceof Error ? error.message : String(error);setStatus(`Live Activity could not update: ${lastActivityError}`);}); },[active,props,factory,link]);
  return {status};
}

// Called directly by GPS task delivery; does not depend on a background React render.
export async function updateRideActivity(route:Route,profile:Profile & {id?:string},options:NavigationOptions,g:ReturnType<typeof guidance>,fix:Fix,simulation=false) {
 try { for(const live of activity.getInstances()) {
   if(g.arrived || !options.liveActivities)await live.end('immediate');
   else {currentRideProps={...rideActivity(route,profile,options,g,fix,simulation),...currentActivityExtras(profile.id ?? '',Date.now(),simulation)};await live.update(currentRideProps,new Date(Date.now()+30000));}
 } } catch (error) { lastActivityError=error instanceof Error ? error.message : String(error); }
}
export async function markActivityPaused() {try {for(const live of activity.getInstances())await live.update({...currentRideProps,batteryOld:true,turn:'Guidance paused · enable background location',symbol:'arrow.up',distance:'—',arrival:'—',minutes:'—',remaining:'—'},new Date());} catch { /* Unsupported extension. */ }}

export async function updateRecordingActivity(props:NavigationActivity){try{for(const live of [...recordingActivity.getInstances(),...(promotedPrompt?[promotedPrompt]:[])])await live.update(props,new Date(Date.now()+30000));}catch(error){lastActivityError=error instanceof Error?error.message:String(error);}}

/** ActivityKit cannot request an ordinary local activity from arbitrary background execution. */
export async function showRidingPromptActivity(vehicleId?:string){
 try{
  const props={...ridingPromptProps(bluetoothBridge.getSnapshot(),vehicleId,Date.now(),vehicleId?bluetoothBridge.association(vehicleId)?.vehicleType:undefined),
    ...(vehicleId?{...profileActivityFields(vehicleId),unlockOpensApp:(await import('./ridingPrompt')).unlockNeedsApp(vehicleId)}:{})},key=JSON.stringify(props);
  const idle=vehiclePayload?.vehicleStatus==='connected'?availableVehicle():undefined;
  const existing=idle??ridingPromptActivity.getInstances().find(live=>live.getId()!==promotedPrompt?.getId());
  if(existing&&lastPromptProps===key&&Date.now()-lastPromptUpdate<15000)return true;
  vehiclePromptId=idle?.getId();
  if(!existing&&AppState.currentState!=='active')return false;
  const stale=new Date(Date.now()+120000);
  if(existing)await existing.update(props,stale);else ridingPromptActivity.start(props,'velunivo:///offline/record-trip',stale);
  lastPromptProps=key;lastPromptUpdate=Date.now();if(ridingPromptTimer)clearTimeout(ridingPromptTimer);ridingPromptTimer=setTimeout(()=>void stopRidingPromptActivity(),120000);return true;
 }catch(error){lastActivityError=String(error);return false;}
}
function availableVehicle(){return vehicleActivity.getInstances().find(live=>live.getId()!==promotedPrompt?.getId());}
export async function stopRidingPromptActivity(){
 const replacing=vehiclePromptId;
 lastPromptProps='';lastPromptUpdate=0;vehiclePromptId=undefined;
 if(ridingPromptTimer)clearTimeout(ridingPromptTimer);
 ridingPromptTimer=undefined;
 try{
  for(const live of ridingPromptActivity.getInstances())if(live.getId()!==promotedPrompt?.getId())await live.end('immediate');
  if(replacing&&vehiclePayload&&availableVehicle()?.getId()===replacing)await syncVehicleActivity(vehiclePayload);
 }catch{}
}

/** Retain one foreground-started instance for idle → motion → background recording.
 * A promoted instance belongs to the recorder until that recording finishes. */
export async function syncVehicleActivity(props?:NavigationActivity){
 vehiclePayload=props;
 try{
  const [existing,...duplicates]=vehicleActivity.getInstances().filter(live=>live.getId()!==promotedPrompt?.getId());
  for(const duplicate of duplicates)await duplicate.end('immediate').catch(()=>{});
  if(!props||(props.vehicleStatus==='reconnecting'&&props.reconnectUntil!==undefined&&props.reconnectUntil<=Date.now())){
   vehiclePromptId=undefined;
   if(existing)await existing.end('immediate');
   return false;
  }
  if(props.vehicleStatus!=='connected')vehiclePromptId=undefined;
  if(props.vehicleStatus==='reconnecting'&&!existing)return false;
  if(existing&&vehiclePromptId===existing.getId())return true;
  if(!existing&&AppState.currentState!=='active')return false;
  const stale=props.vehicleStatus==='reconnecting'?new Date(props.reconnectUntil??((props.updatedAt??Date.now())+vehicleReconnectWindow)):
   new Date(Date.now()+(props.vehicleStatus==='pairing'?120000:35000));
  if(existing)await existing.update(props,stale);
  else vehicleActivity.start(props,'velunivo:///scooter',stale);
  return true;
 }catch(error){lastActivityError=String(error);return false;}
}
export function hasVehicleActivity(){
 try{return !!availableVehicle();}catch{return false;}
}
export function observeVehicleAction(fn:(target:string,tapped:number)=>Promise<void>){
 let active=true,release:(()=>void)|undefined;
 void import('./vehicleIntent').then(({observeIntent})=>{
   if(active)release=observeIntent(fn);
 }).catch(()=>{lastActivityError='Vehicle action listener unavailable';});
 return ()=>{active=false;release?.();};
}
