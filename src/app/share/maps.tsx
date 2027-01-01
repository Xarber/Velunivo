// SPDX-License-Identifier: AGPL-3.0-only
import {FormViewport,phoneForm} from '../../components/KeyboardPage';
import Ionicons from '@expo/vector-icons/Ionicons';
import {router,useLocalSearchParams} from 'expo-router';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,Keyboard,ScrollView,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import Text from '../../components/LocalizedText';
import {Button,Field,styles,usePalette} from '../../components/ui';
import {importedJourney,invalidMapLink,resolveSharedAddress,routePoints,type MapsRoute} from '../../core/sharedMaps';
import type {RouteStop} from '../../core/itinerary';
import {t} from '../../i18n/core';
import {searchAddresses} from '../../services/api';
import {resolveMapRoute} from '../../services/mapImport';
import {useStore} from '../../services/store';
import {forgetMapLink,lookupMapLink,receiveMapLink} from '../../sharing/mapInbox';

type ImportState={route:MapsRoute; resolved:RouteStop[]; index:number};
function nextPoint(route:MapsRoute,resolved:RouteStop[]):ImportState {
  const values=resolved.slice();
  const points=routePoints(route);
  while (values.length<points.length){
    const {coordinate,label}=points[values.length];
    if(!coordinate)break;
    values.push({coordinate,label});
  }
  return {route,resolved:values,index:values.length};
}

function MatchAddress({initial,onChoose}:{initial:string;onChoose(point:RouteStop):void}){
  const p=usePalette();
  const {places}=useStore();
  const [query,setQuery]=useState(initial);
  const [loading,setLoading]=useState(true),[error,setError]=useState('');
  const request=useRef(0);
  const invalidate=useCallback(()=>{request.current++;},[]);
  const search=useCallback(async(text:string)=>{
    const current=++request.current;
    setLoading(true);setError('');
    try{
      const match=await resolveSharedAddress(text,places,searchAddresses);
      if(current!==request.current)return;
      if(match){onChoose(match);return;}
      setError('No matching address. Edit the place and search again.');
    }catch{if(current===request.current)setError('Address search unavailable');}
    finally{if(current===request.current)setLoading(false);}
  },[onChoose,places]);
  useEffect(()=>{
    // Defer to the next tick so Strict Mode cleanup cancels the first search.
    const timer=setTimeout(()=>void search(initial),0);
    return ()=>{clearTimeout(timer);invalidate();};
  },[search,initial,invalidate]);
  const submit=()=>{Keyboard.dismiss();void search(query);};
  return <>
    {loading?<Text accessibilityLiveRegion="polite" numberOfLines={2} style={{color:p.muted}}>{query}</Text>:
      <Field label={t('Address')} value={query} onChangeText={value=>{
        invalidate();setError('');setQuery(value);
      }} onSubmitEditing={submit} returnKeyType="search" maxLength={200}/>}
    {!!error&&<Text accessibilityRole="alert" style={{color:p.text}}>{error}</Text>}
    <Button title={t('Search')} onPress={submit} loading={loading} icon="search" disabled={query.trim().length<3}/>
  </>;
}

export default function MapsImport(){
  const {receipt}=useLocalSearchParams<{receipt?:string}>();
  return <ImportRoute key={receipt??'paste'} receipt={receipt}/>;
}
function ImportRoute({receipt}:{receipt?:string}){
  const p=usePalette(),{vehicleLocked,requestJourney,ready}=useStore();
  const [link]=useState(()=>lookupMapLink(receipt));
  const [input,setInput]=useState(''),[retry,setRetry]=useState(0);
  const [state,setState]=useState<ImportState>(),[problem,setError]=useState('');
  const submitting=useRef(false);
  const choose=useCallback((point:RouteStop)=>{
    setState(old=>old&&nextPoint(old.route,[...old.resolved,point]));
  },[]);
  useEffect(()=>{
    if(!link||!ready||vehicleLocked)return;
    const controller=new AbortController();
    void resolveMapRoute(link,controller.signal).then(route=>{
      if(!controller.signal.aborted)setState(nextPoint(route,[]));
    }).catch(e=>{if(!controller.signal.aborted)setError(e instanceof URIError?invalidMapLink:e.message||invalidMapLink);});
    return ()=>controller.abort();
  },[link,ready,vehicleLocked,retry]);
  const complete=state&&state.index===routePoints(state.route).length;
  const journey=useMemo(()=>{
    if(!complete||!state)return;
    try{return importedJourney(state.route,state.resolved);}catch{return null;}
  },[complete,state]);
  const error=problem||(journey===null?invalidMapLink:'');
  useEffect(()=>{
    if(!ready||vehicleLocked||!journey||submitting.current)return;
    submitting.current=true;
    forgetMapLink(receipt);
    requestJourney(journey);
    router.replace('/');
  },[journey,ready,receipt,requestJourney,vehicleLocked]);
  function cancel(){
    submitting.current=true;forgetMapLink(receipt);
    if(router.canGoBack())router.back();else router.replace('/');
  }
  const busy=!!link&&!vehicleLocked&&!error&&(!state||complete);
  const unresolved=state&&routePoints(state.route)[state.index];
  return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}>
    <FormViewport><ScrollView {...phoneForm} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={{padding:18,flexGrow:1,justifyContent:'center',alignItems:'center'}}>
      <View style={[styles.card,{width:'100%',maxWidth:540,gap:12,backgroundColor:p.card}]}>
        <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
          <Ionicons name="map-outline" size={27} color={p.accent}/>
          <Text accessibilityRole="header" style={{flex:1,fontWeight:'800',fontSize:24,color:p.text}}>Shared directions</Text>
        </View>
        {vehicleLocked?<Text style={{color:p.text}}>Finish your active ride first</Text>:
          !link?<><Text style={{color:p.muted}}>{invalidMapLink}</Text>
            <Field label={t('Maps link')} value={input} onChangeText={setInput} autoCapitalize="none" autoCorrect={false} keyboardType="url"/>
            <Button icon="navigate" title={t('Plan a ride')} disabled={!input.trim()} onPress={()=>{
              const path=receiveMapLink(input);
              if(path.includes('?'))router.replace(path as '/share/maps');else setError(invalidMapLink);
            }}/>
          </>:unresolved?<MatchAddress key={state.index} initial={unresolved.label} onChoose={choose}/>:null}
        {!!error&&<Text accessibilityRole="alert" style={{color:p.text}}>{error}</Text>}
        {busy?<ActivityIndicator accessibilityLabel={t('Shared directions')} color={p.accent}/>:
          !!link&&!!error&&!vehicleLocked&&<Button title={t('Try again')} icon="refresh" onPress={()=>{setError('');setState(undefined);setRetry(v=>v+1);}}/>}
        <Button title={t('Cancel')} icon="close" secondary onPress={cancel}/>
      </View>
    </ScrollView></FormViewport>
  </SafeAreaView>;
}
