// SPDX-License-Identifier: AGPL-3.0-only
import {useRideBatteryEstimate} from '../services/useRideBatteryEstimate';
import {useStore} from '../services/store';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import {BridgeSnapshot} from '../bluetooth/types';
import React from 'react';
import {View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {useBluetoothDisplay, useBluetoothPreferences} from '../bluetooth/react';
import {dashboardReading, canPairVehicle} from '../bluetooth/policy';
import {retainedReading} from '../bluetooth/telemetry';
import {metricVisible} from '../bluetooth/preferences';
import {usePalette} from './ui';
export default function VehicleBatteryBadge({
  vehicleId,
  now,
  snapshot: recorded,
  meters,
}: {
  vehicleId: string;
  now: number;
  meters?: number;
  snapshot?: BridgeSnapshot;
}) {
  const p = usePalette(),
    live = useBluetoothDisplay(vehicleId, !recorded && 'battery'),
    snapshot = recorded || live,
    {preferences} = useBluetoothPreferences();
  const retained =
      canPairVehicle(vehicleId) &&
      snapshot.vehicleId === vehicleId &&
      metricVisible(preferences, 'batteryPercent')
        ? retainedReading(snapshot.fields, 'batteryPercent', now)
        : undefined,
    battery = retained?.reading;
  const amber = p.dark ? '#FFBF71' : '#924D0B';
  const {navigationOptions: n} = useStore(),
    estimate = useRideBatteryEstimate(
      vehicleId,
      meters,
      now,
      snapshot.vehicleId === vehicleId && snapshot.state === 'connected',
      !recorded && n.useLastBattery && metricVisible(preferences, 'batteryPercent')
    );
  if (!recorded && (snapshot.vehicleId !== vehicleId || snapshot.state !== 'connected')) {
    if (!estimate) return null;
    return (
      <View
        accessible
        accessibilityLabel={
          t('Estimated') +
          ' ' +
          Math.round(estimate.percent) +
          '%, ' +
          t('Last battery reading') +
          ' ' +
          Math.round(estimate.lastPercent) +
          '%'
        }
        style={{
          backgroundColor: p.card,
          borderRadius: 12,
          padding: 7,
          gap: 3,
          alignItems: 'center',
          maxWidth: 134,
        }}
      >
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 4}}>
          <Ionicons aria-hidden name="battery-half-outline" size={16} color={amber} />
          <Text style={{color: amber, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums']}}>
            {Math.round(estimate.percent)}%
          </Text>
        </View>
        <Text style={{color: amber, fontSize: 12, textAlign: 'center', fontWeight: '600'}}>Estimated</Text>
        <Text translate={false} style={{color: p.muted, fontSize: 12, textAlign: 'center'}}>
          {t('Last reading')} {Math.round(estimate.lastPercent)}%
        </Text>
      </View>
    );
  }
  if (
    !battery ||
    typeof battery.value !== 'number' ||
    !Number.isFinite(battery.value) ||
    battery.value < 0 ||
    battery.value > 100
  )
    return null;
  const percent = battery.value,
    charging =
      metricVisible(preferences, 'charging') &&
      dashboardReading(snapshot, vehicleId, 'charging', now)?.value === true;
  const color = charging
    ? p.dark
      ? '#65DB96'
      : '#176C3A'
    : retained?.stale
      ? amber
      : percent < 20
        ? p.dark
          ? '#FFA79E'
          : '#A12820'
        : percent < 40
          ? amber
          : p.text;
  const label = [
    t(snapshot.simulated ? 'Simulated vehicle' : 'Vehicle battery'),
    Math.round(percent) + '%',
    retained?.stale && t('Last reading'),
    charging && t('Charging'),
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{gap: 3, alignItems: 'center', backgroundColor: p.card, borderRadius: 11, padding: 7}}
    >
      <View
        style={{flexDirection: 'row', gap: 5, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center'}}
      >
        {charging ? (
          <Ionicons aria-hidden name="battery-charging-outline" size={21} color={color} />
        ) : (
          <View
            style={{width: 22, height: 12, borderWidth: 1.5, borderColor: color, borderRadius: 3, padding: 1}}
          >
            <View style={{backgroundColor: color, width: `${percent}%`, height: '100%', borderRadius: 1}} />
          </View>
        )}
        <Text style={{color, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums']}}>
          {Math.round(percent)}%
        </Text>
      </View>
      {snapshot.simulated && <Text style={{color: p.muted, fontSize: 12}}>Demo</Text>}
      {retained?.stale && <Text style={{color: amber, fontSize: 12, textAlign: 'center'}}>Last reading</Text>}
    </View>
  );
}
