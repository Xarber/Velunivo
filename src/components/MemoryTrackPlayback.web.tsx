// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {View} from 'react-native';
import MemoryMediaPlayer,{type MemoryPlayback} from './MemoryMediaPlayer';
import type {MemoryMedia} from '../core/memories';

type Props={media:MemoryMedia[];playback:MemoryPlayback;compact?:boolean};

export default function MemoryTrackPlayback({media,playback,compact=false}:Props){
  return <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
    {media.map(m=><View key={m.id} style={
      m.mime.startsWith('video/')?{width:compact?'100%':'48%'}:{position:'absolute',height:1,width:1,overflow:'hidden'}
    }>
      <MemoryMediaPlayer media={m} playback={playback}/>
    </View>)}
  </View>;
}
