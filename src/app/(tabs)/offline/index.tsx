// SPDX-License-Identifier: AGPL-3.0-only
import React,{useMemo,useState} from 'react';
import {FlatList,Platform,StyleSheet,useWindowDimensions,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {router} from 'expo-router';
import {usePreviewWindow,PreviewRow} from '../../../components/PreviewWindow';
import {ActionRow,RowGroup} from '../../../components/InsetRows';
import {LibraryPreview,type PreviewItem} from '../../../components/LibraryPreview';
import Text from '../../../components/LocalizedText';
import {styles,usePalette} from '../../../components/ui';
import {minutes} from '../../../core/eta';
import {routeLengths} from '../../../core/geo';
import {useBluetoothPreferences} from '../../../bluetooth/react';
import {metricVisible} from '../../../bluetooth/preferences';
import {libraryBattery,memoryTrack,previewCount} from '../../../core/libraryPreview';
import {journeyTitle} from '../../../core/places';
import {distanceLeft} from '../../../core/rideView';
import {sampleMemories,sampleMaps} from '../../../core/sampleData';
import {languageTag,t} from '../../../i18n/core';
import {subscribeMapDownloads} from '../../../services/mapDownloads';
import {savedMemories,subscribeMemories} from '../../../services/memories';
import {packs} from '../../../services/offline';
import {loadRoutePreviews,subscribeRoutes} from '../../../services/routeLibrary';
import {useCollection,useFocusedResource,useRideSummaries} from '../../../services/useCollection';
import {useSampleData} from '../../../services/sampleData';
import {useStore} from '../../../services/store';

const sections=[
  {key:'places',title:'Saved Places',icon:'location-outline',hint:'Save a favourite stop'},
  {key:'routes',title:'Saved Routes',icon:'bookmark-outline',hint:'Save a route or import GPX'},
  {key:'rides',title:'Recorded Rides',icon:'bicycle-outline',hint:'Record your first ride'},
  {key:'memories',title:'Memories',icon:'film-outline',hint:'Replay rides with your group'},
  {key:'maps',title:'Downloaded Maps',icon:'download-outline',hint:Platform.OS==='web'?'Offline map options':'Download a map area'},
] as const;
type Section=typeof sections[number];
type Key=Section['key'];

export default function Library(){
  const p=usePalette();
  const {places,ready,vehicleLocked,setRoutes,select,requestJourney,navigationOptions:n}=useStore();
  const {enabled}=useSampleData();
  const {preferences}=useBluetoothPreferences();
  const showBattery=metricVisible(preferences,'batteryPercent');
  const previewsInView=usePreviewWindow();
  const rides=useRideSummaries();
  const routeList=useFocusedResource({routes:[],count:0},loadRoutePreviews,subscribeRoutes,ready);
  const saved=routeList.items.routes;
  const memories=useCollection(savedMemories,subscribeMemories);
  const regions=useCollection(packs,subscribeMapDownloads);
  const [width,setWidth]=useState(0);
  const {fontScale}=useWindowDimensions();
  const routes=useMemo(()=>saved.slice(0,previewCount).map(route=>({
    route,meters:routeLengths(route.coordinates).at(-1),
  })),[saved]);
  const allMemories=enabled?[...memories.items,...sampleMemories]:memories.items;
  const allMaps=enabled?[...regions.items,...sampleMaps]:regions.items;
  const count:Record<Key,number>={places:places.length,routes:routeList.items.count,rides:rides.items.length,
    memories:allMemories.length,maps:allMaps.length};
  const availability={places:{loaded:ready,failed:false},routes:routeList,rides,memories,maps:regions};
  const open=(key:Key)=>router.push(`/offline/${key}`);
  const sampleLabel=(id:string)=>id.startsWith('sample-')?t('Sample')+' · ':'';

  function previews(key:Key):PreviewItem[]{
    switch(key){
      case 'places':return places.slice(0,previewCount).map(place=>({
        id:place.id,name:place.name,place:place.coordinate,detail:place.address,
        action:'Go here',icon:'navigate-outline',disabled:vehicleLocked,
        onPress:()=>{
          requestJourney({start:[0,0],startCurrent:true,end:place.coordinate,startLabel:'Current location',
            endLabel:place.address,requestedAt:Date.now()});
          router.navigate('/');
        },
      }));
      case 'routes':return routes.map(({route:r,meters})=>({
        id:r.id,name:journeyTitle(r.startLabel,r.endLabel,r.name,r.savedAt),route:r,
        detail:meters===undefined?'':distanceLeft(meters,n.unit),action:'Open',icon:'navigate-outline',disabled:vehicleLocked,
        onPress:()=>{setRoutes([r]);select(r);router.navigate('/');},
      }));
      case 'rides':return rides.items.slice(0,previewCount).map(r=>{
        const finish=r.endedAt??r.lastFixAt;
        const battery=libraryBattery(r,showBattery);
        const date=Number.isFinite(r.startedAt)?new Date(r.startedAt).toLocaleDateString(languageTag(),{day:'numeric',month:'short'}):undefined;
        const detail=[distanceLeft(r.meters,n.unit),finish&&finish>r.startedAt?minutes((finish-r.startedAt)/1000):null,
          battery!==undefined?`${battery}%`:null].filter(Boolean).join(' · ');
        return {id:r.id,name:journeyTitle(r.startLabel,r.endLabel,r.name,r.startedAt),track:r.preview,detail,date,
          action:'Replay',icon:'play-outline',disabled:vehicleLocked||!r.samples||r.status==='recording',
          onPress:()=>router.push({pathname:'/offline/replay',params:{id:r.id}})};
      });
      case 'memories':return allMemories.slice(0,previewCount).map(m=>({
        id:m.id,name:m.name,track:memoryTrack(m,rides.items),riders:m.riders,
        detail:sampleLabel(m.id)+new Date(m.startedAt).toLocaleDateString(languageTag())+' · '+m.riders.length+' '+t('riders'),
        action:'Open memories',icon:'play-outline',onPress:()=>router.push({pathname:'/offline/memories',params:{id:m.id}}),
      }));
      case 'maps':return allMaps.slice(0,previewCount).map(m=>({
        id:m.id,name:m.name,bounds:m.bounds,detail:sampleLabel(m.id)+(m.bytes/1000000).toFixed(1)+' MB · '+Math.round(m.percentage)+'%',
        action:'Open',icon:'map-outline',onPress:()=>open('maps'),
      }));
    }
  }

  // Empty collections remain useful destinations, grouped in their original
  // order. A section with content gets its own horizontal rail.
  const groups:Section[][]=[];
  for(const section of sections){
    const previous=groups.at(-1);
    if(!count[section.key] && previous && !count[previous[0].key])previous.push(section);
    else groups.push([section]);
  }
  const failed=sections.some(s=>availability[s.key].failed);
  return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}>
    <FlatList {...previewsInView.props} data={groups} keyExtractor={group=>group[0].key} initialNumToRender={2}
      maxToRenderPerBatch={1} windowSize={3} contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false} contentContainerStyle={s.list}
      ListHeaderComponent={<View onLayout={e=>setWidth(Math.floor(e.nativeEvent.layout.width))}>
        <Text accessibilityRole="header" style={[styles.title,{color:p.text}]}>Library</Text>
      </View>}
      ListFooterComponent={failed?<Text accessibilityRole="alert" style={{color:p.dark?'#FFA79E':'#A12820'}}>Library could not be loaded.</Text>:null}
      renderItem={({item:group,index})=>{
        const section=group[0];
        if(count[section.key])return <PreviewRow rows={previewsInView.rows} index={index}><LibraryPreview {...{width,fontScale}} title={section.title} icon={section.icon}
          count={count[section.key]} items={previews(section.key)} open={()=>open(section.key)}/></PreviewRow>;
        return <RowGroup>{group.map(({key,title,icon,hint},index)=>
          <ActionRow key={key} separated={index>0} title={title} icon={icon}
            subtitle={availability[key].loaded&&!availability[key].failed?hint:undefined} onPress={()=>open(key)}/>
        )}</RowGroup>;
      }}/>
  </SafeAreaView>;
}
const s=StyleSheet.create({
  list:{padding:20,paddingBottom:40,gap:18,maxWidth:1100,width:'100%',alignSelf:'center'},
});
