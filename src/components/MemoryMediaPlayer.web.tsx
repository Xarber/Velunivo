// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useRef,useState} from 'react';
import {memoryMediaURL} from '../services/memoryMedia';
import type {MemoryMedia} from '../core/memories';
import {mediaClock} from '../core/memoryReplay';
import {usePalette} from './ui';
import Text from './LocalizedText';

export interface MemoryPlayback {at:number;playing:boolean;rate:number;}
type Props={media:MemoryMedia;playback?:MemoryPlayback};

function sync(player:HTMLMediaElement|null,media:MemoryMedia,clock?:MemoryPlayback){
  if(!player||!clock)return;
  const time=mediaClock(media,clock.at);
  if(player.readyState>0&&Math.abs(player.currentTime-time)>(clock.playing ? .4 : .03))player.currentTime=time;
  if(player.playbackRate!==clock.rate)player.playbackRate=clock.rate;
  if(!clock.playing&&!player.paused)player.pause();
  else if(clock.playing&&player.paused&&!player.ended)void player.play().catch(()=>{});
}
function Track({media,playback,uri,failed}:Props&{uri:string;failed():void}){
  const element=useRef<HTMLMediaElement|null>(null);
  useEffect(()=>{
    const player=element.current;
    return ()=>{player?.pause();};
  },[]);
  useEffect(()=>sync(element.current,media,playback),[media,playback]);
  const props={src:uri,controls:!playback,onLoadedMetadata:()=>sync(element.current,media,playback),onError:failed};
  return media.mime.startsWith('video/')?
    <video {...props} ref={v=>{element.current=v;}} playsInline style={{width:'100%',maxHeight:180,borderRadius:16}}/>:
    <audio {...props} ref={v=>{element.current=v;}} style={{width:'100%'}}/>;
}

export default function MemoryMediaPlayer({media,playback}:Props){
  const p=usePalette();
  const [clip,setClip]=useState<{id:string;uri?:string}>();
  useEffect(()=>{
    let released=false,url='';
    void memoryMediaURL(media.id,media.mime).then(value=>{
      // A seek, tab change or unmount may win a long IndexedDB read.
      if(released){URL.revokeObjectURL(value);return;}
      url=value;
      setClip({id:media.id,uri:value});
    }).catch(()=>{if(!released)setClip({id:media.id});});
    return ()=>{released=true;if(url)URL.revokeObjectURL(url);};
  },[media.id,media.mime]);
  if(clip?.id!==media.id)return null;
  if(!clip.uri)return <Text style={{color:p.muted,fontSize:13}}>Media unavailable</Text>;
  return <Track key={clip.uri} uri={clip.uri} media={media} playback={playback} failed={()=>setClip({id:media.id})}/>;
}
