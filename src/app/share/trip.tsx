import {useSpectatorActivity} from '../../services/useNavigationActivity';
import {PUBLIC_SERVER_WARNING} from '../../sharing/serverSelection';
import * as Crypto from 'expo-crypto';
import {clientPeerId} from '../../sharing/peerIdentity';
import {t} from '../../i18n/core';
import Text from '../../components/LocalizedText';
import React,{useState,useEffect,useMemo} from 'react';
import {View, ScrollView, Platform, Linking, useWindowDimensions} from 'react-native';
import {useLocalSearchParams,router,usePathname} from 'expo-router';
import {SafeAreaView,useSafeAreaInsets} from 'react-native-safe-area-context';
import RideMap from '../../components/RideMap';
import GlassSurface from '../../components/GlassSurface';
import {sharedTripLayout} from '../../core/adaptiveChrome';
import {Button,IconButton,usePalette} from '../../components/ui';
import PeerTransport from '../../sharing/PeerTransport';
import {PIN_PATTERN,SharedRoute,SharedProgress,previewRoute,TripMessage} from '../../sharing/model';
import {minutes} from '../../core/eta';
import {distanceLeft} from '../../core/rideView';
import {useStore} from '../../services/store';
export default function SharedTrip(){
 const {pin,cloud}=useLocalSearchParams<{pin:string;cloud?:string}>(),p=usePalette(),insets=useSafeAreaInsets(),{width,height}=useWindowDimensions(),{navigationOptions}=useStore();
 const valid=typeof pin==='string'&&PIN_PATTERN.test(pin),[connected,setConnected]=useState(false),[retry,setRetry]=useState(0),[status,setStatus]=useState(''),[route,setRoute]=useState<SharedRoute|null>(null),[progress,setProgress]=useState<SharedProgress|null>(null),[ended,setEnded]=useState(false),[now,setNow]=useState(()=>Date.now());
 const viewing=usePathname()==='/share/trip';
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[]);
 // Scoped to this viewing session, retained across transport retries; never a device identifier.
 const viewerId=useMemo(()=>typeof pin==='string' && PIN_PATTERN.test(pin)?clientPeerId('viewer',Crypto.getRandomBytes(16)):undefined,[pin]);
 const [publicServer,setPublicServer]=useState(cloud==='1');
 const [panelHeight,setPanelHeight]=useState(340);
 const frame=useMemo(()=>sharedTripLayout(width,height,insets,panelHeight),[width,height,insets,panelHeight]);
 const preview=useMemo(()=>route?previewRoute(route):null,[route]);
 const routes=useMemo(()=>preview?[preview]:[],[preview]);
 function receive(m:TripMessage){if(m.type==='route')setRoute(m.route);if(m.type==='progress'){setProgress(m.progress);setStatus('Receiving live trip updates');}if(m.type==='ended'){setEnded(true);setConnected(false);setStatus('Trip sharing ended');}}
 const stale=!progress||now-progress.updatedAt>20000||progress.updatedAt>now+30000;
 const usable=progress&&!stale&&!ended;
 const waiting=connected&&!ended&&(!route||!progress||status==='Reconnecting…'||status==='Connecting…'||status==='Connected · waiting for location')&&!/unavailable|timed out|interrupted|disconnected|lost|Retry/.test(status);
 const activityProps=useMemo(()=>({updatedAt:progress?.updatedAt,turn:t(stale?'Updates paused · last location may be outdated':'Viewing shared trip'),symbol:'flag.fill' as const,distance:progress?distanceLeft(progress.metersLeft,navigationOptions.unit):'—',arrival:progress?new Date(progress.arrivalAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'—',minutes:progress?minutes(progress.secondsLeft):'—',remaining:progress?distanceLeft(progress.metersLeft,navigationOptions.unit):'—'}),[stale,progress,navigationOptions.unit]);
 const spectatorActivity=useSpectatorActivity(connected&&viewing&&!ended&&!!progress&&navigationOptions.liveActivities,activityProps,`velunivo://share/trip?pin=${pin}${cloud==='1'?'&cloud=1':''}`);

 const close=()=>{setConnected(false);router.replace('/');};
 const heading=<View style={{flexDirection:'row',alignItems:'center',gap:6}}>
   <View style={{flex:1,gap:3}}>
     <Text accessibilityRole="header" style={{color:p.text,fontWeight:'800',fontSize:frame.unified?19:22}}>Live trip · full route</Text>
     <Text numberOfLines={frame.unified?undefined:2} style={{color:p.muted}}>
       {route?`${route.startLabel} → ${route.endLabel}`:'No location is requested from your device.'}
     </Text>
   </View>
   {!connected&&!ended&&<IconButton label={t('Close shared trip')} icon="close" onPress={close}/>}
 </View>;

 return <SafeAreaView edges={['left','right']} style={{flex:1,backgroundColor:p.bg}}>
  {connected&&viewing&&valid&&<PeerTransport key={`${pin}-${retry}`} role="viewer" pin={pin} viewerId={viewerId}
    forcePublic={cloud==='1'} onServer={setPublicServer} onMessage={receive} onStatus={setStatus}/>}
  <View style={{flex:1}}>
    <RideMap toolsTop={frame.top+(frame.unified?0:116)} scratchContext="home" routes={routes} selected={preview}
      positionLabel="Rider location" position={progress?.position||undefined} follow={false} overview fitPadding={frame.padding}/>
    {!frame.unified&&<GlassSurface expanded style={{position:'absolute',top:frame.top,left:frame.left,width:frame.column,
        maxHeight:(height-insets.top-insets.bottom)*.30,borderRadius:22}}>
      <ScrollView contentContainerStyle={{padding:14}}>{heading}</ScrollView>
    </GlassSurface>}
    <GlassSurface expanded onLayout={e=>setPanelHeight(e.nativeEvent.layout.height)}
      style={{position:'absolute',bottom:frame.side?undefined:frame.bottom,top:frame.side?frame.top:undefined,
        left:frame.left,width:frame.column,maxHeight:frame.maxHeight,borderRadius:24}}>
      <ScrollView contentContainerStyle={{padding:frame.unified?14:18,gap:12}}>
        {frame.unified&&heading}
        {!valid?<Text style={{color:p.text}}>Invalid sharing code.</Text>:!connected&&!ended?<><Text style={{color:p.muted}}>View the rider’s location, route and arrival estimate. Connect only if you trust this link. PeerJS signaling is used; peers may learn your network address.</Text>
          <Button title={t("View shared trip")} icon="people-outline" onPress={()=>{setConnected(true);setStatus('Connecting…');}}/>
        </>:<>
          <Text accessibilityRole="alert" style={{color:p.text}}>{ended?'Trip sharing ended':status}</Text>
          {progress&&<>
            <Text style={{color:p.text,fontSize:24,fontWeight:'800'}}>
              {usable?new Date(progress.arrivalAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'—'} <Text style={{fontSize:14}}>arrival</Text>
            </Text>
            <Text style={{color:p.text}}>{usable?`${minutes(progress.secondsLeft)} · ${distanceLeft(progress.metersLeft,navigationOptions.unit)} left`:'Updates paused · last location may be outdated'}</Text>
            <Text style={{color:p.muted,fontSize:12}}>Last update {new Date(progress.updatedAt).toLocaleTimeString()}</Text>
          </>}
          {!ended&&<Button title={t("Reconnect")} secondary icon="refresh" loading={waiting} onPress={()=>{setRetry(r=>r+1);setStatus('Reconnecting…');}}/>}
          <Button title={t("Close shared trip")} secondary icon="close" onPress={close}/>
        </>}
        {navigationOptions.developerMode&&!!spectatorActivity.status&&<Text style={{color:p.muted,fontSize:12}}>{spectatorActivity.status}</Text>}
        {publicServer&&<Text style={{color:p.dark?'#F7AA55':'#904900',fontSize:12}}>{PUBLIC_SERVER_WARNING}</Text>}
        {Platform.OS==='web'&&valid&&<Button title={t("Open in Velunivo app")} secondary icon="phone-portrait-outline" onPress={()=>void Linking.openURL(`velunivo://share/trip?pin=${pin}${cloud==='1'?'&cloud=1':''}`)}/>}
      </ScrollView>
    </GlassSurface>
  </View>
 </SafeAreaView>;
}
