import {MapNameForm,usePanelKeyboard} from '../../../components/KeyboardPage';
import {useIsFocused} from 'expo-router';
import LocationMapPicker from '../../../components/LocationMapPicker';
import {useLibraryName} from '../../../components/useLibraryName';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Platform,View,Switch,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import GlassSurface from '../../../components/GlassSurface';
import {exploreBottomInset} from '../../../core/adaptiveChrome';
import {usesLiquidGlassTabs} from '../../../components/NativeTabSafeOverlay';
import Text from '../../../components/LocalizedText';
import {Button,Field,IconButton,usePalette} from '../../../components/ui';
import {AreaBounds,areaDimensions,downloadAreaLayout,mapEditorHeader,validateArea} from '../../../core/mapArea';
import {mapAreaFallback} from '../../../core/mapAreaName';
import {reverseAreaName} from '../../../services/api';
import {downloadArea} from '../../../services/offline';
import {downloadRoadArea} from '../../../services/offlineRouting';
import {downloadStyle} from '../../../services/mapSettings';
import {useStore} from '../../../services/store';
import {goBack} from '../../../services/navigation';
import {distanceLeft} from '../../../core/rideView';
import {t} from '../../../i18n/core';
export default function DownloadArea(){
 const p=usePalette(),insets=useSafeAreaInsets(),{width,height,fontScale}=useWindowDimensions();
 const {navigationOptions,vehicleLocked}=useStore();
 const [bounds,setBounds]=useState<AreaBounds|null>(null);
 const {text:name,input:nameInput,key:nameKey,replace:setName,suggest:suggestName}=useLibraryName();
 const [busy,setBusy]=useState(false),[progress,setProgress]=useState<number|null>(null),[error,setError]=useState('');
 const [roads,setRoads]=useState(true),[imagery,setImagery]=useState(Platform.OS!=='web'&&!!downloadStyle()),[saved,setSaved]=useState(false);
 const [{width:mapWidth,height:mapHeight},setSize]=useState({width,height});
 const nameEdited=useRef(false),request=useRef(0),cancel=useRef<AbortController|undefined>(undefined),alive=useRef(true);
 useEffect(()=>{const controller=cancel;return()=>{alive.current=false;controller.current?.abort();};},[]);
 const focused=useIsFocused();
 const bottom=exploreBottomInset(insets.bottom,usesLiquidGlassTabs(),vehicleLocked);
 const keyboardPanel=usePanelKeyboard(focused&&!busy,mapHeight,insets.top,bottom+12,true);
 // Do not create a new padding object when the map name or bounds update.
 // It would send the map back to the initial location during a pan.
 const {rect,fitPadding,form,horizontal,top}=useMemo(
   ()=>downloadAreaLayout(mapWidth,mapHeight,insets.top,bottom,insets.left,insets.right),
   [mapWidth,mapHeight,insets.top,bottom,insets.left,insets.right]);
 const side=rect.width;
 const formHeight=keyboardPanel?.height??form.height;
 const inlineBack=!!keyboardPanel&&mapEditorHeader(formHeight,form.width,fontScale)==='beside';
 const pinActions=formHeight>=(busy?295:212)&&!keyboardPanel;
 const selection=useMemo(()=>({rect,onChange:(b:AreaBounds)=>setBounds(previous=>previous&&b.every((value,i)=>Math.abs(value-previous[i])<.000001)?previous:b)}),[rect]);
 useEffect(()=>{
   if(!bounds||nameEdited.current)return;
   const counter=request,id=++counter.current;
   const timer=setTimeout(()=>void reverseAreaName(bounds).then(value=>{
     if(alive.current&&counter.current===id&&!nameEdited.current&&value)suggestName(value,false);
   }).catch(()=>{}),1200);
   return()=>{clearTimeout(timer);counter.current++;};
 },[bounds,suggestName]);
 let tooLarge=false;try{if(bounds)validateArea(bounds);}catch{tooLarge=true;}
 const dimensions=bounds?areaDimensions(bounds):null;
 async function download(){
  if(!bounds||busy||vehicleLocked)return;setBusy(true);setProgress(null);setError('');cancel.current=new AbortController();
  const signal=cancel.current.signal;
  try{
   // Always resolve the current square, including when Download precedes the debounce.
   const resolved=nameEdited.current?name.trim():await reverseAreaName(bounds).catch(()=>undefined);
   const label=resolved||mapAreaFallback(bounds,t('Map region'));if(alive.current)setName(label);
   if(signal.aborted)throw new Error('Download cancelled.');
   if(roads)await downloadRoadArea(bounds,label,signal,update=>{if(alive.current)setProgress(update.fraction??null);});
   if(imagery){
    setProgress(null);let failure='';
    const pack=await downloadArea(bounds,label,(_,status)=>{if(alive.current)setProgress(Math.min(1,status.percentage/100));},message=>{failure=message;if(alive.current)setError(message);});
    // Creating a native pack starts its download; it does not mean the tiles are ready.
    if(pack)while(true){if(signal.aborted){await pack.pause();throw new Error('Download cancelled.');}if(failure)throw new Error(failure);const status=await pack.status();if(alive.current)setProgress(Math.min(1,status.percentage/100));if(status.percentage>=100)break;await new Promise(resolve=>setTimeout(resolve,750));}
   }
   if(alive.current){setProgress(1);setSaved(true);}
  }catch(e){if(alive.current)setError(e instanceof Error?e.message:String(e));}finally{if(alive.current)setBusy(false);}
 }

 const actions=<>
   <Button title={t(saved?'Done':busy?'Downloading…':'Download area')} loading={busy} progress={progress}
     disabled={!saved&&(!bounds||tooLarge||(!roads&&!imagery)||vehicleLocked)} icon={saved?'checkmark-outline':'download-outline'}
     onPress={()=>saved?goBack('/offline/maps'):void download()}/>
   {busy&&<Button title={t('Cancel download')} secondary icon="close" onPress={()=>cancel.current?.abort()}/>}
 </>;
 const back=<IconButton label={t('Back to Downloaded Maps')} icon="chevron-back" disabled={busy} onPress={()=>goBack('/offline/maps')}/>;
 const title=<Text accessibilityRole="header" style={{color:p.text,fontSize:horizontal?18:20,fontWeight:'700',flexShrink:1}}>Select map area</Text>;
 const heading=<View style={{flexDirection:'row',alignItems:'center',gap:10}}>{back}{title}</View>;
 return <View style={{flex:1,backgroundColor:p.bg}} onLayout={e=>{
    const {width:w,height:h}=e.nativeEvent.layout;
    if(w>0&&h>0)setSize(prev=>prev.width===w&&prev.height===h?prev:{width:w,height:h});
  }}>
   <View style={{flex:1}} pointerEvents={busy?'none':'auto'}>
     <LocationMapPicker scratchContext="home" routes={[]} selected={null} toolsTop={top} toolsRight={insets.right+12}
       areaSelection={selection} fitPadding={fitPadding} tilted={false}/>
   </View>
   <View pointerEvents="none" style={{position:'absolute',inset:0}}>
     {[{top:0,left:0,right:0,height:rect.y},{top:rect.y+side,left:0,right:0,bottom:0},
       {top:rect.y,left:0,width:rect.x,height:side},{top:rect.y,left:rect.x+side,right:0,height:side}]
       .map((mask,i)=><View key={i} style={{position:'absolute',backgroundColor:'#0004',...mask}}/>)}
   </View>
   <View testID="download-square" pointerEvents="none"
     style={{position:'absolute',top:rect.y,left:rect.x,width:side,height:side,borderWidth:3,borderColor:p.accent,borderRadius:12}}/>
   {!horizontal&&!keyboardPanel&&<View style={{position:'absolute',top,left:insets.left+12,right:insets.right+72,flexDirection:'row',alignItems:'center',gap:8}}>
     {back}<GlassSurface expanded style={{padding:10,borderRadius:18,flexShrink:1}}>{title}</GlassSurface>
   </View>}
   <GlassSurface expanded testID="download-options"
     style={{position:'absolute',...form,top:keyboardPanel?insets.top+8:form.top,height:formHeight,
       flexDirection:inlineBack?'row':'column',padding:inlineBack?8:horizontal?12:16,gap:10,borderRadius:24}}>
     {keyboardPanel&&(inlineBack?<View style={{alignSelf:'flex-start'}}>{back}</View>:heading)}
     <MapNameForm>
       {horizontal&&!keyboardPanel&&heading}
       <Field label={t('Map name')} key={nameKey} {...nameInput} placeholder={t('Map region')} editable={!busy}
         onChangeText={value=>{nameEdited.current=true;nameInput.onChangeText(value);}}/>
       {dimensions&&<Text style={{color:tooLarge?(p.dark?'#F5BB69':'#8A4F07'):p.muted,fontSize:12}}>
         {distanceLeft(dimensions.width,navigationOptions.unit)} × {distanceLeft(dimensions.height,navigationOptions.unit)} · {tooLarge?'Zoom in to select a smaller map area.':'Pan and zoom to choose what is inside the square.'}
       </Text>}
       <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
         <Text style={{flex:1,color:p.text}}>Offline road network</Text>
         <Switch accessibilityLabel={t('Offline road network')} disabled={busy} value={roads} onValueChange={setRoads}/>
       </View>
       {Platform.OS!=='web'&&<View style={{flexDirection:'row',alignItems:'center',gap:12}}>
         <Text style={{flex:1,color:p.text}}>Map imagery</Text>
         <Switch accessibilityLabel={t('Map imagery')} disabled={busy||!downloadStyle()} value={imagery} onValueChange={setImagery}/>
       </View>}
       <Text style={{color:p.muted,fontSize:12}}>Road networks are free. Map imagery requires the native app and a configured download provider. Existing size limits apply.</Text>
       {!!error&&<Text accessibilityRole="alert" style={{color:'#D75451'}}>{error}</Text>}
       {!pinActions&&actions}
     </MapNameForm>
     {pinActions&&actions}
   </GlassSurface>
  </View>;
}
