// SPDX-License-Identifier: AGPL-3.0-only
import React, {useCallback, useContext, useEffect, useRef, useState} from 'react';
import {launchClock} from '../core/launchTimings';
import {useForeground} from '../services/useForeground';
import {Modal, Platform, ScrollView, View, useWindowDimensions} from 'react-native';
import {SafeAreaProvider, useSafeAreaInsets} from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {router, useGlobalSearchParams, usePathname} from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import {APP_VERSION} from '../core/appVersion';
import {welcomeLayout} from '../core/adaptiveChrome';
import {welcomePages, releaseHighlights, initialIntroduction} from '../core/appIntroduction';
import {announcementItems, deferHomeMap, type IntroductionKind} from '../core/firstRun';
import {acknowledgeIntroduction} from '../services/introPersistence';
import {DeferHomeMap, LaunchContext, PreviewContext, subscribeIntroduction} from '../services/introduction';
import {useStore} from '../services/store';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import {BrandIcon} from './Brand';
import {Button, styles, usePalette} from './ui';
import PressMotion from './PressMotion';
import {useReducedMotion} from './WebMotion';
import MotionView from './MotionView';
import TourDevice from './TourDevice';

// Modal's native safe-area view initially measures zero on an iPhone. The
// provider inherits the root window's insets until the modal supplies its own.
function IntroductionFrame({background, children}: {background: string; children: React.ReactNode}) {
  const {top, left, bottom, right} = useSafeAreaInsets();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: background,
        paddingTop: top,
        paddingLeft: left,
        paddingRight: right,
        paddingBottom: bottom,
      }}
    >
      {children}
    </View>
  );
}

function Welcome({dismiss}: {dismiss: () => void}) {
  const p = usePalette();
  const [page, setPage] = useState(0);
  const {width, height, fontScale, scale} = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const {wide, compact, textFirst, stackActions, scrollActions} = welcomeLayout(width, height, fontScale, insets);
  const step = welcomePages[page];
  const final = page === welcomePages.length - 1;
  const progress = t('Step {step} of {total}')
    .replace('{step}', String(page + 1))
    .replace('{total}', String(welcomePages.length));
  const actions = (
    <View style={{gap: compact ? 8 : 14, alignSelf: 'center', width: '100%', maxWidth: 500}}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('Welcome to Velunivo')}
        aria-valuemin={1}
        aria-valuemax={welcomePages.length}
        aria-valuenow={page + 1}
        aria-valuetext={progress}
        accessibilityLiveRegion="polite"
        style={{alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6}}
      >
        {welcomePages.map((_, i) => (
          <View
            key={i}
            style={{
              width: page === i ? 18 : 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: page === i ? p.accent : p.line,
            }}
          />
        ))}
      </View>
      <View style={{flexDirection: stackActions ? 'column' : 'row', gap: 10}}>
        {page > 0 && (
          <View style={stackActions ? undefined : {flexShrink: 1, maxWidth: '45%'}}>
            <Button secondary title="Back" icon="chevron-back" onPress={() => setPage(page - 1)} />
          </View>
        )}
        <View style={stackActions ? undefined : {flex: 1}}>
          <Button
            title={final ? 'Let’s ride' : 'Continue'}
            icon="arrow-forward-outline"
            onPress={final ? dismiss : () => setPage(page + 1)}
          />
        </View>
      </View>
    </View>
  );
  const preview = <TourDevice page={page} sideBySide={wide} />;
  return (
    <View
      style={{
        flex: 1,
        alignSelf: 'center',
        width: '100%',
        maxWidth: wide ? 960 : 620,
        paddingHorizontal: compact ? 16 : 24,
        paddingBottom: compact ? 8 : 18,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingVertical: compact ? 0 : 8,
        }}
      >
        <BrandIcon size={compact ? 32 : 40} />
        <PressMotion
          accessibilityRole="button"
          accessibilityLabel={t('Skip tour')}
          onPress={dismiss}
          style={({pressed}) => ({
            flexShrink: 1,
            minHeight: 44,
            minWidth: 44,
            paddingHorizontal: 10,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 18,
            backgroundColor: pressed ? p.line : 'transparent',
          })}
        >
          <Text style={{color: p.accent, fontSize: 16, fontWeight: '600', textAlign: 'right'}}>
            Skip tour
          </Text>
        </PressMotion>
      </View>
      <ScrollView
        key={page}
        style={{flex: 1, minHeight: 0}}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          gap: 16,
          paddingVertical: compact ? 6 : 14,
        }}
      >
        <MotionView
          style={{
            flexDirection: wide ? 'row' : 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: compact ? 16 : 22,
          }}
        >
          {!textFirst && preview}
          <View
            style={{
              alignItems: wide ? 'flex-start' : 'center',
              gap: compact ? 8 : 12,
              ...(wide ? {flex: 1} : {width: '100%'}),
            }}
          >
            <View style={{flexDirection:compact && wide ? 'row' : 'column',gap:compact ? 8 : 12,
              alignItems:wide && !compact ? 'flex-start' : 'center',alignSelf:'stretch'}}>
              <Ionicons name={step.icon} color={p.accent} size={compact ? 22 : 28} />
              <Text
                key={Platform.OS === 'android' ? `heading-${scale}-${fontScale}` : 'heading'}
                accessibilityRole="header"
                style={[
                  styles.title,
                  {flexShrink:1, textAlign: wide ? 'left' : 'center', fontSize: compact ? 23 : 27, color: p.text},
                ]}
              >
                {step.title}
              </Text>
            </View>
            <Text
              style={{
                color: p.muted,
                fontSize: 17,
                lineHeight: 24,
                maxWidth: 440,
                textAlign: wide ? 'left' : 'center',
              }}
            >
              {step.text}
            </Text>
          </View>
          {textFirst && preview}
        </MotionView>
        {scrollActions && actions}
      </ScrollView>
      {!scrollActions && actions}
    </View>
  );
}

