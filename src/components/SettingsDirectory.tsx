// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import {router} from 'expo-router';
import React,{memo,useMemo,useRef,useState} from 'react';
import {Keyboard,Platform,Pressable,StyleSheet,TextInput,View} from 'react-native';
import {settingOptions,settingsGroups} from '../core/settingsGroups';
import {createSettingsSearch,type SettingsEntry} from '../core/settingsSearch';
import {t} from '../i18n/core';
import {useLanguage} from '../i18n/react';
import {ActionRow,RowGroup} from './InsetRows';
import Text from './LocalizedText';
import {motionProps} from './WebMotion';
import {usePalette} from './ui';

type Icon=keyof typeof Ionicons.glyphMap;
type Section={id:string;title:string;description:string;icon:Icon};
const extensions:Section={id:'plugins',title:'Plugins',description:'Installed app extensions',icon:'extension-puzzle-outline'};
const sections:Section[]=[...settingsGroups,extensions];
const symbols:Record<string,Icon>={
  ...Object.fromEntries(settingOptions.map(o=>[o.key,o.icon])),
  preferredSpeed:'speedometer-outline',rideWeather:'partly-sunny-outline',autoBluetoothRecording:'bluetooth-outline',
  localNotifications:'notifications-outline',groupPins:'location-outline',groupJoinApproval:'person-add-outline',
  groupVoice:'mic-outline',groupVideo:'videocam-outline',autoReconnect:'repeat-outline',language:'language-outline',
  units:'speedometer-outline',welcome:'sparkles-outline',changelog:'gift-outline',data:'swap-horizontal-outline',
  compass:'compass-outline',voices:'volume-medium-outline',return:'return-down-back-outline',
};

function open(section:string,setting?:string) {
  Keyboard.dismiss();
  router.push({pathname:'/settings/[section]',params:setting?{section,setting}:{section}});
}

const Browse=memo(function Browse({showPlugins}:{showPlugins:boolean}) {
  const groups:Section[][]=[];
  for(const section of sections){
    if(section===extensions && !showPlugins)continue;
    if(!groups.length || ['navigation','recording','storage'].includes(section.id))groups.push([]);
    groups[groups.length-1].push(section);
  }
  return <>{groups.map(items=><RowGroup key={items[0].id}>
    {items.map((group,i)=><ActionRow key={group.id} title={group.title} subtitle={group.description}
      icon={group.icon} separated={i>0} onPress={()=>open(group.id)}/>)}
  </RowGroup>)}</>;
});

function Result({entry,separated}:{entry:SettingsEntry;separated:boolean}) {
  const section=sections.find(g=>g.id===entry.section);
  const title=Platform.OS==='android'&&entry.id==='liveActivities'?'Live Updates':entry.title;
  return <ActionRow separated={separated} title={title}
    subtitle={section?.title===title?undefined:section?.title}
    icon={symbols[entry.id]??section?.icon??'options-outline'}
    onPress={()=>open(entry.section,entry.anchor)}/>;
}

// The account overview, updates and developer entry never need to rerender
// for a search keystroke. Keep the field mounted while browsing or filtering.
export default function SettingsDirectory({showPlugins}:{showPlugins:boolean}) {
  const {language}=useLanguage();
  const p=usePalette();
  const input=useRef<TextInput>(null);
  const [query,setQuery]=useState('');
  const [focused,setFocused]=useState(false);
  const search=useMemo(()=>createSettingsSearch(text=>t(text,language),showPlugins),[language,showPlugins]);
  const filtered=useMemo(()=>search(query),[query,search]);
  const clear=()=>{setQuery('');input.current?.focus();};
  return <>
    <View {...motionProps('directory-field')} style={[s.search,{backgroundColor:p.card,borderColor:focused?p.accent:'transparent'}]}>
      <Ionicons name="search" size={20} color={p.muted}/>
      <TextInput {...motionProps('directory-search')} ref={input} role="searchbox" accessibilityLabel={t('Search settings')}
        placeholder={t('Search settings')} placeholderTextColor={p.muted} returnKeyType="search"
        autoCapitalize="none" autoCorrect={false} value={query} onChangeText={setQuery}
        onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} onKeyPress={e=>{
          if(e.nativeEvent.key==='Escape'){if(query)clear();else input.current?.blur();}
        }}
        onSubmitEditing={()=>{if(filtered.length===1)open(filtered[0].section,filtered[0].anchor);else Keyboard.dismiss();}}
        style={[s.input,{color:p.text}]} />
      {!!query && <Pressable {...motionProps('button')} accessibilityRole="button"
        accessibilityLabel={t('Clear search')} onPress={clear} style={s.clear}>
        <Ionicons name="close-circle" size={19} color={p.muted}/>
      </Pressable>}
    </View>
    {!query.trim()?<Browse showPlugins={showPlugins}/>:filtered.length?
      <RowGroup>{filtered.map((entry,i)=><Result key={entry.id} entry={entry} separated={i>0}/>)}</RowGroup>:
      <Text accessibilityLiveRegion="polite" style={[s.empty,{color:p.muted}]}>No settings found.</Text>}
  </>;
}

const s=StyleSheet.create({
  search:{flexDirection:'row',alignItems:'center',paddingStart:13,gap:8,borderRadius:15,borderWidth:1},
  input:{flex:1,minWidth:0,minHeight:44,fontSize:16,paddingVertical:9,paddingHorizontal:0},
  clear:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  empty:{textAlign:'center',fontSize:15,paddingVertical:12},
});
