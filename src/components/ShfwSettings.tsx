// SPDX-License-Identifier: AGPL-3.0-only
import {changePair} from '../bluetooth/plugins/rideProfiles';
import {StationarySettings,StationarySlider} from './StationaryControls';
import {freshReading} from '../bluetooth/telemetry';
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useState} from 'react';
import {Keyboard,StyleSheet,Switch,View} from 'react-native';
import type {Pro2Controls,ShfwState} from '../bluetooth/plugins/pro2Controls';
import {belowWheelLimit,PROFILE_ICONS,ProfileIcon,ProfileLabel} from '../bluetooth/plugins/shfwPreferences';
import {confirmedCaps,MODES,ProfileNumber,SpeedMode,validDiameter} from '../bluetooth/plugins/pro2ShfwLayout';
import {REQUIRED_PAIRS,wheelSuggestion} from '../bluetooth/plugins/shfwCalibration';
import {useShfw} from '../bluetooth/plugins/useShfw';
import {withinStationarySpeed} from '../bluetooth/plugins/stationaryLimits';
import {useBluetoothVehicle} from '../bluetooth/react';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import PressMotion from './PressMotion';
import MotionView from './MotionView';
import {motionProps} from './WebMotion';
import ShfwProfilePicker,{profileTitle} from './ShfwProfilePicker';
import {ShfwStatus} from './ShfwRideControls';
import {Button,Field,IconButton,styles,usePalette} from './ui';

type Store=NonNullable<ReturnType<typeof useShfw>['store']>;
type Context={hardware:Pro2Controls;state:ShfwState;disabled:boolean};
const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10},
  title:{fontSize:18,fontWeight:'700',flex:1},
  note:{fontSize:13,lineHeight:19},
  choices:{flexDirection:'row',gap:7,flexWrap:'wrap'},
  choice:{minWidth:46,minHeight:46,borderRadius:14,alignItems:'center',justifyContent:'center',borderWidth:1,paddingHorizontal:9},
  group:{gap:10,padding:12,borderRadius:16},
});
function Header({title,icon,children}:{title:string;icon:keyof typeof Ionicons.glyphMap;children?:React.ReactNode}) {
  const p=usePalette();
  return <View style={s.row}><Ionicons name={icon} size={22} color={p.accent}/><Text style={[s.title,{color:p.text}]}>{title}</Text>{children}</View>;
}
function Note({children}:{children:React.ReactNode}) {
  const p=usePalette();
  return <Text style={[s.note,{color:p.muted}]}>{children}</Text>;
}
function Toggle({title,value,disabled,onChange}:{title:string;value:boolean;disabled:boolean;onChange:(on:boolean)=>void}) {
  const p=usePalette();
  return <View style={s.row}>
    <Text style={{flex:1,fontWeight:'600',color:p.text}}>{title}</Text>
    <Switch trackColor={{true:p.accent}} accessibilityLabel={t(title)} disabled={disabled} value={value} onValueChange={onChange}/>
  </View>;
}

function LabelEditor({profile,labels,store,saving}:{profile:ProfileNumber;labels:readonly ProfileLabel[];store:Store;saving:boolean}) {
  const [open,setOpen]=useState(false),p=usePalette();
  const [draft,setDraft]=useState<ProfileLabel>(labels[profile-1]);
  const icons=Object.keys(PROFILE_ICONS) as ProfileIcon[];
  return <>
    <PressMotion accessibilityRole="button" accessibilityState={{expanded:open}} style={[s.row,{minHeight:46}]}
      onPress={()=>{setDraft(labels[profile-1]);setOpen(!open);}}>
      <Ionicons name="pencil-outline" size={19} color={p.accent}/>
      <Text style={{color:p.accent,fontWeight:'700',flex:1}}>Name and icon</Text>
      <Ionicons name={open?'chevron-up':'chevron-down'} size={18} color={p.accent}/>
    </PressMotion>
    {open && <MotionView {...motionProps('content')} style={[s.group,{backgroundColor:p.bg}]}>
      <Field label={t('Profile name')} maxLength={18} placeholder={t('Profile')+' '+profile}
        returnKeyType="done" value={draft.name} onChangeText={name=>setDraft({...draft,name})}/>
      <Note>Pick an icon to show it instead of the name. Tap it again to show the name.</Note>
      <View style={s.choices}>
        {icons.map(icon=>{
          const selected=icon===draft.icon;
          return <PressMotion key={icon} accessibilityRole="button" accessibilityLabel={t(PROFILE_ICONS[icon])}
            accessibilityState={{selected}} onPress={()=>setDraft({...draft,icon:selected?undefined:icon})}
            style={[s.choice,{backgroundColor:p.card,borderColor:selected?p.accent:p.line}]}>
            <Ionicons name={icon} size={22} color={selected?p.accent:p.text}/>
          </PressMotion>;
        })}
      </View>
      <Button title={t('Save appearance')} icon="checkmark" loading={saving} onPress={()=>{
        Keyboard.dismiss();
        void store.save({labels:labels.map((v,i)=>i===profile-1?draft:v)}).then(ok=>{if(ok)setOpen(false);});
      }}/>
    </MotionView>}
  </>;
}

