// SPDX-License-Identifier: AGPL-3.0-only
import React, {useState, useRef, useLayoutEffect} from 'react';
import {Pressable, ScrollView, StyleSheet, View, useWindowDimensions} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {t} from '../i18n/core';
import {phoneForm} from './KeyboardPage';
import {motionProps} from './WebMotion';
import MotionView from './MotionView';
import Text from './LocalizedText';
import {usePalette} from './ui';

export default function PlannerPanel({
  busy,
  close,
  measure,
  measureContent,
  dragging,
  children,
  actions,
  available,
}: {
  busy: boolean;
  close(): void;
  measure(height: number): void;
  measureContent(height: number): void;
  dragging: boolean;
  children: React.ReactNode;
  actions: React.ReactNode;
  available: number;
}) {
  const scroller = useRef<ScrollView>(null);
  const p = usePalette();
  const [details, setDetails] = useState(false);
  const {fontScale} = useWindowDimensions();
  const [fields, setFields] = useState(0);
  const [buttons, setButtons] = useState(0);
  // Never leave less than three usable field rows. The keyboard and large
  // type use a single scroll surface with the actions at the end instead.
  const pinned = fontScale <= 1.3 && available >= 340 && buttons + 218 <= available;
  useLayoutEffect(() => {
    if (fields && (!pinned || buttons)) measureContent(fields + (pinned ? buttons : 0));
  }, [fields, buttons, pinned, measureContent]);
  const footer = (
    <View
      onLayout={(event) => setButtons(event.nativeEvent.layout.height)}
      style={{paddingBottom: 10, paddingTop: 12, paddingHorizontal: pinned ? 16 : 0}}
    >
      {actions}
    </View>
  );
  return (
    <>
      <View onLayout={(e) => measure(e.nativeEvent.layout.height)} style={s.header}>
        <View style={s.row}>
          <Text accessibilityRole="header" style={[s.title, {color: p.text}]}>
            Where to?
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Route information')}
            aria-expanded={details}
            accessibilityState={{expanded: details}}
            {...motionProps('button')}
            onPress={() => {
              if (!details) scroller.current?.scrollTo({y: 0, animated: false});
              setDetails((v) => !v);
            }}
            style={s.hit}
          >
            <Ionicons
              name={details ? 'information-circle' : 'information-circle-outline'}
              size={23}
              color={p.accent}
            />
          </Pressable>
          <Pressable
            accessible
            accessibilityRole="button"
            accessibilityLabel={t('Close planner')}
            disabled={busy}
            {...motionProps('button')}
            onPress={close}
            style={[s.hit, {opacity: busy ? 0.45 : 1}]}
          >
            <View style={[s.close, {backgroundColor: p.line}]}>
              <Ionicons name="close" size={19} color={p.text} />
            </View>
          </Pressable>
        </View>
      </View>
      <ScrollView
        {...phoneForm}
        ref={scroller}
        scrollEnabled={!dragging}
        onContentSizeChange={(_, h) => setFields(h)}
        keyboardShouldPersistTaps="handled"
        style={{flex: 1, minHeight: 0}}
        contentContainerStyle={{paddingHorizontal: 16}}
      >
        {details && (
          <MotionView>
            <Text style={[s.hint, {color: p.muted}]}>
              Search an address or choose a point on the map. Compare bicycle and car-road routes at your
              riding speed.
            </Text>
          </MotionView>
        )}
        {children}
        {!pinned && footer}
      </ScrollView>
      {pinned && footer}
    </>
  );
}
const s = StyleSheet.create({
  header: {paddingStart: 18, paddingEnd: 10, paddingTop: 10, paddingBottom: 2, flexShrink: 0},
  row: {flexDirection: 'row', alignItems: 'center'},
  title: {fontSize: 26, fontWeight: '700', letterSpacing: -0.65, flex: 1},
  hit: {width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center'},
  close: {width: 30, height: 30, borderRadius: 15, justifyContent: 'center', alignItems: 'center'},
  hint: {fontSize: 14, lineHeight: 20, paddingVertical: 8, paddingEnd: 8},
});
