// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React,{useMemo} from 'react';
import {ScrollView,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import CosmeticRewards,{RewardGroup,RewardRow} from '../../../components/CosmeticRewards';
import Text from '../../../components/LocalizedText';
import {IconButton,usePalette,styles} from '../../../components/ui';
import {cosmeticThemes} from '../../../core/explorationChallenges';
import {bestExplorationDay} from '../../../core/explorationProgress';
import {languageTag,t} from '../../../i18n/core';
import {goBack} from '../../../services/navigation';
import {useScratchIndex} from '../../../services/scratchMap';
import {useStore} from '../../../services/store';
import {useExplorerAwards} from '../../../services/useExplorerAwards';

function BestDay(){
  const {index}=useScratchIndex();
  const best=useMemo(()=>bestExplorationDay(index),[index]);
  return <>{best?best.date.toLocaleDateString(languageTag())+' · '+best.count+' '+t('new tiles'):t('No discoveries yet')}</>;
}

export default function Rewards(){
  const p=usePalette(),awards=useExplorerAwards();
  const {navigationOptions,updateNavigationOptions}=useStore();
  return <SafeAreaView style={{flex:1,backgroundColor:p.bg}}>
    <ScrollView contentContainerStyle={{padding:18,gap:20,paddingBottom:110,maxWidth:720,width:'100%',alignSelf:'center'}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
        <IconButton icon="chevron-back" label={t('Back')} onPress={()=>goBack('/settings/exploration')}/>
        <View style={{flex:1,gap:3}}>
          <Text accessibilityRole="header" style={[styles.title,{color:p.text}]}>Explorer rewards</Text>
          <Text translate={false} style={{color:p.accent,fontWeight:'700'}}>{awards.xp} XP</Text>
        </View>
      </View>
      <RewardGroup title="Themes">
        {cosmeticThemes.map(({id,name,xp,light,dark},i)=><RewardRow key={id} index={i} name={name} xp={xp}
          locked={awards.xp<xp} selected={(navigationOptions.cosmeticTheme??'default')===id}
          onPress={()=>updateNavigationOptions({cosmeticTheme:id})}>
          <View style={{width:28,height:28,borderRadius:14,backgroundColor:p.dark?dark:light}}/>
        </RewardRow>)}
      </RewardGroup>
      <CosmeticRewards awards={awards}/>
      <View style={{padding:16,gap:12,borderRadius:18,backgroundColor:p.card,flexDirection:'row',alignItems:'center'}}>
        <Ionicons aria-hidden name={awards.xp<150?'lock-closed-outline':'calendar-outline'} color={p.accent} size={22}/>
        <View style={{flex:1,gap:4}}>
          <Text style={{color:p.text,fontWeight:'700'}}>Best exploration day</Text>
          <Text translate={false} style={{color:p.muted}}>{awards.xp<150?'150 XP':<BestDay/>}</Text>
        </View>
      </View>
    </ScrollView>
  </SafeAreaView>;
}