function SpeedEditor({profile,hardware,state,disabled,limit}:Context & {profile:ProfileNumber;limit:number}) {
  const p=usePalette(),[editing,setEditing]=useState<{mode:SpeedMode;before:number;next:number}>();
  if (!state.limits) return null;
  const limits=state.limits[profile-1];
  return <>
    <Text style={{fontWeight:'700',color:p.text}}>Speed limits</Text>
    {MODES.map(mode=>{
      const open=editing?.mode===mode;
      return <View key={mode} style={{gap:6}}>
        <PressMotion accessibilityRole="button" accessibilityState={{expanded:open}}
          onPress={()=>setEditing(open?undefined:{mode,before:limits[mode],next:limits[mode]})}
          style={[s.row,{minHeight:48,paddingHorizontal:12,borderRadius:14,backgroundColor:p.bg}]}>
          <Ionicons name={mode==='Sport'?'flash-outline':mode==='Drive'?'speedometer-outline':'leaf-outline'} color={p.accent} size={19}/>
          <Text style={{color:p.text,flex:1,fontWeight:'600'}}>{mode}</Text>
          <Text translate={false} style={{color:p.text,fontVariant:['tabular-nums']}}>{limits[mode]} km/h</Text>
          <Ionicons name={open?'chevron-up':'chevron-down'} color={p.muted} size={17}/>
        </PressMotion>
        {open && <MotionView {...motionProps('content')} style={[s.group,{backgroundColor:p.bg}]}>
          <Note>Only confirmed scooter values are offered. Check local limits before riding.</Note>
          <View style={s.choices}>
            {confirmedCaps(state.limits!).map(cap=>{
              const selected=editing.next===cap;
              return <PressMotion key={cap} accessibilityRole="radio" accessibilityLabel={cap+' km/h'}
                aria-checked={selected} accessibilityState={{selected}} onPress={()=>setEditing({...editing,next:cap})}
                style={[s.choice,{flexGrow:1,backgroundColor:p.card,borderColor:selected?p.accent:p.line}]}>
                <Text translate={false} style={{color:selected?p.accent:p.text,fontWeight:'700'}}>{cap}</Text>
              </PressMotion>;
            })}
          </View>
          <Button title={t('Save speed limit')+' · '+editing.next+' km/h'} icon="checkmark"
            loading={state.busy==='speed'} disabled={disabled||editing.next===editing.before||editing.before!==limits[mode]}
            onPress={()=>void hardware.setLimit(profile,mode,editing.before,editing.next,limit).then(()=>setEditing(undefined)).catch(()=>{})}/>
        </MotionView>}
      </View>;
    })}
    <Note>These limits change the scooter. Your route planning settings stay the same.</Note>
  </>;
}

