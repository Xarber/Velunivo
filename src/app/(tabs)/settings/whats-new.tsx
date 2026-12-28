// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {FlatList, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {router} from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import Text from '../../../components/LocalizedText';
import {IconButton, styles, usePalette} from '../../../components/ui';
import PressMotion from '../../../components/PressMotion';
import BuildRecordLine from '../../../components/BuildRecordLine';
import {releaseHighlights} from '../../../core/appIntroduction';
import {goBack} from '../../../services/navigation';
import {t} from '../../../i18n/core';

type Release = (typeof releaseHighlights)[number];
const ReleaseCard = React.memo(function ReleaseCard({release}: {release: Release}) {
  const p = usePalette();
  return (
    <View style={[styles.card, {backgroundColor: p.card, gap: 16, paddingBottom: 6}]}>
      <BuildRecordLine version={release.version} />
      {release.items.map((item, index) => (
        <View key={index} style={{flexDirection: 'row', gap: 12}}>
          <Ionicons accessible={false} name={item.icon} size={24} color={p.accent} />
          <View style={{flex: 1, gap: 4}}>
            <Text style={{color: p.text, fontWeight: '700', fontSize: 17}}>{item.title}</Text>
            <Text style={{color: p.muted, lineHeight: 22}}>{item.text}</Text>
          </View>
        </View>
      ))}
      <PressMotion
        accessibilityRole="button"
        accessibilityLabel={t('Show full changelog') + ' · ' + release.version}
        onPress={() =>
          router.push({pathname: '/settings/changelog/[version]', params: {version: release.version}})
        }
        style={{
          flexDirection: 'row',
          gap: 12,
          minHeight: 48,
          paddingVertical: 8,
          alignItems: 'center',
          borderTopWidth: 1,
          borderTopColor: p.line,
        }}
      >
        <Text style={{flex: 1, color: p.accent, fontSize: 15, fontWeight: '600'}}>Show full changelog</Text>
        <Ionicons accessible={false} name="chevron-forward" size={18} color={p.accent} />
      </PressMotion>
    </View>
  );
});
const renderRelease = ({item}: {item: Release}) => <ReleaseCard release={item} />;
const keyForRelease = (release: Release) => release.version;
export default function WhatsNew() {
  const p = usePalette();
  return (
    <SafeAreaView style={{flex: 1, backgroundColor: p.bg}}>
      <FlatList
        data={releaseHighlights}
        keyExtractor={keyForRelease}
        initialNumToRender={5}
        maxToRenderPerBatch={4}
        windowSize={5}
        style={{width: '100%', maxWidth: 700, alignSelf: 'center'}}
        contentContainerStyle={{padding: 20, gap: 16}}
        ListHeaderComponent={
          <View style={{flexDirection: 'row', alignItems: 'center', gap: 12}}>
            <IconButton
              label={t('Back to Settings')}
              icon="chevron-back"
              onPress={() => goBack('/settings')}
            />
            <Text accessibilityRole="header" style={[styles.title, {color: p.text, flex: 1}]}>
              What’s new
            </Text>
          </View>
        }
        renderItem={renderRelease}
      />
    </SafeAreaView>
  );
}
