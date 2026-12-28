// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {Platform,Switch,View} from 'react-native';
import {useBluetoothPreferences} from '../bluetooth/react';
import {metricVisible} from '../bluetooth/preferences';
import {t} from '../i18n/core';
import {useStore} from '../services/store';
import Text from './LocalizedText';
import PressMotion from './PressMotion';
import SettingsAnchor from './SettingsAnchor';
import {styles,usePalette} from './ui';

export default function SpeedDisplaySettings(){
  const p=usePalette(),{navigationOptions:n,updateNavigationOptions:update,ready}=useStore();
  const {preferences}=useBluetoothPreferences();
  if(!ready)return null;
  const visible=metricVisible(preferences,'speed');
  const help=!visible?'Turn on Speed under Telemetry visibility to see dashboard readings.':
    n.showBothSpeeds?'The selected speed stays on the left. A dash means there’s no current reading.':
    n.preferredSpeed==='gps'?'GPS shows a dash while waiting for a fix.':'If the dashboard is unavailable, the speedometer shows GPS.';
  const alternate=n.preferredSpeed==='dashboard'?'Show GPS speed in telemetry':'Show dashboard speed in telemetry';
  return <SettingsAnchor id="preferredSpeed"><View style={[styles.card,{backgroundColor:p.card}]}>
    <Text accessibilityRole="header" style={{color:p.text,fontSize:18,fontWeight:'800'}}>Displayed speed</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={t('Displayed speed')}
      style={{flexDirection:'row',borderRadius:15,padding:4,gap:4,backgroundColor:p.bg}}>
      {(['gps','dashboard'] as const).map(source=>{
        const active=n.preferredSpeed===source,color=active?p.bg:p.text;
        const select=()=>{if(!active)update({preferredSpeed:source});};
        // React Native Web handles Enter on radios but reserves Space for
        // buttons. Keep the two radios a single keyboard stop.
        const keys=Platform.OS==='web'?{
          tabIndex:active?0 as const:-1 as const,
          onKeyDown:(event:React.KeyboardEvent<HTMLElement>)=>{
            if(event.key===' '||event.key==='Spacebar'){
              event.preventDefault();select();return;
            }
            if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
            event.preventDefault();
            const next=event.key==='Home'?'gps':event.key==='End'?'dashboard':source==='gps'?'dashboard':'gps';
            if(n.preferredSpeed!==next)update({preferredSpeed:next});
            event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="radio"]')[next==='gps'?0:1]?.focus();
          },
        }:{};
        return <PressMotion key={source} accessibilityRole="radio" aria-checked={active}
          accessibilityLabel={t(source==='gps'?'GPS':'Dashboard')} {...keys} onPress={select}
          style={{flex:1,minHeight:44,backgroundColor:active?p.accent:'transparent',padding:6,borderRadius:12,
            flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6}}>
          <Ionicons name={source==='gps'?'navigate-outline':'speedometer-outline'} size={18} color={color}/>
          <Text style={{color,fontWeight:'700',flexShrink:1}}>{source==='gps'?'GPS':'Dashboard'}</Text>
        </PressMotion>;
      })}
    </View>
    <View style={{flexDirection:'row',alignItems:'center',minHeight:44,gap:12}}>
      <Text style={{flex:1,color:p.text}}>Show both speeds side by side</Text>
      <Switch accessibilityLabel={t('Show both speeds side by side')} disabled={!visible} value={visible&&n.showBothSpeeds}
        onValueChange={showBothSpeeds=>update({showBothSpeeds})}/>
    </View>
    <Text style={{color:p.muted,lineHeight:20}}>{help}</Text>
    <View style={{flexDirection:'row',alignItems:'center',minHeight:44,gap:12}}>
      <Text style={{flex:1,color:p.text}}>{alternate}</Text>
      <Switch accessibilityLabel={t(alternate)} disabled={!visible&&n.preferredSpeed==='gps'}
        value={n.showOtherSpeed&&(visible||n.preferredSpeed==='dashboard')}
        onValueChange={showOtherSpeed=>update({showOtherSpeed})}/>
    </View>
  </View></SettingsAnchor>;
}
