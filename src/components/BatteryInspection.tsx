// SPDX-License-Identifier: AGPL-3.0-only
import React, {memo, useCallback, useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {AppState, View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {useFocusEffect} from 'expo-router';
import {bluetoothBridge} from '../bluetooth/service';
import {
  batteryCaptureIsOld,
  batterySnapshotAge,
  type BatteryDetails,
  type InspectBattery,
} from '../bluetooth/plugins/pro2Battery';
import {languageTag, t} from '../i18n/core';
import {useForeground} from '../services/useForeground';
import {Button, styles, usePalette} from './ui';
import MotionView from './MotionView';
import PressMotion from './PressMotion';
import Text from './LocalizedText';

function Stamp({at, connected}: {at: number; connected: boolean}) {
  const p = usePalette();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const left = at + batterySnapshotAge - now;
    if (!connected || left <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), left + 10);
    return () => clearTimeout(timer);
  }, [now, at, connected]);
  const old = batteryCaptureIsOld(at, connected, now);
  const time = new Date(at).toLocaleTimeString(languageTag(), {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return (
    <Text translate={false} style={{color: p.muted, fontSize: 13}}>
      {old ? t('Last reading') + ' · ' : ''}
      {time}
    </Text>
  );
}

function Row({title, value}: {title: string; value: string}) {
  const p = usePalette();
  return (
    <View style={{flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6}}>
      <Text style={{flexGrow: 1, flexShrink: 1, color: p.muted, fontSize: 15}}>{title}</Text>
      <Text
        translate={false}
        selectable
        style={{color: p.text, fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums']}}
      >
        {value}
      </Text>
    </View>
  );
}

function Section({
  icon,
  title,
  stamp,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  stamp: React.ReactNode;
  children: React.ReactNode;
}) {
  const p = usePalette();
  return (
    <View style={{borderRadius: 16, backgroundColor: p.bg, padding: 14, gap: 10}}>
      <View style={{flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
        <Ionicons name={icon} color={p.accent} size={19} />
        <Text
          accessibilityRole="header"
          style={{flexGrow: 1, flexShrink: 1, color: p.text, fontWeight: '700', fontSize: 16}}
        >
          {title}
        </Text>
        {stamp}
      </View>
      {children}
    </View>
  );
}

function groupName(number: number) {
  return t('Group {number}').replace('{number}', String(number));
}

function Readings({data, current, partial}: {data: BatteryDetails; current: boolean; partial: boolean}) {
  const {spec, remaining, cells, usage} = data;
  const p = usePalette();
  const format = (value: number) => value.toLocaleString(languageTag());
  const stamp = (at: number) => (
    <Stamp key={`${at}-${current}`} at={at} connected={current && (!partial || at >= spec.at)} />
  );
  return (
    <>
      {remaining && (
        <Section title="Estimated charge left" icon="battery-half-outline" stamp={stamp(remaining.at)}>
          <Text translate={false} style={{color: p.text, fontSize: 25, fontWeight: '700'}}>
            {format(remaining.value)} mAh
          </Text>
        </Section>
      )}
      {cells && (
        <Section title="Cell groups" icon="pulse-outline" stamp={stamp(cells.at)}>
          <Row title="Average voltage" value={format(cells.value.calculated.averageMV) + ' mV'} />
          <Row title="Highest − lowest" value={format(cells.value.calculated.spreadMV) + ' mV'} />
          <View style={{flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderColor: p.line}}>
            {cells.value.groups.map((group) => (
              <View
                key={group.group}
                accessible
                accessibilityLabel={
                  groupName(group.group) + ', ' + group.mV + ' mV'
                }
                style={{
                  width: '50%',
                  minWidth: 116,
                  maxWidth: '100%',
                  flexGrow: 1,
                  flexWrap: 'wrap',
                  flexDirection: 'row',
                  alignItems: 'center',
                  columnGap: 8,
                  paddingTop: 10,
                }}
              >
                <Text
                  translate={false}
                  style={{color: p.muted, fontSize: 13, fontVariant: ['tabular-nums']}}
                >
                  {String(group.group).padStart(2, '0')}
                </Text>
                <Text
                  translate={false}
                  style={{color: p.text, fontWeight: '600', fontVariant: ['tabular-nums']}}
                >
                  {group.mV} mV
                </Text>
              </View>
            ))}
          </View>
        </Section>
      )}
      {usage && (
        <Section title="Charging" icon="flash-outline" stamp={stamp(usage.at)}>
          <Row title="Charge cycles" value={format(usage.value.cycles)} />
          <Row title="Charging sessions" value={format(usage.value.chargingSessions)} />
        </Section>
      )}
      <Section title="Battery controller" icon="hardware-chip-outline" stamp={stamp(spec.at)}>
        <Row title="Design capacity" value={format(spec.value.designMAh) + ' mAh'} />
        <Row title="Reported full capacity" value={format(spec.value.fullMAh) + ' mAh'} />
        <Row title="BMS firmware" value={spec.value.firmware} />
      </Section>
      <Text style={{fontSize: 14, lineHeight: 20, color: p.muted}}>
        These readings come from the battery controller. Capacity alone cannot measure battery health.
      </Text>
    </>
  );
}

// A view-local snapshot never enters the shared, recorded, or synced telemetry.
// The parent keys this screen by association. Recheck that exact connection
// before every queued read, including after a radio reconnect.
export default memo(function BatteryInspection({id}: {id: string}) {
  const p = usePalette();
  const foreground = useForeground();
  const source = useSyncExternalStore(
    bluetoothBridge.subscribe,
    () => bluetoothBridge.verifiedM365(id)?.inspectBattery,
    () => undefined
  );
  const [last, setLast] = useState<{data: BatteryDetails; source: InspectBattery}>();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [issue, setIssue] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const request = useRef<AbortController | undefined>(undefined);
  const cancel = useCallback(() => {
    request.current?.abort();
    request.current = undefined;
    setProgress(null);
  }, []);
  useFocusEffect(
    useCallback(() => {
      const sub = AppState.addEventListener('change', (state) => {
        if (state !== 'active') cancel();
      });
      return () => {
        sub.remove();
        cancel();
      };
    }, [cancel])
  );
  const current = !!source && last?.source === source;
  if (!source && !last) return null;
  async function refresh() {
    if (!source || request.current || !foreground) return;
    const task = new AbortController();
    request.current = task;
    setProgress(0);
    setIssue('');
    try {
      const result = await source({
        active: () =>
          !task.signal.aborted &&
          AppState.currentState === 'active' &&
          bluetoothBridge.verifiedM365(id)?.inspectBattery === source,
        previous: current ? last?.data : undefined,
        progress: setProgress,
      });
      if (task.signal.aborted) return;
      if (result.status === 'cancelled') return;
      setFailed(result.status === 'unavailable');
      if (result.status === 'unsupported') {
        setLast(undefined);
        setIssue('This battery controller is not supported.');
      } else if (result.status === 'complete' || result.status === 'partial') {
        setLast({data: result.snapshot, source});
        if (result.status === 'partial') setIssue('Some readings could not be refreshed.');
      } else setIssue('Could not read the battery. Reconnect and try again.');
    } catch {
      if (!task.signal.aborted) {
        setFailed(true);
        setIssue('Could not read the battery. Reconnect and try again.');
      }
    } finally {
      if (request.current === task) {
        request.current = undefined;
        setProgress(null);
      }
    }
  }
  return (
    <View style={[styles.card, {backgroundColor: p.card, paddingVertical: 12}]}>
      <PressMotion
        accessibilityRole="button"
        accessibilityState={{expanded: open}}
        accessibilityLabel={t('Battery details')}
        style={{minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10}}
        onPress={() => {
          if (open) cancel();
          else if (!last || !current || failed || batteryCaptureIsOld(last.data.spec.at, true, Date.now()))
            void refresh();
          setOpen(!open);
        }}
      >
        <Ionicons name="battery-charging-outline" size={23} color={p.accent} />
        <Text style={{color: p.text, fontSize: 18, flex: 1, fontWeight: '700'}}>Battery details</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={19} color={p.muted} />
      </PressMotion>
      {open && (
        <MotionView style={{gap: 12, paddingBottom: 6}}>
          {!!issue && (
            <Text accessibilityRole="alert" style={{color: p.muted}}>
              {issue}
            </Text>
          )}
          {last && (
            <Readings data={last.data} current={current && foreground && !failed} partial={!!issue} />
          )}
          {source ? (
            <Button
              title="Refresh"
              icon="refresh-outline"
              onPress={() => void refresh()}
              secondary
              loading={progress !== null}
              progress={progress}
            />
          ) : (
            <Text style={{color: p.muted}}>Reconnect to refresh these readings.</Text>
          )}
        </MotionView>
      )}
    </View>
  );
});