function WhatsNew({dismiss}: {dismiss: (details?: boolean) => void}) {
  const p = usePalette();
  const launch = useContext(LaunchContext);
  const {height} = useWindowDimensions();
  const items = announcementItems(releaseHighlights, APP_VERSION, launch?.seen ?? []);
  return (
    <View style={{flex: 1, justifyContent: 'center', padding: 16}}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: p.card,
            width: '100%',
            maxWidth: 500,
            alignSelf: 'center',
            maxHeight: height < 500 ? '100%' : '90%',
            padding: 0,
            overflow: 'hidden',
          },
        ]}
      >
        <ScrollView contentContainerStyle={{padding: 20, gap: 18}}>
          <View style={{flexDirection: 'row', alignItems: 'center', gap: 14}}>
            <BrandIcon size={46} />
            <View style={{flex: 1, gap: 3}}>
              <Text accessibilityRole="header" style={[styles.title, {color: p.text}]}>
                What’s new
              </Text>
              <Text style={{color: p.muted}}>Velunivo {APP_VERSION}</Text>
            </View>
          </View>
          {items.map((item) => (
            <View key={item.title} style={{flexDirection: 'row', gap: 14}}>
              <Ionicons name={item.icon} size={26} color={p.accent} />
              <View style={{flex: 1, gap: 4}}>
                <Text style={{color: p.text, fontWeight: '700', fontSize: 17}}>{item.title}</Text>
                <Text style={{color: p.muted, lineHeight: 22}}>{item.text}</Text>
              </View>
            </View>
          ))}
          <View style={{gap: 8}}>
            <Button title="Let’s ride" icon="arrow-forward-outline" onPress={() => dismiss()} />
            <Button title="Full changelog" secondary icon="list-outline" onPress={() => dismiss(true)} />
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

// Keep the navigator and background workers mounted throughout the tour.
// The passive map watcher waits for iOS to actually dismiss the modal before
// asking for permission. An active ride owns a separate location subscription.
export default function AppIntroduction({children}: {children: React.ReactNode}) {
  const p = usePalette(),
    reduced = useReducedMotion();
  const {ready, vehicleLocked} = useStore();
  const launch = useContext(LaunchContext);
  const path = usePathname();
  const params = useGlobalSearchParams();
  const foreground = useForeground();
  const [manual, setManual] = useState<IntroductionKind | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [closing, setClosing] = useState(false);
  const details = useRef(false);
  const home = path === '/' && !params.plan && !params.capture && !params.ride;
  const automatic =
    launch && !dismissed && home
      ? initialIntroduction(launch.welcomed, launch.existingData, launch.seen, APP_VERSION)
      : null;
  const kind = manual ?? automatic;
  const usable =
    kind === 'welcome' ||
    (kind === 'news' &&
      releaseHighlights.some((item) => item.version === APP_VERSION && item.items.length));
  const present = ready && !vehicleLocked && usable;
  const [shown, setShown] = useState<IntroductionKind | null>(null);
  useEffect(() => subscribeIntroduction(setManual), []);
  useEffect(() => {
    if (!present || !kind || !foreground || closing || shown === kind) return;
    // Wait for the active screen to commit, especially after an incoming link.
    const frame = requestAnimationFrame(() => {
      if (!manual) launchClock.mark('presentationRequested');
      setShown(kind);
    });
    return () => cancelAnimationFrame(frame);
  }, [present, kind, foreground, closing, shown, manual]);
  const closed = useCallback(() => {
    if (!manual) launchClock.mark('dismissed');
    setDismissed(true);
    setClosing(false);
    setManual(null);
    setShown(null);
    if (details.current) {
      details.current = false;
      router.push(`/settings/changelog/${APP_VERSION}`);
    }
  }, [manual]);
  useEffect(() => {
    if (!closing) return;
    // A native presenter can be interrupted by an OS transition. Don't strand
    // the map if its dismissal event was lost with the view controller.
    const fallback = setTimeout(() => {
      if (!manual) launchClock.mark('dismissFallback');
      closed();
    }, 1200);
    return () => clearTimeout(fallback);
  }, [closed, closing, manual]);
  function dismiss(openDetails = false) {
    if (!shown || closing) return;
    if (!manual) launchClock.mark('dismissRequested');
    details.current = openDetails;
    void acknowledgeIntroduction(AsyncStorage, shown, APP_VERSION).catch(() => {});
    if (Platform.OS === 'ios') setClosing(true);
    else closed();
  }
  return (
    <PreviewContext.Provider value={ready && !present && !closing}>
      <DeferHomeMap.Provider value={deferHomeMap(ready, automatic, home, vehicleLocked)}>
        {children}
      </DeferHomeMap.Provider>
      {shown && shown === kind && present && (
        <Modal
          supportedOrientations={['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']}
          visible={!closing}
          accessibilityViewIsModal
          presentationStyle={shown === 'welcome' ? 'fullScreen' : 'overFullScreen'}
          transparent={shown !== 'welcome'}
          animationType={reduced ? 'none' : 'fade'}
          onShow={manual ? undefined : () => launchClock.mark('presentationShown')}
          onDismiss={closing ? closed : undefined}
          onRequestClose={() => dismiss()}
        >
          <SafeAreaProvider>
            <IntroductionFrame background={shown === 'welcome' ? p.bg : '#0008'}>
              {shown === 'welcome' ? <Welcome dismiss={() => dismiss()} /> : <WhatsNew dismiss={dismiss} />}
            </IntroductionFrame>
          </SafeAreaProvider>
        </Modal>
      )}
    </PreviewContext.Provider>
  );
}
