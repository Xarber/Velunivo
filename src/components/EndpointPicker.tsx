import {extractMapLink} from '../../server/shared/mapLinks';
import {useCoordinateActivity} from '../services/useCoordinateActivity';
import {coordinateLabel} from '../services/coordinateLabels';
import {parseCoordinate} from '../core/geo';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import { useStore } from '../services/store';
import {addressChoices} from '../core/addressChoices';
import { searchPlaces } from '../core/places';
import React, { useRef, useState, useEffect,useCallback } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import {Platform,ActivityIndicator,Keyboard, TextInput, View, Pressable, useWindowDimensions} from 'react-native';
import { Button, IconButton, usePalette, styles } from './ui';
import { Coord } from '../core/types';
import { searchAddresses, AddressResult } from '../services/api';
export default function EndpointPicker({ label, value, onChange, onSelect, onMapsLink, onMap, onLocation, onFocus, origin, showLocation = true, disabled = false, compact = false }: { label: string; value: string; onChange(v: string): void; onSelect(label: string, coordinate: Coord): void; onMap(): void; onMapsLink?(url:string):void; origin?:Coord; onLocation?(): void; disabled?: boolean; onFocus?(target:TextInput|null): void; showLocation?: boolean; compact?:boolean }) {
  const resolving=useCoordinateActivity(value);
  let coordinates=false;try{parseCoordinate(value);coordinates=true;}catch{}
  const { places, addPlace, navigationOptions } = useStore();
  const {width,height,fontScale}=useWindowDimensions();
  const short=compact && width>height && height<525 && fontScale<=1.3;
  const p = usePalette(), [browsePlaces,setBrowsePlaces]=useState(false), [results, setResults] = useState<AddressResult[]>([]), [focused, setFocused] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const choices=React.useMemo(()=>addressChoices(results,places,origin,navigationOptions.unit),
    [results,places,origin,navigationOptions.unit]);
  const coordinateBusy=resolving||(coordinates&&busy);
  const savedMatches = focused ? searchPlaces(places, browsePlaces || value === 'Current location' ? '' : value) : [];
  const focusId=useRef(0),blurTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const debounce=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),inFlight=useRef<{id:number;query:string;controller:AbortController}|null>(null);
  useEffect(()=>()=>{clearTimeout(blurTimer.current);inFlight.current?.controller.abort();},[]);
  const searchId = useRef(0), input = useRef<TextInput>(null);
  function invalidate() { inFlight.current?.controller.abort(); searchId.current++; setResults([]); setBusy(false); setError(''); }
  function dismiss() { input.current?.blur(); Keyboard.dismiss(); setFocused(false); setBrowsePlaces(false); }
  const selectCallback=useRef(onSelect);useEffect(()=>{selectCallback.current=onSelect;},[onSelect]);
  const search=useCallback(async()=>{ clearTimeout(debounce.current);if(inFlight.current?.query===value&&inFlight.current.id===searchId.current)return;inFlight.current?.controller.abort();const id = ++searchId.current;const controller=new AbortController();inFlight.current={id,query:value,controller};let timeout:ReturnType<typeof setTimeout>|undefined; setBusy(true); setError(''); setResults([]); try { let coordinate:Coord|undefined;try{coordinate=parseCoordinate(value);}catch{}if(coordinate){const label=await coordinateLabel(coordinate,places);if(id===searchId.current){input.current?.blur();Keyboard.dismiss();setFocused(false);setBrowsePlaces(false);selectCallback.current(label,coordinate);}return;}const found = await Promise.race([searchAddresses(value,controller.signal),new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(new Error('Address search timed out. Try again.')),20000);})]); if (id !== searchId.current) return; setResults(found); if (!found.length) setError('No matching address. Add a city or choose on the map.'); } catch (e) { if (id === searchId.current) setError(e instanceof Error ? e.message : String(e)); } finally {clearTimeout(timeout);controller.abort();if(inFlight.current?.id===id)inFlight.current=null;if (id === searchId.current) setBusy(false); } },[value,places]);
  // Request generation is deliberately advanced during cleanup to discard late results.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(()=>{if(!focused||disabled||browsePlaces||value.trim().length<3||value==='Current location')return;debounce.current=setTimeout(()=>void search(),1000);return()=>{clearTimeout(debounce.current);inFlight.current?.controller.abort();searchId.current++;setBusy(false);};},[value,focused,disabled,browsePlaces,search]);
  return <View style={{ gap: compact?0:8 }}>{!compact&&<Text style={{ color: p.muted, fontSize: 12, fontWeight: '700' }}>{label.toUpperCase()}</Text>}<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: compact?0:16, paddingRight: 0, backgroundColor: compact?'transparent':p.card, borderWidth: compact?0:1, borderColor: p.line }}>{coordinateBusy&&<ActivityIndicator size="small" color={p.muted} style={{marginLeft:compact?8:12}}/>}<TextInput ref={input} selection={Platform.OS==='android'&&compact&&!focused?{start:0,end:0}:undefined} disableFullscreenUI={compact} accessibilityLabel={t(label)} placeholder={compact?label:t("Address, place or coordinates")} placeholderTextColor={p.muted} value={value==='Current location'?t(compact?'My location':value):value} selectTextOnFocus={value==='Current location'} editable={!disabled} onFocus={() => { focusId.current++;clearTimeout(blurTimer.current);setFocused(true); setBrowsePlaces(true);onFocus?.(input.current); }} onBlur={()=>{const id=++focusId.current;blurTimer.current=setTimeout(()=>{if(focusId.current===id)setFocused(false);},180);}} onChangeText={v => { invalidate();setBrowsePlaces(false);const shared=onMapsLink&&extractMapLink(v);if(shared){dismiss();onMapsLink?.(shared);return;}onChange(v); }} {...(Platform.OS==='web'?{blurOnSubmit:false}:{submitBehavior:'submit' as const})} onSubmitEditing={() => {setFocused(true);setBrowsePlaces(false);void search();}} returnKeyType="search" style={[styles.field, { flex: 1, minWidth: 0, color: coordinateBusy?p.muted:p.text, borderWidth: 0,fontSize:16,paddingHorizontal:compact?4:12 }]} />{busy&&!coordinateBusy&&<ActivityIndicator size="small" color={p.accent}/>}<Pressable accessibilityRole="button" accessibilityLabel={t(`Pick ${label} on map`)} disabled={disabled} onPress={()=>{invalidate();dismiss();onMap();}} style={{width:44,minHeight:48,alignItems:'center',justifyContent:'center',backgroundColor:'transparent'}}><Ionicons name="map-outline" size={21} color={p.accent}/></Pressable></View>
    {focused && showLocation && onLocation && !results.length && <Button title={t("Use my location")} secondary disabled={disabled} icon="locate" onPress={() => { invalidate(); dismiss(); onLocation(); }} />}
    {savedMatches.length > 0 && <Text style={{color:p.muted,fontSize:12,fontWeight:'700',marginTop:focused&&showLocation&&onLocation?16:8,marginBottom:8}}>SAVED PLACES</Text>}
    {savedMatches.map(r=><Pressable key={r.id} accessibilityRole="button" accessibilityLabel={t(`Choose saved place ${r.name}`)} onPress={()=>{invalidate();dismiss();onSelect(r.name,r.coordinate);}} style={{padding:12,borderRadius:16,backgroundColor:p.card,gap:4}}><Text numberOfLines={1} style={{color:p.text,fontWeight:'700'}}>{r.name}</Text><Text numberOfLines={2} style={{color:p.muted,fontSize:12}}>{r.address}</Text></Pressable>)}
    {choices.map(({key, result:r, saved, hint}) => (
      <View key={key} style={{flexDirection:'row',alignItems:'center',gap:4,backgroundColor:p.card,
        borderRadius:16,marginTop:compact?4:0,paddingHorizontal:10,paddingVertical:short?5:9}}>
        <Pressable accessibilityRole="button" accessibilityLabel={[r.label,hint].filter(Boolean).join(' · ')}
          disabled={disabled} onPress={() => { invalidate(); dismiss(); onSelect(r.label, r.coordinate); }}
          style={({pressed})=>({flex:1,minWidth:0,minHeight:44,justifyContent:'center',gap:2,opacity:pressed?0.72:1})}>
          <Text translate={false} numberOfLines={short?1:2} style={{color:p.text,fontWeight:'700',fontSize:16}}>{r.name}</Text>
          {!!hint && <Text translate={false} style={{fontWeight:'600',fontSize:12,color:p.accent}}>{hint}</Text>}
          {r.address!==r.name && <Text translate={false} numberOfLines={short?1:undefined}
            style={{color:p.muted,fontSize:12,lineHeight:17}}>{r.address}</Text>}
        </Pressable>
        <IconButton label={[t(`Save ${r.name} to places`),hint].filter(Boolean).join(' · ')}
          icon={saved?'bookmark':'bookmark-outline'} disabled={disabled||saved}
          onPress={()=>addPlace({name:r.name,address:r.label,coordinate:r.coordinate})}/>
      </View>
    ))}
    {!!error && <Text accessibilityRole="alert" style={{ color: '#C75A36' }}>{error}</Text>}
  </View>;
}
