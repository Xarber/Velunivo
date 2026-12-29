// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import {WebView} from 'react-native-webview';
import type {MemoryMedia} from '../core/memories';
import {memoryMediaURL} from '../services/memoryMedia';
import type {MemoryPlayback} from './MemoryMediaPlayer';

const html=`<!doctype html>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{margin:0;background:transparent;display:flex;gap:6px;flex-wrap:wrap}
video{width:calc(50% - 3px);max-height:160px;border-radius:12px}
audio{display:none}
@media (max-width:110px){video:only-of-type{width:100%;height:100vh;object-fit:contain}}
</style>
<script>
const players=new Map();
window.sync=p=>{
  const wanted=new Set(p.tracks.map(t=>t.id));
  for(const [id,el] of players)if(!wanted.has(id)){
    el.pause();
    el.removeAttribute('src');
    el.load();
    el.remove();
    players.delete(id);
  }
  for(const t of p.tracks){
    let el=players.get(t.id);
    if(!el){
      el=document.createElement(t.mime.startsWith('video/')?'video':'audio');
      el.playsInline=true;
      el.src=t.uri;
      document.body.appendChild(el);
      players.set(t.id,el);
    }
    const time=Math.max(0,(p.at-t.startedAt)/1000);
    const apply=()=>{
      if(el.readyState>0&&Math.abs(el.currentTime-time)>(p.playing ? .4 : .03))el.currentTime=time;
      if(el.playbackRate!==p.rate)el.playbackRate=p.rate;
      if(p.playing){
        if(el.paused&&!el.ended)el.play().catch(()=>{});
      }else if(!el.paused)el.pause();
    };
    el.onloadedmetadata=apply;
    apply();
  }
};
</script>`;

type Props={media:MemoryMedia[];playback:MemoryPlayback;compact?:boolean};
type Clip=Pick<MemoryMedia,'id'|'startedAt'|'mime'>&{uri:string};

/** One local playback surface for every track. Rotation resizes the existing players. */
export default function MemoryTrackPlayback({media,playback,compact=false}:Props){
  const ref=useRef<WebView>(null);
  const [tracks,setTracks]=useState<Clip[]>([]);
  const ready=useRef(false);
  // The timeline produces a new array at every tick. Only resolve files when
  // the set of clips changes. Keep unrelated rider details out of the web view.
  const key=JSON.stringify(media.map(({id,startedAt,mime})=>({id,startedAt,mime})));
  useEffect(()=>{
    let alive=true;
    const clips:Omit<Clip,'uri'>[]=JSON.parse(key);
    void Promise.all(clips.map(async clip=>({...clip,uri:await memoryMediaURL(clip.id)})))
      .then(items=>{if(alive)setTracks(items);})
      .catch(()=>{if(alive)setTracks([]);});
    return ()=>{alive=false;};
  },[key]);
  const base=tracks[0]?.uri.slice(0,tracks[0].uri.lastIndexOf('/')+1);
  const source=useMemo(()=>({html,baseUrl:base}),[base]);
  const command=`window.sync&&window.sync(${JSON.stringify({...playback,tracks})});true;`;
  useEffect(()=>{
    if(ready.current)ref.current?.injectJavaScript(command);
  },[command]);
  if(!base)return null;
  const videos=media.filter(m=>m.mime.startsWith('video/')).length;
  const height=compact?144:videos?Math.min(320,Math.ceil(videos/2)*160):1;
  return <View style={{height}}>
    <WebView ref={ref} source={source} style={{backgroundColor:'transparent'}}
      onLoadStart={()=>{ready.current=false;}}
      onLoadEnd={()=>{ready.current=true;ref.current?.injectJavaScript(command);}}
      originWhitelist={['file://*']} allowingReadAccessToURL={base} allowFileAccess
      allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false}
      onShouldStartLoadWithRequest={r=>r.url==='about:blank'||r.url.startsWith(base)}/>
  </View>;
}
