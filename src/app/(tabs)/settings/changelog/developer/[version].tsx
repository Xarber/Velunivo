// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {ActivityIndicator, FlatList, Platform, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Redirect, useLocalSearchParams} from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import {APP_COMMIT, APP_VERSION} from '../../../../../core/appVersion';
import {lazyResource} from '../../../../../core/lazyResource';
import type {TechnicalChange} from '../../../../../core/technicalNotes';
import {useLazyResource} from '../../../../../services/useLazyResource';
import {useStore} from '../../../../../services/store';
import {goBack} from '../../../../../services/navigation';
import {Button, IconButton, usePalette, styles} from '../../../../../components/ui';
import Text from '../../../../../components/LocalizedText';
import {t} from '../../../../../i18n/core';

const archive = lazyResource(() => import('../../../../../core/technicalNotes'));
const fixed = Platform.OS === 'ios' ? 'Menlo' : 'monospace';
function Revision({commit}: {commit: string}) {
  const p = usePalette();
  return (
    <View style={{flexDirection: 'row', gap: 8, alignItems: 'center'}}>
      <Ionicons name="git-commit-outline" color={p.accent} size={19} />
      <Text translate={false} selectable style={{color: p.muted, flex: 1, fontSize: 13, fontFamily: fixed}}>
        {commit}
      </Text>
    </View>
  );
}

function Change({entry}: {entry: TechnicalChange}) {
  const p = usePalette();
  return (
    <View style={[styles.card, {backgroundColor: p.card, gap: 9}]}>
      <Text translate={false} selectable style={{color: p.text, fontSize: 16, fontWeight: '700'}}>
        {entry.title}
      </Text>
      {!!entry.body && (
        <Text translate={false} selectable style={{color: p.muted, lineHeight: 21}}>
          {entry.body}
        </Text>
      )}
      <Revision commit={entry.sha} />
    </View>
  );
}

export default function DeveloperReleaseNotes() {
  const {version} = useLocalSearchParams<{version: string}>();
  const p = usePalette();
  const {ready, navigationOptions: n} = useStore();
  const history = useLazyResource(archive, ready && n.developerMode);
  if (ready && !n.developerMode) return <Redirect href="/settings" />;
  if (!ready) return <View style={{flex: 1, backgroundColor: p.bg}} />;
  const entries = history.status === 'ready' ? history.value.technicalNotes(version) : [];
  const revision =
    version === APP_VERSION ? (APP_COMMIT ?? entries[0]?.releaseCommit) : entries[0]?.releaseCommit;
  return (
    <SafeAreaView style={{flex: 1, backgroundColor: p.bg}}>
      <FlatList
        data={entries}
        initialNumToRender={6}
        windowSize={5}
        keyExtractor={(item) => item.sha}
        style={{width: '100%', maxWidth: 750, alignSelf: 'center'}}
        contentContainerStyle={{padding: 20, gap: 14}}
        ListHeaderComponent={
          <View style={{gap: 12}}>
            <View style={{flexDirection: 'row', alignItems: 'center', gap: 12}}>
              <IconButton
                icon="chevron-back"
                label={t('Back')}
                onPress={() => goBack(`/settings/changelog/${version}`)}
              />
              <View style={{flex: 1, gap: 4}}>
                <Text accessibilityRole="header" style={[styles.title, {color: p.text}]}>
                  Developer release notes
                </Text>
                <Text translate={false} style={{color: p.muted}}>
                  Velunivo {version}
                </Text>
              </View>
            </View>
            {!!revision && <Revision commit={revision} />}
          </View>
        }
        ListEmptyComponent={
          history.status === 'error' ? (
            <Button secondary icon="refresh-outline" title="Refresh" onPress={() => void archive.start()} />
          ) : history.status === 'ready' ? (
            <Text style={{color: p.muted}}>No developer notes for this version.</Text>
          ) : (
            <ActivityIndicator color={p.accent} />
          )
        }
        renderItem={({item}) => <Change entry={item} />}
      />
    </SafeAreaView>
  );
}
