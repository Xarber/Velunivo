// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import React,{useState} from 'react';
import {Alert,Platform,StyleSheet,Switch,View} from 'react-native';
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
export default function ProximitySettings({id}:{id:string}){
  const p=usePalette(),{places}=useStore();
  const session=bluetoothBridge.verifiedM365(id),serial=bluetoothBridge.association(id)?.identity.serial;
  const {store,state:{value,ready,saving,error}}=useProximitySettings(serial);
  const [adding,setAdding]=useState(false);
  if(!store)return null;
  const switchable=!!session?.setProximityMonitoring;
  const disabled=!ready||saving;
  const options=places.filter(place=>!value.trusted.some(t=>t.placeId===place.id));
  const caution='Signal strength can change through walls or in a pocket. The scooter may unlock unexpectedly or stay unlocked if it disconnects. Check it before leaving.';
  function toggle(key:'lockFar'|'unlockNear',enabled:boolean){
    const commit=()=>void store?.save({...value,[key]:enabled});
    if(!enabled)return commit();
    Alert.alert(t('Experimental proximity controls'),t(caution),[
      {text:t('Cancel'),style:'cancel'},{text:t('Enable'),onPress:commit},
    ]);
  }
  function change(placeId:string,patch:Partial<TrustedStop>|null){
    const trusted=patch?value.trusted.map(t=>t.placeId===placeId?{...t,...patch}:t)
      :value.trusted.filter(t=>t.placeId!==placeId);
    void store?.save({...value,trusted});
  }
  return <>
    {Platform.OS!=='web'&&<View style={[styles.card,{backgroundColor:p.card}]}>
      <View style={s.row}>
        <Ionicons name="bluetooth-outline" size={22} color={p.accent}/>
        <Text style={[s.title,{color:p.text}]}>Experimental proximity controls</Text>
      </View>
      {([['lockFar','Lock when far away'],['unlockNear','Unlock when very close']] as const).map(([key,title])=>
        <View key={key} style={s.row}>
          <Text style={{flex:1,color:p.text,fontWeight:'600'}}>{title}</Text>
          <Switch accessibilityLabel={t(title)} disabled={disabled||(!switchable&&!value[key])} value={value[key]}
            onValueChange={on=>toggle(key,on)} trackColor={{true:p.accent}}/>
        </View>)}
      {!switchable&&<Text style={[s.note,{color:p.muted}]}>Connect a paired scooter with authenticated Bluetooth to enable proximity controls.</Text>}
      <Text style={[s.note,{color:p.muted}]}>Works outside rides, including in the background when fresh signal readings are available. Stay connected at 2 km/h or less.</Text>
      <Text style={[s.note,{color:p.dark?'#FFB56D':'#994200'}]}>{caution}</Text>
    </View>}
    <View style={[styles.card,{backgroundColor:p.card}]}>
      <View style={s.row}>
        <Ionicons name="location-outline" size={22} color={p.accent}/>
        <Text style={[s.title,{color:p.text}]}>Trusted places</Text>
      </View>
      <Text style={[s.note,{color:p.muted}]}>Skip automatic locking here when a ride ends. Without a recent, accurate location inside the radius, locking still applies.</Text>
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
                accessibilityRole="radio" accessibilityState={{checked:radius===rule.radius}}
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
      {!!error&&<Text accessibilityRole="alert" style={{color:p.text}}>{error}</Text>}
    </View>
  </>;
}
