import Text from './LocalizedText';
import React from 'react';
import {View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { maneuverDistance } from '../core/rideView';
import { usePalette } from './ui';
export function turnIcon(sign: number) { return sign === 5 ? 'location' : sign === 4 ? 'flag' : sign === -8 || sign === 8 ? 'return-down-back' : sign < 0 ? 'arrow-back' : sign > 0 ? 'arrow-forward' : 'arrow-up'; }
export default function TurnDirection({text,sign=0,meters,unit,status,arrived=false,compact=false}: {compact?:boolean;text:string;sign?:number;meters?:number;unit:'km'|'mi';status?:string;arrived?:boolean}) { const p=usePalette(); return <View style={{flexDirection:'row',gap:compact?10:14,alignItems:'center',padding:compact?10:14}}><Ionicons name={turnIcon(sign)} color={p.accent} size={compact?32:38} /><View style={{flex:1}}><Text style={{color:p.accent,fontWeight:'800',fontSize:compact?20:24}}>{arrived ? 'Arrived' : meters === undefined ? 'Follow the route' : maneuverDistance(meters,unit)}</Text><Text numberOfLines={compact?2:3} style={{color:p.text,fontSize:compact?15:17,fontWeight:'600'}}>{text}</Text>{!!status && <Text numberOfLines={1} style={{color:p.muted,fontSize:10,marginTop:5}}>{status}</Text>}</View></View>; }
