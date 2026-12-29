// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {StyleSheet,View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type {RecordedRide} from '../core/recordings';
import {markerTime,replayTime} from '../core/playback';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import PressMotion from './PressMotion';
import {usePalette} from './ui';

type Icon=React.ComponentProps<typeof Ionicons>['name'];
export function ReplayValue({icon,label,value}:{icon:Icon;label:string;value:string}){
  const p=usePalette();
  return <View style={[s.row,{flexWrap:'wrap'}]}>
    <Ionicons name={icon} size={18} color={p.accent}/>
    <Text style={{flexGrow:1,color:p.muted}}>{label}</Text>
    <Text translate={false} style={[s.time,{color:p.text}]}>{value}</Text>
  </View>;
}

type BookmarksProps={ride:RecordedRide;duration:number;seek(ms:number):void};
export function ReplayBookmarks({ride,duration,seek}:BookmarksProps){
  const p=usePalette();
  if(!ride.bookmarks?.length)return null;
  return <View style={{gap:5}}>
    <Text accessibilityRole="header" style={{color:p.text,fontSize:16,fontWeight:'700'}}>Ride bookmarks</Text>
    {ride.bookmarks.map(mark=>{
      const at=markerTime(ride.startedAt,mark.timestamp,duration);
      if(at===null)return <Text key={mark.id} translate={false} style={{color:p.muted}}>{mark.name}</Text>;
      return <PressMotion key={mark.id} accessibilityRole="button"
        accessibilityLabel={t('Jump to bookmark')+' · '+mark.name+' · '+replayTime(at)}
        style={[s.row,{backgroundColor:p.card,borderColor:p.line,borderWidth:1,borderRadius:14,paddingHorizontal:10}]}
        onPress={()=>seek(at)}>
        <Ionicons name="bookmark" color={p.accent} size={17}/>
        <Text translate={false} style={{color:p.text,flex:1,fontWeight:'500'}}>{mark.name}</Text>
        <Text translate={false} style={[s.time,{color:p.accent}]}>{replayTime(at)}</Text>
        <Ionicons name="play" color={p.accent} size={15}/>
      </PressMotion>;
    })}
  </View>;
}

const s=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:8,minHeight:44,paddingVertical:6},
  time:{fontSize:14,fontWeight:'600',fontVariant:['tabular-nums'],flexShrink:1},
});
