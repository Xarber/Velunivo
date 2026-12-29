// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useState} from 'react';
import {Alert,Platform,StyleSheet,Switch,View} from 'react-native';
import AirlockSensitivitySlider from './AirlockSensitivitySlider';
import {allowStepDetection} from '../services/proximitySteps';
import {useProximitySettings} from '../bluetooth/plugins/proximity';
import {TRUST_RADII,TrustedStop} from '../bluetooth/plugins/proximityPolicy';
import {bluetoothBridge} from '../bluetooth/service';
import {t} from '../i18n/core';
import {useStore} from '../services/store';
import Text from './LocalizedText';
import MotionView from './MotionView';
import PressMotion from './PressMotion';
import {motionProps} from './WebMotion';
import {styles,usePalette} from './ui';

const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10,minHeight:44},
  title:{fontSize:18,fontWeight:'700',flex:1},
  note:{fontSize:13,lineHeight:19},
  controls:{flexDirection:'row',alignItems:'center',gap:6,flexWrap:'wrap'},
  choice:{minWidth:48,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:13,borderWidth:1,paddingHorizontal:8},
  group:{padding:12,borderRadius:16,gap:8},
});
export default function ProximitySettings({id,section}:{id:string;section?:'airlock'|'trusted'}){
  const p=usePalette(),{places}=useStore();
  const session=bluetoothBridge.verifiedM365(id),serial=bluetoothBridge.association(id)?.identity.serial;
  const {store,state:{value,ready,saving,error}}=useProximitySettings(serial);
  const [adding,setAdding]=useState(false);
  const [requesting,setRequesting]=useState(false);
  if(!store)return null;
  const switchable=!!session?.setProximityMonitoring;
  const disabled=!ready||saving||requesting;
  async function stepDetection(enabled:boolean){
    if(!store||disabled)return;
    setRequesting(true);
    try{
      if(enabled&&!await allowStepDetection()){
        Alert.alert(t('Walking detection'),t('Allow motion access in system settings to use recent steps.'));
        return;
      }
      await store.save({...store.get().value,steps:enabled});
    }finally{setRequesting(false);}
  }
  const options=places.filter(place=>!value.trusted.some(t=>t.placeId===place.id));
  const caution='Signal strength can change through walls or in a pocket. The scooter may unlock unexpectedly or stay unlocked if it disconnects. Check it before leaving.';
  const risk='Someone carrying your locked phone close to the scooter could unlock it. Require Velunivo to be open to prevent this.';
  function toggle(key:'lockFar'|'unlockNear',enabled:boolean){
    const commit=()=>void store?.save({...value,[key]:enabled});
    if(!enabled)return commit();
    Alert.alert(t('Experimental proximity controls'),t(risk)+'\n\n'+t(caution),[
      {text:t('Cancel'),style:'cancel'},{text:t('Enable'),onPress:commit},
    ]);
  }
  function change(placeId:string,patch:Partial<TrustedStop>|null){
    const trusted=patch?value.trusted.map(t=>t.placeId===placeId?{...t,...patch}:t)
      :value.trusted.filter(t=>t.placeId!==placeId);
    void store?.save({...value,trusted});
  }
  return <>
    {section!=='trusted'&&Platform.OS!=='web'&&<View style={[styles.card,{backgroundColor:p.card}]}>
      <View style={s.row}>
        <Ionicons name="bluetooth-outline" size={22} color={p.accent}/>
        <Text style={[s.title,{color:p.text}]}>Airlock · Experimental</Text>
      </View>
      {([['lockFar','Lock when far away'],['unlockNear','Unlock when very close']] as const).map(([key,title])=>
        <View key={key} style={{gap:4}}>
          <View style={s.row}>
            <Text style={{flex:1,color:p.text,fontWeight:'600'}}>{title}</Text>
            <Switch accessibilityLabel={t(title)} disabled={disabled||(!switchable&&!value[key])} value={value[key]}
              onValueChange={on=>toggle(key,on)} trackColor={{true:p.accent}}/>
          </View>
          {value[key]&&<AirlockSensitivitySlider lock={key==='lockFar'} disabled={disabled}
            value={key==='lockFar'?value.lockSensitivity:value.unlockSensitivity}
            save={level=>store.save({...store.get().value,[key==='lockFar'?'lockSensitivity':'unlockSensitivity']:level})}/>}
        </View>)}
      <View style={s.row}>
        <Ionicons name="lock-closed-outline" size={22} color={p.accent}/>
        <Text style={{flex:1,color:p.text,fontWeight:'600'}}>Require Velunivo open to unlock</Text>
        <Switch accessibilityLabel={t('Require Velunivo open to unlock')} disabled={disabled}
          value={!!value.foregroundUnlock} onValueChange={foregroundUnlock=>{
            const save=()=>void store.save({...store.get().value,foregroundUnlock});
            if(foregroundUnlock||!value.unlockNear)save();
            else Alert.alert(t('Unlock when very close'),t(risk),[{text:t('Cancel'),style:'cancel'},{text:t('Disable'),onPress:save}]);
          }} trackColor={{true:p.accent}}/>
      </View>
      <Text style={[s.note,{color:p.muted}]}>When enabled, Unlock opens Velunivo. Airlock can still lock in the background.</Text>
      {value.unlockNear&&!value.foregroundUnlock&&<View style={s.row}>
        <Ionicons name="warning-outline" size={22} color={p.dark?'#FFB56D':'#994200'}/>
        <Text style={[s.note,{flex:1,color:p.text}]}>{t(risk)}</Text>
      </View>}
      {(value.lockFar||value.unlockNear)&&<>
        <View style={s.row}>
          <Ionicons name="walk-outline" size={22} color={p.accent}/>
          <Text style={{flex:1,color:p.text,fontWeight:'600'}}>Walking detection</Text>
          <Switch accessibilityLabel={t('Walking detection')} disabled={disabled}
            value={!!value.steps} onValueChange={enabled=>void stepDetection(enabled)} trackColor={{true:p.accent}}/>
        </View>
        <Text style={[s.note,{color:p.muted}]}>Recent steps can confirm a change in signal before Bluetooth drops. Steps stay on this phone and are never saved.</Text>
        {value.lockFar&&<Text style={[s.note,{color:p.muted}]}>Enable local ride notifications to get a warning if the connection drops before lock confirmation.</Text>}
      </>}
      {!switchable&&<Text style={[s.note,{color:p.muted}]}>Connect a paired scooter with authenticated Bluetooth to enable proximity controls.</Text>}
      <Text style={[s.note,{color:p.muted}]}>Works outside rides while connected. The signal must stay strong or weak for several readings.</Text>
      <Text style={[s.note,{color:p.dark?'#FFB56D':'#994200'}]}>{caution}</Text>
    </View>}
    {section!=='airlock'&&<View style={[styles.card,{backgroundColor:p.card}]}>
      <View style={s.row}>
        <Ionicons name="location-outline" size={22} color={p.accent}/>
        <Text style={[s.title,{color:p.text}]}>Trusted places</Text>
      </View>
      <Text style={[s.note,{color:p.muted}]}>Skip locking here when a ride ends. If a fresh location is inconclusive, check and lock the scooter yourself.</Text>
      {value.trusted.map(rule=>{
        const {placeId}=rule;
        const place=places.find(p=>p.id===placeId);
        return <MotionView {...motionProps('content')} key={placeId} style={[s.group,{backgroundColor:p.bg}]}>
          <View style={s.row}>
            <Text translate={!place} style={{flex:1,color:p.text,fontWeight:'700'}}>{place?.name??'Saved place removed'}</Text>
            <PressMotion accessibilityRole="button" disabled={disabled} accessibilityLabel={t('Remove trusted place')+' '+(place?.name??'')}
              onPress={()=>change(placeId,null)} style={[s.choice,{borderColor:p.line}]}>
              <Ionicons name="remove-circle-outline" size={20} color={p.text}/>
            </PressMotion>
          </View>
          {place&&<>
            <View style={s.controls}>
              {TRUST_RADII.map(radius=><PressMotion key={radius} disabled={disabled}
                accessibilityRole="radio" aria-checked={radius===rule.radius}
                accessibilityLabel={place.name+', '+radius+' m'} onPress={()=>change(placeId,{radius})}
                style={[s.choice,{backgroundColor:p.card,borderColor:radius===rule.radius?p.accent:p.line}]}>
                <Text style={{color:p.text,fontWeight:radius===rule.radius?'700':'400'}}>{radius+' m'}</Text>
              </PressMotion>)}
            </View>
            {Platform.OS!=='web'&&<View style={s.row}>
              <Text style={{color:p.text,flex:1}}>Also skip proximity locking</Text>
              <Switch accessibilityLabel={place.name+', '+t('Also skip proximity locking')} value={rule.proximity} disabled={disabled}
                onValueChange={proximity=>change(placeId,{proximity})} trackColor={{true:p.accent}}/>
            </View>}
          </>}
        </MotionView>;
      })}
      {!places.length&&<Text style={[s.note,{color:p.muted}]}>Save a place in Library to use it here.</Text>}
      {!!options.length&&<PressMotion style={s.row} disabled={disabled} accessibilityRole="button"
        accessibilityState={{expanded:adding}} onPress={()=>setAdding(!adding)}>
        <Ionicons name="add-circle-outline" color={p.accent} size={22}/>
        <Text style={{flex:1,fontWeight:'600',color:p.text}}>Add trusted place</Text>
        <Ionicons name={adding?'chevron-up':'chevron-down'} size={18} color={p.muted}/>
      </PressMotion>}
      {adding&&<MotionView {...motionProps('content')} style={[s.group,{backgroundColor:p.bg}]}>
        {options.map(place=><PressMotion key={place.id} disabled={disabled} style={s.row} accessibilityRole="button"
          onPress={()=>{
            setAdding(false);
            void store.save({...value,trusted:[...value.trusted,{placeId:place.id,radius:50,proximity:false}]});
          }}>
          <Ionicons name="pin-outline" size={18} color={p.accent}/>
          <Text translate={false} style={{flex:1,color:p.text}}>{place.name}</Text>
        </PressMotion>)}
      </MotionView>}
    </View>}
    {!!error&&<Text accessibilityRole="alert" style={{color:p.text}}>{error}</Text>}
  </>;
}
