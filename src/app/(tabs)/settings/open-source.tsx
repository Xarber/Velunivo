// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import {Link} from 'expo-router';
import React, {useState} from 'react';
import {ActivityIndicator, Platform, ScrollView, StyleSheet, Text as Notice, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import Text from '../../../components/LocalizedText';
import MotionView from '../../../components/MotionView';
import PressMotion from '../../../components/PressMotion';
import {Button, IconButton, styles, usePalette} from '../../../components/ui';
import {APP_COMMIT} from '../../../core/appVersion';
import {lazyResource} from '../../../core/lazyResource';
import {t} from '../../../i18n/core';
import {goBack} from '../../../services/navigation';
import {useLazyResource} from '../../../services/useLazyResource';

const source = `https://github.com/Xarber/Velunivo${APP_COMMIT ? '/tree/'+APP_COMMIT : ''}` as const;
// Expo Link forwards attributes to its child. RN Web Pressable expects them in hrefAttrs.
const webLink = Platform.OS === 'web' ? {hrefAttrs:{target:'_blank', rel:'noopener noreferrer'}} : {};
const notices = lazyResource(() => import('../../../core/softwareNotices.json').then(m=>m.default));

function NoticeRow({notice}: {notice: {name: string; license: string; text: string}}) {
  const p = usePalette();
  const [expanded, setExpanded] = useState(false);
  return <View style={[s.card, {backgroundColor:p.card}]}>
    <PressMotion accessibilityRole="button" accessibilityState={{expanded}}
      accessibilityLabel={notice.name+', '+notice.license}
      onPress={()=>setExpanded(value=>!value)} style={s.row}>
      <View style={{gap:3,flex:1}}>
        <Text translate={false} style={{color:p.text,fontSize:16,fontWeight:'600'}}>{notice.name}</Text>
        <Text translate={false} style={{color:p.muted,fontSize:13}}>{notice.license}</Text>
      </View>
      <Ionicons aria-hidden name={expanded?'chevron-up':'chevron-down'} size={18} color={p.muted} />
    </PressMotion>
    {expanded && <MotionView style={s.notice}>
      <Notice selectable style={{color:p.text,fontSize:14,lineHeight:21}}>{notice.text}</Notice>
    </MotionView>}
  </View>;
}

export default function OpenSource() {
  const p = usePalette(), state = useLazyResource(notices);
  return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}>
    <View style={[s.content,s.header]}>
      <IconButton label="Back to Settings" icon="chevron-back" onPress={()=>goBack('/settings/general')}/>
      <Text accessibilityRole="header" style={[styles.title,{flex:1,color:p.text}]}>Open source</Text>
    </View>
    <ScrollView contentContainerStyle={[s.content,{paddingBottom:32}]}>
      <Link href={source} asChild>
        <PressMotion {...webLink} accessibilityRole="link" accessibilityLabel={t('View source on GitHub')}
          style={StyleSheet.flatten([s.card,s.row,{backgroundColor:p.card}])}>
          <Ionicons aria-hidden name="logo-github" size={23} color={p.accent}/>
          <Text style={{flex:1,color:p.accent,fontWeight:'600',fontSize:16}}>View source on GitHub</Text>
          <Ionicons aria-hidden name="open-outline" size={19} color={p.accent}/>
        </PressMotion>
      </Link>
      {state.status==='ready' ? state.value.map(row=><NoticeRow key={row.name} notice={row}/>) :
        state.status==='error' ? <Button title={t('Retry')} icon="refresh-outline" onPress={()=>void notices.start()}/> :
          <ActivityIndicator accessibilityLabel={t('Open source')} color={p.accent}/>}
    </ScrollView>
  </SafeAreaView>;
}

const s=StyleSheet.create({
  content:{paddingHorizontal:20,width:'100%',maxWidth:700,alignSelf:'center',gap:12},
  header:{flexDirection:'row',alignItems:'center',paddingVertical:16},
  row:{flexDirection:'row',alignItems:'center',gap:12,padding:16,minHeight:52},
  card:{borderRadius:18},
  notice:{paddingHorizontal:16,paddingBottom:16},
});
