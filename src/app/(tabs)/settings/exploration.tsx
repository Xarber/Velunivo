// SPDX-License-Identifier: AGPL-3.0-only
import {ScrollView,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import ExplorationProfile from '../../../components/ExplorationProfile';
import Text from '../../../components/LocalizedText';
import {IconButton,styles,usePalette} from '../../../components/ui';
import {t} from '../../../i18n/core';
import {goBack} from '../../../services/navigation';

export default function Exploration(){
  const p=usePalette();
  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:p.bg}}>
    <ScrollView contentContainerStyle={{padding:18,gap:16,paddingBottom:110,maxWidth:720,width:'100%',alignSelf:'center'}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
        <IconButton label={t('Back')} icon="chevron-back" onPress={()=>goBack('/settings/group-riding')}/>
        <Text accessibilityRole="header" style={[styles.title,{color:p.text,flex:1}]}>{t('Achievements & challenges')}</Text>
      </View>
      <ExplorationProfile details/>
    </ScrollView>
  </SafeAreaView>;
}
