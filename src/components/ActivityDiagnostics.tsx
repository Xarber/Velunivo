// SPDX-License-Identifier: AGPL-3.0-only
import {t} from '../i18n/core';
import Text from './LocalizedText';
import React,{useState} from 'react';
import {Platform,View,Switch} from 'react-native';
import {activityDiagnosis,ActivityReport} from '../core/activityDiagnostics';
import {inspectLiveActivity,startTestLiveActivity,stopTestLiveActivity} from '../services/useNavigationActivity';
import {PreviewLayout,previewLabels,previewOptions} from '../core/activityTestData';
import {Button,Field,styles,usePalette} from './ui';

const android=Platform.OS==='android';
const available=Platform.OS==='ios'||android;
const layouts=(Object.keys(previewLabels) as PreviewLayout[]).filter(k=>!android||k!=='riding-prompt');
const count=(value:string,max:number)=>Math.min(max,Math.max(0,Math.floor(Number(value)||0)));
function Toggle({title,value,set}:{title:string;value:boolean;set:(on:boolean)=>void}){
  const p=usePalette();
  return <View style={{flexDirection:'row',alignItems:'center',gap:12,minHeight:44}}>
    <Text style={{flex:1,color:p.text}}>{title}</Text>
    <Switch accessibilityLabel={t(title)} value={value} onValueChange={set} trackColor={{true:p.accent}}/>
  </View>;
}

export default function ActivityDiagnostics({developerMode,rideActive}:{developerMode:boolean;rideActive:boolean}) {
  const p=usePalette();
  const [kind,setKind]=useState<PreviewLayout>('navigation');
  if(!developerMode)return null;
  return <View style={[styles.card,{backgroundColor:p.card}]}>
    <Text style={{color:p.text,fontSize:18,fontWeight:'700'}}>{android?'Live Update check':'Live Activity check'}</Text>
    {!available?<Text style={{color:p.muted}}>Live Activities require an iOS native build.</Text>:<>
      <Text style={{color:p.muted}}>Test data only. Controls in the preview cannot start a ride or operate a vehicle.</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
        {layouts.map(value=><Button key={value} title={t(previewLabels[value])} secondary={kind!==value}
          icon={value==='navigation'?'navigate-outline':value==='recording'?'radio-button-on-outline':
            value==='shared'?'eye-outline':value==='vehicle-connected'?'bluetooth-outline':'bicycle-outline'}
          onPress={()=>setKind(value)}/>)}
      </View>
      <TestLayout key={kind} kind={kind} rideActive={rideActive}/>
    </>}
  </View>;
}

