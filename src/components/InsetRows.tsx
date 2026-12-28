// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {Platform,Pressable,StyleSheet,View} from 'react-native';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import {choiceInput} from './choiceInput';
import {motionProps} from './WebMotion';
import {usePalette} from './ui';

type Icon = keyof typeof Ionicons.glyphMap;

export function RowGroup({children,label,choices=false}:{
  children:React.ReactNode;label?:string;choices?:boolean;
}) {
  const p=usePalette();
  return <View style={[s.group,{backgroundColor:p.card}]}
    accessibilityRole={choices?'radiogroup':undefined} accessibilityLabel={label&&t(label)}>
    {children}
  </View>;
}

type RowProps = {
  title:string; subtitle?:string; icon?:Icon; leading?:React.ReactNode; separated?:boolean;
  disabled?:boolean; onPress():void; checked?:boolean; disclosure?:boolean;
};

/** A whole-row hit target. The text, inset divider and selection mark share
 * the same axis whether the leading item is a symbol or a vehicle glyph. */
export function ActionRow({title,subtitle,icon,leading,separated=false,checked,onPress,disabled=false,disclosure=true}:RowProps) {
  const p=usePalette();
  const choice=checked!==undefined;
  const marked=choice && checked;
  const inset=leading||icon?60:16;
  return <Pressable {...motionProps('row')} accessibilityRole={choice?'radio':'button'}
    accessibilityLabel={Platform.OS==='web'&&subtitle?undefined:t(title)}
    accessibilityHint={subtitle?t(subtitle):undefined}
    {...choiceInput(checked,disabled)} accessibilityState={choice?{checked,disabled}:{disabled}} disabled={disabled}
    onPress={onPress} style={({pressed})=>[s.row,{minHeight:subtitle?66:50,opacity:disabled?.5:1},pressed&&{backgroundColor:p.line}]}>
    {separated && <View pointerEvents="none" style={[s.divider,{start:inset,backgroundColor:p.line}]}/>}
    {leading || (icon && <View style={[s.symbol,{backgroundColor:p.accent+(p.dark?'20':'14')}]}>
      <Ionicons aria-hidden name={icon} size={20} color={p.accent}/>
    </View>)}
    <View style={s.labels}>
      <Text style={{color:p.text,fontSize:16,fontWeight:subtitle||marked?'600':'500'}}>{title}</Text>
      {!!subtitle && <Text style={{color:p.muted,fontSize:13,lineHeight:18}}>{subtitle}</Text>}
    </View>
    {choice ? <View style={s.check}>{marked && <Ionicons aria-hidden name="checkmark" size={23} color={p.accent}/>}</View>
      : disclosure && <Ionicons aria-hidden name="chevron-forward" size={17} color={p.muted}/>}
  </Pressable>;
}

export function ChoiceGroup({title,footer,children}:{title:string;footer?:string;children:React.ReactNode}) {
  const p=usePalette();
  return <View style={{gap:8}}>
    <Text accessibilityRole="header" style={[s.heading,{color:p.text}]}>{title}</Text>
    <RowGroup label={title} choices>{children}</RowGroup>
    {!!footer && <Text style={[s.footer,{color:p.muted}]}>{footer}</Text>}
  </View>;
}

/** Quieter alternative to a filled button for optional steps in a form. */
export function InlineAction({title,icon,onPress,expanded,disabled=false}:{
  title:string;icon:Icon;onPress():void;expanded?:boolean;disabled?:boolean;
}) {
  const p=usePalette();
  return <Pressable {...motionProps('row')} accessibilityRole="button" accessibilityLabel={t(title)}
    aria-expanded={expanded} accessibilityState={{expanded,disabled}} disabled={disabled} onPress={onPress}
    style={({pressed})=>[s.inline,{opacity:disabled?.45:pressed?.65:1},expanded!==undefined&&{justifyContent:'flex-start'}]}>
    <Ionicons name={icon} size={19} color={p.accent}/>
    <Text style={{flexShrink:1,color:p.accent,fontSize:15,fontWeight:'600'}}>{title}</Text>
    {expanded!==undefined && <View style={{marginStart:'auto'}}>
      <Ionicons name={expanded?'chevron-up':'chevron-down'} size={17} color={p.accent}/>
    </View>}
  </Pressable>;
}
const s=StyleSheet.create({
  group:{borderRadius:19,borderCurve:'continuous',overflow:'hidden'},
  row:{flexDirection:'row',alignItems:'center',paddingHorizontal:16,paddingVertical:11,gap:12},
  labels:{flex:1,minWidth:0,gap:3},
  divider:{position:'absolute',top:0,end:0,height:StyleSheet.hairlineWidth},
  symbol:{width:32,height:32,borderRadius:10,alignItems:'center',justifyContent:'center'},
  check:{width:23,alignItems:'center'},
  heading:{paddingHorizontal:12,fontSize:16,fontWeight:'600'},
  footer:{paddingHorizontal:12,fontSize:13,lineHeight:18},
  inline:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,minHeight:44,paddingHorizontal:9,paddingVertical:7,borderRadius:12},
});
