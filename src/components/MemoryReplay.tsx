// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useMemo,useState} from 'react';
import {View,Image,StyleSheet,useWindowDimensions} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type {RideMemory,MemoryLocation} from '../core/memories';
import {memoryTimeline,memoryLocationAt,memoryMediaAt} from '../core/memoryReplay';
import {replayMediaPlacement} from '../core/replayLayout';
import {replayLocations} from '../services/memories';
import {sampleMemoryLocations} from '../core/sampleData';
import {riderInitials} from '../groups/model';
import {useGroupClock} from '../groups/useGroupClock';
import {useReplayClock} from '../services/useReplayClock';
import {useReplayPath} from '../services/useReplayPath';
import RideMap from './RideMap';
import ReplayDock,{ReplayMapLayer,useReplayLayout} from './ReplayDock';
import MemoryTrackPlayback from './MemoryTrackPlayback';
import Text from './LocalizedText';
import {usePalette} from './ui';
import {t} from '../i18n/core';

type Locations={points:MemoryLocation[];incomplete:boolean};
const empty:MemoryLocation[]=[];
export default function MemoryReplay({memory,onBack}:{memory:RideMemory;onBack():void}){
  const p=usePalette();
  const [locations,setLocations]=useState<Locations>(),[attempt,retry]=useState(0),[error,setError]=useState('');
  const sample=memory.id.startsWith('sample-memory-');
  const timeline=useMemo(()=>memoryTimeline(memory,locations?.points??empty),[memory,locations]);
  const clock=useReplayClock(timeline.duration),{active,focused,playing,rate,elapsed}=clock;
  const layout=useReplayLayout('memory-replay',focused);
  const now=useGroupClock(active),at=timeline.start+elapsed;
  useEffect(()=>{
    if(!focused||locations)return;
    let current=true;
    async function read(){
      const result=sample?{points:sampleMemoryLocations(memory),incomplete:false}
        :await replayLocations(memory,()=>current);
      if(result&&current)setLocations(result);
    }
    void read().catch(()=>{if(current)setError('Memory locations could not be loaded.');});
    return ()=>{current=false;};
  },[memory,sample,attempt,focused,locations]);

  const own=useMemo(()=>timeline.tracks.find(track=>track.rider.id===memory.ownerId)?.locations??[],[timeline,memory.ownerId]);
  const fallback=useMemo(()=>memory.preview?.length?[memory.preview]:undefined,[memory.preview]);
  const {routes,route,trace,path}=useReplayPath(own,fallback,memory.id,memory.name,focused&&!sample);
  const riders=useMemo(()=>timeline.tracks.map((track,order)=>{
    const point=memoryLocationAt(track.locations,at);
    const position=point && track.rider.id===memory.ownerId?path.positionAt(at):point?.coordinate;
    return {...track.rider,order,position:position??null,updatedAt:now-(at-(point?.at??timeline.start)),voice:false};
  }),[timeline,at,now,path,memory.ownerId]);
  const media=useMemo(()=>timeline.tracks.flatMap(track=>memoryMediaAt(track.media,at)),[timeline,at]);
  const {fontScale}=useWindowDimensions();
  const placement=replayMediaPlacement(layout.panel,media.filter(clip=>clip.mime.startsWith('video/')).length,fontScale);
  const playback=useMemo(()=>({at,playing,rate}),[at,playing,rate]);
  return <View style={{flex:1,backgroundColor:p.bg}} onLayout={layout.onLayout}>
    <ReplayMapLayer covered={layout.covered}>
      {focused&&<RideMap toolsTop={layout.insets.top+16} toolsRight={layout.insets.right+12} routes={routes} selected={route} trace={trace}
        groupRiders={riders} follow={false} fitPadding={layout.padding}/>}
    </ReplayMapLayer>
    <ReplayDock title={memory.name} clock={clock} layout={layout} backLabel="Back to Memories" onBack={onBack}
      clipWidth={placement.width} scrollMedia={placement.scroll}
      playbackMedia={active&&media.length>0?<MemoryTrackPlayback media={media} playback={playback} compact={!!placement.width}/>:null}
      loading={!locations&&!error} error={error} retry={()=>{setError('');retry(v=>v+1);}}>
      {sample&&<Text style={{color:p.muted,fontSize:12}}>Sample data · stored only on this device</Text>}
      {layout.expanded&&path.local>0&&<Text style={{color:p.muted,fontSize:13}}>Street alignment is estimated. Your recorded distance is unchanged.</Text>}
      {locations?.incomplete&&<Text accessibilityRole="alert" style={{color:p.muted}}>Some recorded locations are missing.</Text>}
      {layout.expanded&&<View style={{gap:4}}>
        <Text accessibilityRole="header" style={{color:p.text,fontSize:16,fontWeight:'700'}}>{t('Group riders')} · {timeline.tracks.length}</Text>
        {timeline.tracks.map(({rider,media})=><View key={rider.id} style={[s.person,{borderBottomColor:p.line}]}>
          <View style={[s.photo,{backgroundColor:p.line}]}>
            {rider.photo?<Image source={{uri:rider.photo}} style={s.photo}/>:<Text translate={false}
              style={{fontWeight:'700',fontSize:13,color:p.text}}>{riderInitials(rider.name.replace(/^Sample · /,''))}</Text>}
          </View>
          <View style={{flex:1,gap:3}}>
            <Text translate={false} numberOfLines={2} style={{color:p.text,fontWeight:'600'}}>{rider.name}</Text>
            {!media.length&&<Text style={{color:p.muted,fontSize:12}}>No media recorded</Text>}
          </View>
          {media.some(c=>c.mime.startsWith('audio/'))&&<Ionicons name="mic-outline" size={18} color={p.accent} accessibilityLabel={t('Recorded audio')}/>}
          {media.some(c=>c.mime.startsWith('video/'))&&<Ionicons name="videocam-outline" size={18} color={p.accent} accessibilityLabel={t('Recorded video')}/>}
        </View>)}
      </View>}
    </ReplayDock>
  </View>;
}
const s=StyleSheet.create({
  photo:{width:36,height:36,borderRadius:18,overflow:'hidden',alignItems:'center',justifyContent:'center'},
  person:{paddingVertical:10,flexDirection:'row',alignItems:'center',gap:10,borderBottomWidth:StyleSheet.hairlineWidth},
});