function TestLayout({kind,rideActive}:{kind:PreviewLayout;rideActive:boolean}){
  const p=usePalette();
  const [report,setReport]=useState<ActivityReport|null>(null),[error,setError]=useState('');
  const [busy,setBusy]=useState<'start'|'stop'|null>(null),[message,setMessage]=useState('');
  const [shortcut,setShortcut]=useState(false),[alternate,setAlternate]=useState(false);
  const [reconnecting,setReconnecting]=useState(false),[pairing,setPairing]=useState(false),[locked,setLocked]=useState(false),[bike,setBike]=useState(false);
  const [showLock,setShowLock]=useState(kind==='vehicle-connected'),[name,setName]=useState('City Pro');
  const [distance,setDistance]=useState(kind==='recording'?'22 km/h':'100 m');
  const [remaining,setRemaining]=useState(kind==='vehicle-connected'?'≈ 22.4 km':'2.5 km');
  const [minutes,setMinutes]=useState('10 min'),[timer,setTimer]=useState('12:34');
  const [battery,setBattery]=useState('64'),[groupCount,setGroupCount]=useState('3'),[viewers,setViewers]=useState('2');
  const [regroup,setRegroup]=useState(false),[approval,setApproval]=useState(false);
  const [charging,setCharging]=useState(false),[stale,setStale]=useState(false);
  const options=previewOptions(kind,pairing||reconnecting,android);
  const lock=options.lock&&showLock&&!bike;
  const check=()=>{try{setReport(inspectLiveActivity());setError('');}catch(e){setError(e instanceof Error?e.message:String(e));}};
  async function run(stop=false) {
    if(busy||(!stop&&rideActive))return;
    setBusy(stop?'stop':'start');setError('');setMessage('');
    try {
      if(stop){await stopTestLiveActivity();check();setMessage('Test ended.');return;}
      setReport(await startTestLiveActivity(kind,{
        ...(options.ride?{regroup:regroup?t('Regroup requested')+' · Alex':undefined,joinRequest:approval?'Alex':undefined,
          distance,groupCount:count(groupCount,8),viewerCount:count(viewers,99)}:{}),
        ...(options.eta?{minutes,remaining}:{}),
        ...(options.timer?{timer,remaining}:{}),
        ...(options.vehicle?{vehicleName:name,vehicleStatus:pairing?'pairing':reconnecting?'reconnecting':'connected',remaining}:{}),
        ...(options.profile&&shortcut&&!bike?{profileNumber:alternate?2:1}:{}),
        ...(options.icon?{promptVehicleSymbol:bike?'bicycle':'scooter'}:{}),
        ...(options.lock?{promptLockTarget:lock?(locked?'ride-prompt:unlock:demo':'ride-prompt:lock:demo'):''}:{}),
        ...(options.battery?{batteryOld:stale,batteryPercent:count(battery,100),
          batterySymbol:options.charging&&charging&&!stale?'battery.100percent.bolt':undefined}:{}),
      }));
      setMessage(android?'Test requested. Lock your device to check the Live Update.':
        'Check the Lock Screen. The preview ends after 90 seconds while the app is running.');
    }catch(e){setError(e instanceof Error?e.message:String(e));}
    finally{setBusy(null);}
  }
  return <View style={{gap:10}}>
    {options.vehicle&&<>
      <Toggle title="Pairing required" value={pairing} set={value=>{setPairing(value);setReconnecting(false);}}/>
      <Toggle title="Reconnecting to Bluetooth…" value={reconnecting} set={value=>{setReconnecting(value);setPairing(false);}}/>
      <Field label={t('Vehicle name')} value={name} onChangeText={setName} maxLength={60}/>
    </>}
    {options.icon&&<Toggle title="Bicycle" value={bike} set={setBike}/>}
    {options.lock&&!bike&&<Toggle title="Show lock control" value={showLock} set={setShowLock}/>}
    {lock&&<Toggle title="Vehicle locked" value={locked} set={setLocked}/>}
    {options.profile&&!bike&&<>
      <Toggle title="Profile shortcut" value={shortcut} set={setShortcut}/>
      {shortcut&&<Toggle title="Alternate profile" value={alternate} set={setAlternate}/>}
    </>}
    {options.ride&&<>
      <Toggle title="Regroup requested" value={regroup} set={setRegroup}/>
      <Toggle title="Join request" value={approval} set={setApproval}/>
      <Field label={t(options.timer?'Current speed':'Turn distance')} value={distance} onChangeText={setDistance}/>
      <Field label={t('Group riders')} value={groupCount} keyboardType="numeric" onChangeText={setGroupCount}/>
      <Field label={t('Viewers')} value={viewers} keyboardType="numeric" onChangeText={setViewers}/>
    </>}
    {options.eta&&<Field label={t('Time left')} value={minutes} onChangeText={setMinutes}/>}
    {options.timer&&<Field label={t('Trip time')} value={timer} onChangeText={setTimer}/>}
    {(options.timer||options.eta||(options.range&&!stale))&&
      <Field label={t(options.timer?'Travelled':options.range?'Estimated range':'Distance left')} value={remaining} onChangeText={setRemaining}/>}
    {options.battery&&<>
      <Field label={t('Vehicle battery percentage')} value={battery} keyboardType="numeric" onChangeText={setBattery}/>
      <Toggle title="Old" value={stale} set={setStale}/>
      {options.charging&&!stale&&<Toggle title="Charging" value={charging} set={setCharging}/>}
    </>}
    <Button title={t(android?'Test Live Update':'Test Live Activity')} icon="play-outline" loading={busy==='start'}
      disabled={!!busy||rideActive} onPress={()=>void run()}/>
    <Button title={t('Stop test')} icon="stop-outline" secondary loading={busy==='stop'} disabled={!!busy} onPress={()=>void run(true)}/>
    {rideActive&&<Text style={{color:p.muted}}>End your current ride before starting a test.</Text>}
    <Button title={t(android?'Check Live Update':'Check Live Activity')} icon="pulse-outline" disabled={!!busy} onPress={check}/>
    {!!message&&<Text accessibilityLiveRegion="polite" style={{color:p.text}}>{message}</Text>}
    {report&&<Text accessibilityLiveRegion="polite" style={{color:p.text,lineHeight:22}}>{android?report.lastError:activityDiagnosis(report)}</Text>}
    {!!error&&<Text accessibilityRole="alert" style={{color:p.text}}>{error}</Text>}
    {report&&<Text selectable style={{color:p.muted,fontSize:12}}>{JSON.stringify(report,null,2)}</Text>}
  </View>;
}
