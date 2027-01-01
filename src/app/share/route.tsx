// SPDX-License-Identifier: AGPL-3.0-only
import {t} from '../../i18n/core';
import Text from '../../components/LocalizedText';
import React,{useMemo,useState} from 'react';
import {View, Platform, Linking, ScrollView, useWindowDimensions} from 'react-native';
import {useLocalSearchParams,router} from 'expo-router';
import {SafeAreaView} from 'react-native-safe-area-context';
import RideMap from '../../components/RideMap';
import {Button,usePalette,styles} from '../../components/ui';
import {appRouteLink,readRouteLink} from '../../sharing/routeLinks';
import {forgetTrack,lookupTrack} from '../../sharing/trackInbox';
import {useStore} from '../../services/store';
import {distanceLeft} from '../../core/rideView';
import {cumulative} from '../../core/geo';

export default function SharedRoute(){
  const {v,start,end,from,to,stops,receipt,'#':hash}=useLocalSearchParams();
  const p=usePalette(),{requestJourney,vehicleLocked,navigationOptions}=useStore();
  const {height,width}=useWindowDimensions(),wide=width>height && width>=510;
  const [unavailable,setUnavailable]=useState(false);
  const fragment=useMemo(()=>Platform.OS==='web'?(hash || (typeof window==='undefined'?'':window.location.hash.slice(1))):
    lookupTrack(receipt),[receipt,hash]);
  const journey=useMemo(()=>readRouteLink({v,start,end,from,to,stops},fragment),[v,start,end,from,to,stops,fragment]);
  const track=journey?.sharedTrack;
  const tracks=useMemo(()=>track?[track]:[],[track]);
  const distance=useMemo(()=>track?cumulative(track.coordinates).at(-1):undefined,[track]);
  function exit(){
    forgetTrack(receipt);
    router.replace('/');
  }
  return <SafeAreaView style={{flex:1,backgroundColor:p.bg,flexDirection:wide?'row':'column'}}>
    {journey&&<View style={{flex:1}}>
      <RideMap toolsTop={10} scratchContext="home" routes={tracks} selected={track??null}
        startPoint={journey.start} endPoint={journey.end} planningStops={journey.stops}
        fitPadding={{top:54,left:40,right:48,bottom:40}}/>
    </View>}
    <ScrollView style={{flexGrow:journey?0:1,maxHeight:wide||!journey?'100%':'62%',width:wide&&journey?(width<660?'51%':'45%'):'100%'}}
      contentContainerStyle={[styles.card,{backgroundColor:p.card}]}>
      <Text accessibilityRole="header" style={{color:p.text,fontSize:24,fontWeight:'800'}}>Shared route</Text>
      {journey ? <>
        <Text translate={false} style={{color:p.text,fontWeight:'600'}}>
          {journey.startLabel} → {journey.endLabel}{distance!=null?' · '+distanceLeft(distance,navigationOptions.unit):''}
        </Text>
        <Text style={{color:p.muted}}>{track?'Follow the original path and stops. Start the ride when you’re ready.':
          'This older link only contains locations. Plan a new route between them on this device.'}</Text>
        <Button title={t(vehicleLocked?'Finish your active ride first':track?'Use shared route':'Plan on this device')}
          icon="navigate-outline" disabled={vehicleLocked} onPress={()=>{
            requestJourney({...journey,requestedAt:Date.now()});exit();
          }}/>
        {Platform.OS==='web'&&<Button title={t('Open in Velunivo app')} icon="phone-portrait-outline" secondary
          onPress={()=>void Linking.openURL(appRouteLink(journey,fragment)).catch(()=>setUnavailable(true))}/>}
        {unavailable&&<Text accessibilityRole="alert" style={{color:p.muted}}>Could not open Velunivo. Continue here in your browser.</Text>}
      </>:<Text accessibilityRole="alert" style={{color:p.muted}}>
        This route link is incomplete or invalid. Ask the sender to share it again.
      </Text>}
      <Button title={t('Back to Explore')} secondary onPress={exit}/>
    </ScrollView>
  </SafeAreaView>;
}
