// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import {router} from 'expo-router';
import React,{useState} from 'react';
import {Platform,StyleSheet,Switch,View} from 'react-native';
import {displayedBadges} from '../core/riderBadges';
import {pickRiderPhoto} from '../groups/profilePhoto';
import {t} from '../i18n/core';
import {requestLocalNotifications} from '../services/localNotifications';
import {useStore} from '../services/store';
import {useExplorerAwards} from '../services/useExplorerAwards';
import ExplorationProfile from './ExplorationProfile';
import {RiderAvatar} from './GroupRiding';
import InfoButton from './InfoButton';
import {ActionRow,RowGroup} from './InsetRows';
import Text from './LocalizedText';
import SettingsAnchor from './SettingsAnchor';
import {Button,Field,IconButton,usePalette} from './ui';

const groups=[
  {name:'Group riding',rows:[
    {key:'groupJoinApproval',title:'Join approval request',icon:'person-add-outline'},
    {key:'groupPins',title:'Show other riders on the map',icon:'location-outline'},
    {key:'groupVoice',title:'Group voice chat',icon:'mic-outline'},
    {key:'groupVideo',title:'Video sharing',icon:'videocam-outline'},
    {key:'localNotifications',title:'Local ride notifications',icon:'notifications-outline'},
  ]},
  {name:'Memories',rows:[
    {key:'hideFromMemories',title:'Hide me from Memories',icon:'eye-off-outline'},
    {key:'memoriesVideo',title:'Include video in Memories',icon:'film-outline'},
  ]},
] as const;

type Option=typeof groups[number]['rows'][number]['key'];

function Identity(){
  const p=usePalette(),awards=useExplorerAwards();
  const {navigationOptions:n,updateNavigationOptions:update}=useStore();
  const [loading,setLoading]=useState(false),[error,setError]=useState(false);
  async function pick(){
    setError(false);
    setLoading(true);
    try{
      const photo=await pickRiderPhoto();
      if(photo)update({groupPhoto:photo});
    }catch{setError(true);}
    finally{setLoading(false);}
  }
  return <View style={[s.profile,{backgroundColor:p.card}]}>
    <View style={s.identity}>
      <RiderAvatar local size={72} rider={{name:n.groupName,photo:n.groupPhoto,
        profileBadges:displayedBadges(n.profileBadges,n.profileBadge,awards)}}/>
      <View style={s.name}>
        <Field label={t('Rider name')} autoCapitalize="words" maxLength={40} value={n.groupName}
          placeholder={t('Your profile')} onChangeText={groupName=>update({groupName})}/>
      </View>
    </View>
    <View style={s.actions}>
      <View style={{flex:1,minWidth:0}}>
        <Button title={t('Choose profile picture')} icon="image-outline" secondary loading={loading} onPress={()=>void pick()}/>
      </View>
      {!!n.groupPhoto&&<IconButton label={t('Remove profile picture')} icon="trash-outline"
        disabled={loading} onPress={()=>update({groupPhoto:undefined})}/>}
    </View>
    {error&&<Text accessibilityRole="alert" style={{color:p.dark?'#FFA79E':'#A12820'}}>Could not prepare the profile picture.</Text>}
  </View>;
}

export default function GroupProfileSettings(){
  const p=usePalette(),{navigationOptions:n,updateNavigationOptions:update}=useStore();
  const [pending,setPending]=useState(false),[error,setError]=useState('');
  async function change(key:Option,value:boolean){
    if(key!=='localNotifications'||!value){if(key==='localNotifications')setError('');update({[key]:value});return;}
    setPending(true);
    setError('');
    try{
      if(await requestLocalNotifications())update({localNotifications:true});
      else setError('Allow notifications in system settings.');
    }catch{setError('Something went wrong. Please try again.');}
    finally{setPending(false);}
  }
  return <>
    <Identity/>
    <RowGroup><ActionRow icon="stats-chart-outline" title="Ride statistics" onPress={()=>router.push('/settings/ride-statistics')}/></RowGroup>
    <ExplorationProfile/>
    {groups.map(group=><View key={group.name} style={{gap:9}}>
      <Text accessibilityRole="header" style={[s.heading,{color:p.text}]}>{group.name}</Text>
      <View style={[s.group,{backgroundColor:p.card}]}>
        {group.rows.map((o,i)=>{
          const notifications=o.key==='localNotifications';
          const needsVoice=o.key==='groupVideo'&&(!n.groupPins||!n.groupVoice);
          const unavailable=notifications&&Platform.OS==='web';
          const disabled=needsVoice||unavailable||notifications&&pending;
          return <SettingsAnchor id={o.key} key={o.key}>
            <View style={s.row}>
              {i>0&&<View style={[s.rule,{backgroundColor:p.line}]}/>}
              <Ionicons aria-hidden name={o.icon} size={21} color={p.accent}/>
              <View style={s.label}>
                <Text style={{color:p.text,fontSize:16,fontWeight:'500'}}>{o.title}</Text>
                {needsVoice&&<Text style={[s.hint,{color:p.muted}]}>Requires voice chat and map pins.</Text>}
                {unavailable&&<Text style={[s.hint,{color:p.muted}]}>Available in the mobile app.</Text>}
                {notifications&&!!error&&<Text accessibilityRole="alert" style={[s.hint,{color:p.dark?'#FFA79E':'#A12820'}]}>{error}</Text>}
              </View>
              {o.key==='groupVoice'&&<InfoButton title={t('Group voice chat')}>Voice chat starts only when you join a group and allow microphone access. Native builds support background audio; browsers may suspend calls. Closing the app or losing connectivity can interrupt voice. Connections retry automatically.</InfoButton>}
              {o.key==='groupVideo'&&<InfoButton title={t('Video sharing')}>Only riders who enable video can exchange camera feeds. Your camera starts off each time you join a group. Use the camera button in the ride to turn it on.</InfoButton>}
              <Switch accessibilityLabel={t(o.title)} disabled={disabled} value={n[o.key]} trackColor={{true:p.accent}}
                onValueChange={value=>void change(o.key,value)}/>
            </View>
          </SettingsAnchor>;
        })}
      </View>
    </View>)}
  </>;
}

const s=StyleSheet.create({
  profile:{padding:16,borderRadius:22,gap:16},
  identity:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:12},
  name:{flexBasis:132,flexGrow:1,minWidth:0,maxWidth:'100%'},
  actions:{flexDirection:'row',alignItems:'center',gap:10},
  heading:{fontSize:18,fontWeight:'700',letterSpacing:-.35,marginStart:6},
  group:{borderRadius:20,borderCurve:'continuous'},
  row:{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:14,paddingVertical:10,minHeight:57},
  rule:{position:'absolute',height:StyleSheet.hairlineWidth,top:0,start:44,end:0},
  label:{flex:1,minWidth:0,gap:4},
  hint:{fontSize:13,lineHeight:18},
});
