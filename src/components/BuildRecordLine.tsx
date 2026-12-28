// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {View} from 'react-native';
import Text from './LocalizedText';
import {usePalette} from './ui';
import {useLanguage} from '../i18n/react';
import {localeTags, t} from '../i18n/core';
import {buildRecord, type BuildRecord} from '../core/appVersion';

const names: Record<BuildRecord['channel'], string> = {
  stable: 'Stable release',
  prerelease: 'Prerelease',
  recorded: 'Recorded history',
  development: 'Development build',
};
const formatters = new Map<string, Intl.DateTimeFormat>();
function localizedDate(date: string, locale: string) {
  const key = locale;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    formatters.set(key, formatter);
  }
  return formatter.format(new Date(date + 'T00:00:00Z'));
}

export default function BuildRecordLine({version}: {version: string}) {
  const {language} = useLanguage();
  const {channel, date} = buildRecord(version);
  const p = usePalette();
  return (
    <View style={{gap: 4, flexShrink: 1}}>
      <Text
        translate={false}
        accessibilityRole="header"
        style={{color: p.text, fontSize: 18, fontWeight: '700'}}
      >
        Velunivo {version}
      </Text>
      <Text translate={false} style={{color: p.muted, fontSize: 14, lineHeight: 20}}>
        {date ? t(names[channel]) + ' · ' + localizedDate(date, localeTags[language]) : t(names[channel])}
      </Text>
    </View>
  );
}