function WheelEditor({hardware,state,disabled,store,local}:Context & {store:Store;local:ReturnType<typeof useShfw>['local']}) {
  const p=usePalette(),[input,setInput]=useState<string>();
  const diameter=state.diameter;
  if (!diameter) return null;
  const text=input??diameter.toFixed(1),value=Number(text.replace(',','.'));
  const valid=/^\d{1,2}([,.]\d)?$/.test(text) && validDiameter(value);
  const evidence=local.evidence?.diameter===diameter?local.evidence:undefined;
  const suggestion=evidence && wheelSuggestion(evidence);
  const calibrating=local.preferences.calibration;
  return <View style={[styles.card,{backgroundColor:p.card}]}>
    <Header icon="disc-outline" title={t('Wheel diameter')}/>
    <Note>{t('On scooter')+' · '+diameter.toFixed(1)+'″ · '+Math.round(diameter*25.4)+' mm'}</Note>
    <Toggle title="Automatic calibration suggestions" value={calibrating} disabled={!local.ready||local.saving}
      onChange={calibration=>void store.save({calibration})}/>
    {calibrating && <MotionView {...motionProps('content')} style={[s.group,{backgroundColor:p.bg}]}>
      <Note>Compares GPS and dashboard speeds during steady riding. Suggestions never change the scooter automatically.</Note>
      {suggestion ? <View style={s.row}>
        <Ionicons name="analytics-outline" size={20} color={p.accent}/>
        <Text translate={false} style={{flex:1,color:p.text,fontWeight:'700'}}>{t('Suggested diameter')+' · '+suggestion.toFixed(1)+'″'}</Text>
      </View> : <Note>{(evidence?.ratios.length??0)<REQUIRED_PAIRS?
        t('Steady samples')+' · '+(evidence?.ratios.length??0)+' / '+REQUIRED_PAIRS:
        t('Speeds vary too much for a reliable suggestion.')}</Note>}
      {suggestion && suggestion!==diameter && <Button secondary title={t('Use in editor')} icon="create-outline" onPress={()=>setInput(suggestion.toFixed(1))}/>}
      {suggestion===diameter && <Note>The current diameter matches the estimate.</Note>}
      {!!evidence?.ratios.length && <PressMotion accessibilityRole="button" style={[s.row,{minHeight:44}]} onPress={()=>{store.reset();setInput(undefined);}}>
        <Ionicons name="refresh-outline" size={18} color={p.accent}/><Text style={{color:p.accent,fontWeight:'600'}}>Restart calibration</Text>
      </PressMotion>}
    </MotionView>}
    <StationarySlider store={store} local={local} setting="wheelLimitKmh" disabled={!!state.busy}/>
    <Note>Wheel edits require a lower speed. Choose zero to require a full stop. This does not change motor start speed.</Note>
    <Field label={t('Diameter in inches')} keyboardType="decimal-pad" maxLength={4} value={text} onChangeText={setInput}/>
    {!valid&&<Text accessibilityRole="alert" style={{color:p.dark?'#FFB56D':'#994200'}}>Enter 5.0 to 20.0 inches in steps of 0.1.</Text>}
    <Note>Changing wheel diameter affects reported speed and distance. Check your tire size before saving.</Note>
    <Button title={t('Save wheel diameter')} icon="checkmark" loading={state.busy==='wheel'}
      disabled={disabled||!valid||value===diameter} onPress={()=>{
        Keyboard.dismiss();
        void hardware.setDiameter(diameter,value,local.preferences.wheelLimitKmh).then(()=>{store.reset();setInput(undefined);}).catch(()=>{});
      }}/>
  </View>;
}

