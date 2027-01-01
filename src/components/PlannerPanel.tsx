// SPDX-License-Identifier: AGPL-3.0-only
import React, {useState, useRef, useLayoutEffect} from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type TextInput,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {t} from '../i18n/core';
import {phoneForm, plannerReturnOffset, pointScrollTarget} from './KeyboardPage';
import {motionProps} from './WebMotion';
import MotionView from './MotionView';
import Text from './LocalizedText';
import {usePalette} from './ui';
import {SheetGrip,dragSurface} from './SheetGrip';
import {SheetBody} from './ExploreSheet';
import type {SheetStop} from '../core/sheetGesture';

export default function PlannerPanel({
  stop,compact,onStop,
  busy,
  close,
  measure,
  measureContent,
  dragging,
  children,
  actions,
  available,
  editing,
  focusedPoint,
  pointCount,
}: {
  stop:SheetStop;
  compact:boolean;
  onStop(stop:SheetStop):void;
  busy: boolean;
  close(): void;
  measure(height: number): void;
  measureContent(height: number): void;
  dragging: boolean;
  children: React.ReactNode;
  actions: React.ReactNode;
  available: number;
  editing: boolean;
  pointCount: number;
  focusedPoint: React.RefObject<TextInput | null>;
}) {
  const scroller = useRef<ScrollView>(null);
  const p = usePalette();
  const [details, setDetails] = useState(false);
  const {fontScale} = useWindowDimensions();
  const [fields, setFields] = useState(0);
  const [buttons, setButtons] = useState(0);
  // Keep the main actions within the panel when three field rows still fit.
  // Very short keyboards and large text get one uninterrupted scroll surface.
  const pinned = fontScale <= 1.3 && available >= (editing ? 418 : 340) && buttons + 218 <= available;
  const offset = useRef(0);
  const beforeKeyboard = useRef<number | null>(null);
  const shortHeader = available < 250 || fontScale > 1.45;
  useLayoutEffect(() => {
    if (!editing) {
      // A short editor scrolls past the header and the origin to reveal a match.
      // Reset only that temporary offset, keeping a multi-stop list where the user left it.
      const y = plannerReturnOffset(beforeKeyboard.current, pointCount);
      if (y === null) return;
      const restore = () => {
        offset.current = y;
        scroller.current?.scrollTo({y, animated: false});
      };
      restore();
      if (Platform.OS !== 'android') {
        beforeKeyboard.current = null;
        return;
      }
      // Rotation can move the header out of the scroller in the same commit.
      // Let the native layout settle before consuming the saved position.
      const frame = requestAnimationFrame(() => {
        beforeKeyboard.current = null;
        restore();
      });
      return () => cancelAnimationFrame(frame);
    }
    beforeKeyboard.current ??= Math.max(0, offset.current);
    let active = true;
    const frame = requestAnimationFrame(() => {
      const field = focusedPoint.current;
      if (!field?.isFocused()) return;
      scroller.current?.getNativeScrollRef()?.measureInWindow((_, top, __, height) => {
        if (!active) return;
        field.measureInWindow((_, y, __, h) => {
          if (!active || field !== focusedPoint.current || !field.isFocused()) return;
          const target = pointScrollTarget(offset.current, top, height, y, h, true);
          if (target !== offset.current) scroller.current?.scrollTo({y: target, animated: false});
        });
      });
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [editing, available, pinned, focusedPoint, pointCount]);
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
  // In a short landscape window, let the header scroll away to make
  // room for an editable point and the first search result together.
  const scrollHeader = editing && available < 210;
  const header = (
    <View onLayout={(e) => measure(e.nativeEvent.layout.height)} style={[s.header,!editing&&dragSurface]}>
      {!editing && <SheetGrip stop={stop} onChange={onStop}/>}
      <View style={s.row}>
        <Text
          accessibilityRole="header"
          numberOfLines={shortHeader ? 1 : undefined}
          adjustsFontSizeToFit={shortHeader}
          maxFontSizeMultiplier={shortHeader ? 1.6 : undefined}
          style={[s.title, shortHeader && {fontSize: 19}, {color: p.text}]}
        >
          Where to?
        </Text>
        {compact && <Pressable accessibilityRole="button" accessibilityLabel={t('Expand ride controls')}
          style={s.hit} onPress={()=>onStop(1)}><Ionicons name="chevron-up" size={23} color={p.accent}/></Pressable>}
        {editing && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Hide keyboard')}
            onPress={Keyboard.dismiss}
            style={s.hit}
          >
            <Ionicons name="chevron-down" size={23} color={p.accent} />
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Route information')}
          aria-expanded={details}
          accessibilityState={{expanded: details}}
          {...motionProps('button')}
          onPress={() => {
            if(compact)onStop(1);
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
  );
  if(compact)return <SheetBody>{header}</SheetBody>;
  return (
    <SheetBody pinned={pinned?footer:null} pinnedHeight={pinned?buttons:0}>
      {!scrollHeader && header}
      <ScrollView
        {...phoneForm}
        automaticallyAdjustKeyboardInsets={false}
        onScroll={
          Platform.OS === 'web'
            ? undefined
            : (event) => {
                offset.current = event.nativeEvent.contentOffset.y;
              }
        }
        scrollEventThrottle={32}
        ref={scroller}
        scrollEnabled={!dragging}
        onContentSizeChange={(_, h) => setFields(h)}
        keyboardShouldPersistTaps="handled"
        style={{flex: 1, minHeight: 0}}
        contentContainerStyle={{paddingHorizontal: 16}}
      >
        {scrollHeader && <View style={{marginHorizontal: -16}}>{header}</View>}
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
    </SheetBody>
  );
}
const s = StyleSheet.create({
  header: {paddingStart: 18, paddingEnd: 10, paddingTop: 1, paddingBottom: 5, flexShrink: 0},
  row: {flexDirection: 'row', alignItems: 'center'},
  title: {fontSize: 26, fontWeight: '700', letterSpacing: -0.65, flex: 1},
  hit: {width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center'},
  close: {width: 30, height: 30, borderRadius: 15, justifyContent: 'center', alignItems: 'center'},
  hint: {fontSize: 14, lineHeight: 20, paddingVertical: 8, paddingEnd: 8},
});
