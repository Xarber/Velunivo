// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {ScrollView,View} from 'react-native';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import {IconButton,styles,usePalette} from './ui';

export type Information={title?:string;children:React.ReactNode};

export function infoLabel(title:string){
  return title==='More information'?t(title):t('About {title}').replace('{title}',t(title));
}

export default function InformationCard({title,children,maxHeight,onClose}:Information&{
  maxHeight:number;onClose:()=>void;
}){
  const p=usePalette();
  const inset=maxHeight<240?10:16;
  return <View style={[styles.card,{backgroundColor:p.card,width:'100%',maxHeight,
    padding:inset,boxShadow:p.dark?'0 8px 26px #0005':'0 6px 24px #102C3526',borderWidth:1,borderColor:p.line}]}>
    <ScrollView style={{flexGrow:0,flexShrink:1}} contentContainerStyle={{gap:12,paddingBottom:4}}
      keyboardShouldPersistTaps="handled" nestedScrollEnabled>
      <View style={{minHeight:44,flexDirection:'row',gap:12,alignItems:'center'}}>
        <Text accessibilityRole="header" style={{flex:1,color:p.text,fontWeight:'700',fontSize:19}}>{title}</Text>
        <IconButton label={t('Close information')} icon="close" onPress={onClose}/>
      </View>
      {typeof children==='string'?<Text style={{color:p.muted,fontSize:15,lineHeight:22}}>{children}</Text>:children}
    </ScrollView>
  </View>;
}
