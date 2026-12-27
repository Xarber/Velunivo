// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {Modal,Pressable,ScrollView,StyleSheet,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import GlassSurface from './GlassSurface';
import {ActionRow,RowGroup} from './InsetRows';
import {Button,usePalette} from './ui';
import {motionProps,useReducedMotion} from './WebMotion';

export interface MenuAction {
  title:string;
  icon?:React.ComponentProps<typeof Button>['icon'];
  leading?:React.ReactNode;
  disabled?:boolean;
  onPress():void;
}

export default function ActionMenu({title,actions,onClose}:{
  title:string;actions:MenuAction[]|null;onClose():void;
}){
  const p=usePalette();
  const reduced=useReducedMotion();
  return <Modal supportedOrientations={['portrait','portrait-upside-down','landscape-left','landscape-right']}
    visible={!!actions} transparent animationType={reduced?'none':'fade'} onRequestClose={onClose}>
    <SafeAreaProvider>
      <View style={s.overlay}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Dismiss actions')} onPress={onClose}
          style={StyleSheet.absoluteFill}/>
        <SafeAreaView pointerEvents="box-none" style={s.safe}>
          <GlassSurface expanded {...motionProps('sheet')} accessibilityViewIsModal onAccessibilityEscape={onClose} style={s.menu}>
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={{flexShrink:1}}
              contentContainerStyle={{gap:14}}>
              <Text accessibilityRole="header" style={[s.title,{color:p.text}]}>{title}</Text>
              <RowGroup>{actions?.map((a,i)=><ActionRow key={a.title} title={a.title}
                icon={a.icon} leading={a.leading} separated={i>0} disabled={a.disabled}
                disclosure={false} onPress={()=>{onClose();a.onPress();}}/>)}</RowGroup>
            </ScrollView>
            <Button title={t('Cancel')} icon="close" secondary onPress={onClose}/>
          </GlassSurface>
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  </Modal>;
}
const s=StyleSheet.create({
  overlay:{flex:1,backgroundColor:'#00000060'},
  safe:{flex:1,justifyContent:'flex-end',alignItems:'center',paddingHorizontal:12,paddingVertical:10},
  title:{fontSize:19,fontWeight:'700',marginHorizontal:5},
  menu:{borderRadius:26,borderCurve:'continuous',width:'100%',maxWidth:500,flexShrink:1,minHeight:0,gap:12,padding:14},
});