export default function ShfwSettings({id}:{id:string}) {
  const p=usePalette(),scooter=useBluetoothVehicle(id,true);
  const {hardware,state,store,local}=useShfw(id);
  const [target,setTarget]=useState<ProfileNumber>();
  const ready=!!state && state.status==='ready' && !state.recovery;
  const limit=local.preferences.speedLimitKmh;
  const speed=scooter.fields.speed;
  const stopped=local.ready&&!local.saving&&speed?.unit==='m/s'&&speed.source==='vehicle'&&
    speed.timestamp>=(scooter.connectedAt??Infinity)&&withinStationarySpeed(speed.value,limit)&&scooter.fields.charging?.value!==true;
  const editing=target??state?.active??1;
  const wheelSpeed=freshReading(scooter.fields,'speed');
  const wheelAllowed=local.ready && !local.saving && !state?.busy && scooter.fields.charging?.value!==true &&
    wheelSpeed?.unit==='m/s' && belowWheelLimit(wheelSpeed.value,local.preferences.wheelLimitKmh);
  const labels=local.preferences.labels;
  const disabled=!ready||!stopped||!!state?.busy;
  return <>
    {store&&<StationarySettings store={store} local={local} disabled={!!state?.busy}/>}
    <View style={[styles.card,{backgroundColor:p.card}]}>
      <Header title={t('SHFW profiles')} icon="options-outline">
        {hardware && state?.status!=='unsupported' && <IconButton icon="refresh-outline" label={t('Refresh')}
          disabled={!!state?.busy} onPress={()=>void hardware.refresh().catch(()=>{})}/>}
      </Header>
      {(!hardware||state?.status==='unsupported') && <Note>{scooter.state==='connected'&&scooter.vehicleId===id?
        'These controls require a Xiaomi Pro 2 running SHFW 3.12.4.':'Connect your scooter to check for compatible SHFW controls.'}</Note>}
      {hardware && state && state.status!=='unsupported' && (state.busy||state.error||state.lightResult||state.recovery) &&
        <ShfwStatus hardware={hardware} state={state}/>}
      {state?.verifiedLayout && hardware && store && state.active && <>
        <Note>{t(ready?'Active profile':'Last confirmed profile')+' · '+profileTitle(state.active,labels[state.active-1])}</Note>
        <ShfwProfilePicker label={t('Profile to edit')} value={editing} labels={labels} onSelect={setTarget} disabled={!!state.busy}/>
        <Note>Select a profile to edit it. Switch profiles in Ride controls.</Note>
        <LabelEditor key={editing} profile={editing} labels={labels} store={store} saving={!local.ready||local.saving}/>
        <StationarySlider store={store} local={local} setting="speedLimitKmh" disabled={!!state.busy}/>
        {!stopped && <Note>Stop and unplug the scooter before changing speed limits.</Note>}
        <SpeedEditor limit={limit} key={'limit-'+editing} profile={editing} hardware={hardware} state={state} disabled={disabled}/>
      </>}
      {!!local.error && <Text accessibilityRole="alert" style={{color:p.text}}>{local.error}</Text>}
    </View>
    {state?.verifiedLayout && hardware && store && <>
      <View style={[styles.card,{backgroundColor:p.card}]}>
        <Header icon="play-circle-outline" title={t('Ride start profile')}/>
        <Toggle title="Switch profile at ride start" value={local.preferences.autoProfile}
          disabled={!local.ready||local.saving} onChange={autoProfile=>void store.save({autoProfile})}/>
        {local.preferences.autoProfile&&<>
          <Note>Applied once when navigation or recording starts. You can still change profiles during the ride.</Note>
          <Text style={{color:p.text,fontWeight:'600'}}>Starting profile</Text>
          <ShfwProfilePicker label={t('Starting profile')} value={local.preferences.primaryProfile} labels={labels}
            disabled={local.saving} onSelect={profile=>void store.save(changePair(local.preferences,true,profile))}/>
          <Text style={{color:p.text,fontWeight:'600'}}>Alternate profile</Text>
          <ShfwProfilePicker label={t('Alternate profile')} value={local.preferences.alternateProfile} labels={labels}
            disabled={local.saving} onSelect={profile=>void store.save(changePair(local.preferences,false,profile))}/>
          <Note>The Live Activity offers the alternate from your starting profile. From either other profile it offers the starting profile. Switching may change the riding mode.</Note>
        </>}
      </View>
      <View style={[styles.card,{backgroundColor:p.card}]}>
        <Header icon="moon-outline" title={t('Headlight and taillight')}/>
        <Toggle title="Turn on after sunset" value={local.preferences.autoLights} disabled={local.saving||!local.ready}
          onChange={autoLights=>void store.save({autoLights})}/>
        <Note>Uses your ride location once it gets dark. Velunivo briefly enables Always on and restores the previous setting.</Note>
        <Note>Velunivo briefly enables Always on, then restores your setting. Check both lights yourself. To switch them off, use the scooter’s power button.</Note>
      </View>
      <WheelEditor key={state.diameter} hardware={hardware} state={state} store={store} local={local} disabled={!ready||!wheelAllowed}/>
    </>}
  </>;
}
