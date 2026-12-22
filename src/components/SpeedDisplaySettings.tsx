// SPDX-License-Identifier: AGPL-3.0-only
import {Ionicons} from '@expo/vector-icons';
import React from 'react';
import {Switch,View} from 'react-native';
import {useBluetoothPreferences} from '../bluetooth/react';
import {metricVisible} from '../bluetooth/preferences';
import {t} from '../i18n/core';
import {useStore} from '../services/store';
import Text from './LocalizedText';
import PressMotion from './PressMotion';
import SettingsAnchor from './SettingsAnchor';
import {styles,usePalette} from './ui';

export default function SpeedDisplaySettings(){
  const p=usePalette(),{navigationOptions:n,updateNavigationOptions:update}=useStore();
  const {preferences}=useBluetoothPreferences();
  const alternate=n.preferredSpeed==='dashboard'?'Show GPS speed in telemetry':'Show dashboard speed in telemetry';
  return <SettingsAnchor id="preferredSpeed"><View style={[styles.card,{backgroundColor:p.card}]}>
    <Text accessibilityRole="header" style={{color:p.text,fontSize:18,fontWeight:'800'}}>Displayed speed</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={t('Displayed speed')}
      style={{flexDirection:'row',borderRadius:15,padding:4,gap:4,backgroundColor:p.bg}}>
      {(['gps','dashboard'] as const).map(source=>{
        const active=n.preferredSpeed===source,color=active?p.bg:p.text;
        return <PressMotion key={source} accessibilityRole="radio" accessibilityState={{checked:active}}
          onPress={()=>update({preferredSpeed:source})}
          style={{flex:1,minHeight:44,backgroundColor:active?p.accent:'transparent',padding:6,borderRadius:12,
            flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6}}>
          <Ionicons name={source==='gps'?'navigate-outline':'speedometer-outline'} size={18} color={color}/>
          <Text style={{color,fontWeight:'700',flexShrink:1}}>{source==='gps'?'GPS':'Dashboard'}</Text>
        </PressMotion>;
      })}
    </View>
    <Text style={{color:p.muted,lineHeight:20}}>{metricVisible(preferences,'speed')
      ?'If your preferred speed is unavailable, the other reading takes its place.'
      :'Turn on Speed under Telemetry visibility to see dashboard readings.'}</Text>
    <View style={{flexDirection:'row',alignItems:'center',minHeight:44,gap:12}}>
      <Text style={{flex:1,color:p.text}}>Show both speeds side by side</Text>
      <Switch accessibilityLabel={t('Show both speeds side by side')} value={n.showBothSpeeds}
        onValueChange={showBothSpeeds=>update({showBothSpeeds})}/>
    </View>
    <View style={{flexDirection:'row',alignItems:'center',minHeight:44,gap:12}}>
      <Text style={{flex:1,color:p.text}}>{alternate}</Text>
      <Switch accessibilityLabel={t(alternate)} value={n.showOtherSpeed}
        onValueChange={showOtherSpeed=>update({showOtherSpeed})}/>
    </View>
  </View></SettingsAnchor>;
}
