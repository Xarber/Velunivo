// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useMemo,useState} from 'react';
import {View,ActivityIndicator} from 'react-native';
import {useLocation} from '../services/useLocation';
import {createAreaAnchor,type AreaBounds} from '../core/mapArea';
import RideMap from './RideMap';
import {usePalette} from './ui';
import Text from './LocalizedText';

type PickerProps=Omit<React.ComponentProps<typeof RideMap>,'position'|'mapBounds'|'startPoint'|'follow'>;

/** The first fix frames the picker. Later fixes move only the marker. */
export default function LocationMapPicker({areaSelection,fitPadding,onPan,...props}:PickerProps){
  const location=useLocation(true),p=usePalette();
  const [anchor]=useState(createAreaAnchor);
  const [initial,setInitial]=useState<AreaBounds>();
  const [frame,setFrame]=useState<{padding:PickerProps['fitPadding']; bounds?:AreaBounds}>({padding:fitPadding});
  useEffect(()=>{
    if(initial || !location.fix || !anchor.canFollow())return;
    const [lon,lat]=location.fix.coordinate;
    const timer=setTimeout(()=>{
      if(anchor.canFollow())setInitial([lon-.006,lat-.004,lon+.006,lat+.004]);
    },0);
    return ()=>clearTimeout(timer);
  },[location.fix,initial,anchor]);

  // A new crop needs a new camera fit. Send the area and padding together
  // so rotations and keyboard transitions cannot send the map back to GPS.
  if(frame.padding!==fitPadding){
    setFrame({padding:fitPadding,bounds:anchor.restore()});
  }
  const selection=useMemo(()=>areaSelection && {
    rect:areaSelection.rect,
    onChange(bounds:AreaBounds){
      anchor.sample(bounds);
      areaSelection.onChange(bounds);
    },
  },[areaSelection,anchor]);

  return <View style={{flex:1}}>
    <RideMap {...props} locationPicker areaSelection={selection} position={location.fix?.coordinate}
      fitPadding={frame.padding} mapBounds={frame.bounds??initial} follow={false}
      onPan={()=>{anchor.move();onPan?.();}}/>
    {!location.fix && <View pointerEvents="none" style={{position:'absolute',bottom:16,left:16,right:16,
      backgroundColor:p.card,padding:12,borderRadius:14,flexDirection:'row',gap:8,alignItems:'center'}}>
      <ActivityIndicator size="small" color={p.accent}/>
      <Text style={{color:p.muted,flex:1,fontSize:12}}>{location.status}</Text>
    </View>}
  </View>;
}
