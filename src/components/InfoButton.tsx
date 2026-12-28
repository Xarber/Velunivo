// SPDX-License-Identifier: AGPL-3.0-only
import React,{useState} from 'react';
import {Modal,View,Pressable,StyleSheet,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import InformationCard,{infoLabel,type Information} from './InformationCard';
import PressMotion from './PressMotion';
import {usePalette} from './ui';
import {useReducedMotion} from './WebMotion';

function HelpSheet({title,children,onClose}:Information&{onClose():void}){
  const {height,width}=useWindowDimensions(),safe=useSafeAreaInsets();
  const reduced=useReducedMotion();
  const maxHeight=Math.max(100,height-safe.top-safe.bottom-32);
  return <Modal supportedOrientations={['portrait','portrait-upside-down','landscape-left','landscape-right']}
    transparent animationType={reduced?'none':'fade'} onRequestClose={onClose}>
    <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={{
      flex:1,justifyContent:'center',alignItems:'center',backgroundColor:'#0006',
      paddingTop:safe.top,paddingBottom:safe.bottom,paddingLeft:safe.left,paddingRight:safe.right,
    }}>
      <Pressable accessible={false} onPress={onClose} style={StyleSheet.absoluteFill}/>
      <View style={{width:Math.min(420,width-safe.left-safe.right-32)}}>
        <InformationCard title={title} maxHeight={maxHeight} onClose={onClose}>{children}</InformationCard>
      </View>
    </View>
  </Modal>;
}
export default function InfoButton({title='More information',children}:Information){
  const p=usePalette(),[open,setOpen]=useState(false);
  return <>
    <PressMotion accessibilityRole="button" accessibilityLabel={infoLabel(title)} accessibilityState={{expanded:open}}
      onPress={()=>setOpen(true)} style={{alignSelf:'flex-start',minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}}>
      <Ionicons name="information-circle-outline" size={22} color={p.muted}/>
    </PressMotion>
    {open&&<HelpSheet title={title} onClose={()=>setOpen(false)}>{children}</HelpSheet>}
  </>;
}
