// SPDX-License-Identifier: AGPL-3.0-only
import {useLocalSearchParams} from 'expo-router';
import React,{useMemo,useState} from 'react';
import {ActivityIndicator,FlatList,StyleSheet,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Faces,PreviewMap} from '../../../components/LibraryPreview';
import Text from '../../../components/LocalizedText';
import {usePreviewWindow,PreviewRow} from '../../../components/PreviewWindow';
import MemoryReplay from '../../../components/MemoryReplay';
import MotionView from '../../../components/MotionView';
import {Button,IconButton,styles,usePalette} from '../../../components/ui';
import {memoryTrack} from '../../../core/libraryPreview';
import type {RideMemory} from '../../../core/memories';
import {sampleMemories} from '../../../core/sampleData';
import {formatBytes} from '../../../core/storageUsage';
import {languageTag,t} from '../../../i18n/core';
import {getMemoryState,removeMemory,savedMemories,subscribeMemories} from '../../../services/memories';
import {goBack} from '../../../services/navigation';
import {useSampleData} from '../../../services/sampleData';
import {useCollection,useRideSummaries} from '../../../services/useCollection';

export default function Memories(){
  const {id}=useLocalSearchParams<{id?:string}>();
  return <MemoryCollection key={id} id={id}/>;
}

function MemoryCollection({id}:{id?:string}){
  const sample=useSampleData(),p=usePalette();
  const [selected,setSelected]=useState<string|undefined>(id);
  const [deleting,setDeleting]=useState<string>();
  const [error,setError]=useState(false);
  const previewsInView=usePreviewWindow();
  const memories=useCollection(savedMemories,subscribeMemories);
  const items=useMemo(()=>sample.enabled?[...memories.items,...sampleMemories]:memories.items,
    [memories.items,sample.enabled]);
  const rides=useRideSummaries(memories.items.length>0&&!items.some(item=>item.id===selected));
  const current=items.find(item=>item.id===selected);

  async function erase(item:RideMemory){
    if(item.id.startsWith('sample-')||getMemoryState().memory?.id===item.id)return;
    try{setError(false);await removeMemory(item);setDeleting(undefined);}
    catch{setError(true);}
  }

  if(current)return <MemoryReplay key={current.id} memory={current} onBack={()=>setSelected(undefined)}/>;
  return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}>
    <FlatList {...previewsInView.props} contentContainerStyle={s.list} data={items} keyExtractor={item=>item.id}
      initialNumToRender={2} maxToRenderPerBatch={2} windowSize={3}
      ListHeaderComponent={<View style={s.header}>
        <IconButton label={t('Back to Library')} icon="chevron-back" onPress={()=>goBack('/offline')}/>
        <Text accessibilityRole="header" style={[styles.title,{color:p.text,flex:1}]}>Memories</Text>
      </View>}
      ListEmptyComponent={memories.failed?<Text accessibilityRole="alert" style={{color:p.text}}>Library could not be loaded.</Text>:
        !memories.loaded?<ActivityIndicator color={p.accent}/>:
        <Text style={{color:p.muted,lineHeight:21}}>Record Memories from an active group ride to keep received call audio, optional video and shared locations.</Text>}
      renderItem={({item,index})=>{
        const track=memoryTrack(item,rides.items);
        const bytes=item.media.reduce((total,m)=>total+m.bytes,0);
        const fake=item.id.startsWith('sample-');
        const open=deleting===item.id;
        return <View style={[styles.card,{backgroundColor:p.card,marginBottom:16,padding:15}]}>
          {track.length>1&&<PreviewRow rows={previewsInView.rows} index={index}><PreviewMap name={item.name} track={track}/></PreviewRow>}
          <View style={s.row}>
            {!!item.riders.length && <Faces riders={item.riders}/>}
            <Text style={{fontWeight:'600',color:p.muted,flexShrink:1}}>{fake?'Sample data':new Date(item.startedAt).toLocaleDateString(languageTag())}</Text>
            {bytes>0&&<Text style={{color:p.muted}}>{formatBytes(bytes)}</Text>}
          </View>
          <View style={{gap:4}}>
            <Text accessibilityRole="header" translate={false} style={{color:p.text,fontSize:19,fontWeight:'700'}}>{item.name}</Text>
            {!!item.riders.length&&<Text translate={false} numberOfLines={2} style={{color:p.muted,fontSize:14,lineHeight:19}}>
              {item.riders.map(r=>r.name).join(' · ')}
            </Text>}
          </View>
          {open ? <MotionView style={{gap:10}}>
            <Text style={{color:p.text}}>Delete this memory and its recordings?</Text>
            {error&&<Text accessibilityRole="alert" style={{color:p.dark?'#FFA79E':'#A12820'}}>Unable to delete memory.</Text>}
            <View style={s.row}>
              <View style={s.action}><Button title={t('Cancel')} icon="close" secondary onPress={()=>setDeleting(undefined)}/></View>
              <View style={s.action}><Button title={t('Delete')} icon="trash-outline" secondary onPress={()=>void erase(item)}/></View>
            </View>
          </MotionView>:<View style={s.row}>
            <View style={s.action}><Button title={t('Open memories')} icon="play-outline" secondary onPress={()=>setSelected(item.id)}/></View>
            {!fake&&<IconButton label={t('Delete memory')} icon="trash-outline" disabled={getMemoryState().memory?.id===item.id}
              onPress={()=>{setError(false);setDeleting(item.id);}}/>}
          </View>}
        </View>;
      }}/>
  </SafeAreaView>;
}

const s=StyleSheet.create({
  list:{padding:16,maxWidth:720,width:'100%',alignSelf:'center',paddingBottom:110},
  header:{flexDirection:'row',alignItems:'center',gap:12,marginBottom:18},
  row:{flexDirection:'row',gap:10,alignItems:'center',flexWrap:'wrap'},
  action:{flexGrow:1,flexBasis:120,minWidth:0,maxWidth:'100%'},
});
