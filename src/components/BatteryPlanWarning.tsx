// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React, {useEffect, useMemo, useState} from 'react';
import {View, ActivityIndicator} from 'react-native';
import {useLastBattery} from '../services/lastBattery';
import {recentBatteryCharge} from '../core/lastBattery';
import type {Route, Vehicle} from '../core/types';
import {batteryCosts, batteryReserve, connectedPlanningCharge} from '../core/batteryPlan';
import {routePreferences} from '../core/routePreferences';
import {returnBatteryRoute} from '../services/returnBatteryRoute';
import {useStore} from '../services/store';
import {useBluetoothDisplay, useBluetoothLease} from '../bluetooth/react';
import {canPairVehicle} from '../bluetooth/policy';
import Text from './LocalizedText';
import {usePalette} from './ui';
import {t} from '../i18n/core';

type Trip = {route: Route; vehicle: Vehicle};

export default function BatteryPlanWarning(props: Trip) {
  const {navigationOptions} = useStore();
  if (!navigationOptions.batteryAwarePlanning || !canPairVehicle(props.vehicle.id)) return null;
  return <BatteryEstimate {...props} />;
}

function BatteryEstimate({route, vehicle}: Trip) {
  const {navigationOptions: n, places} = useStore();
  const bt = useBluetoothDisplay(vehicle.id, 'battery'), p = usePalette();
  const destination = route.coordinates.at(-1);
  const target = n.batteryReturnPlaceId === '@start'
    ? route.coordinates[0]
    : places.find(v => v.id === n.batteryReturnPlaceId)?.coordinate;
  const cached = recentBatteryCharge(useLastBattery(vehicle.id), n.useLastBattery, n.assumedBatteryPercent);
  const actual = connectedPlanningCharge(bt, vehicle.id);
  useBluetoothLease(vehicle.id, true);

  const custom = n.planReturnTrip && !!n.batteryReturnPlaceId;
  const key = JSON.stringify([destination, target, route.kind, vehicle.id, vehicle.maxSpeed, vehicle.ridingLimit, routePreferences(n)]);
  const [result, setResult] = useState<{key: string; route?: Route; failed?: boolean} | null>(null);
  useEffect(() => {
    if (!custom || !destination || !target) return;
    let cancelled = false;
    void returnBatteryRoute(destination, target, route.kind, vehicle, routePreferences(n))
      .then(back => { if (!cancelled) setResult({key, route: back}); })
      .catch(() => { if (!cancelled) setResult({key, failed: true}); });
    return () => { cancelled = true; };
    // Only refetch for a different trip, speed cap or route preference.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [custom, key]);
  const back = custom && result?.key === key ? result : undefined;
  const missingTarget = custom && (!destination || !target);
  const includeReturn = n.planReturnTrip && (!custom || !!back?.route);
  const cost = useMemo(() => batteryCosts(route, vehicle, includeReturn, back?.route),
    [route, vehicle, includeReturn, back?.route]);
  const plan = batteryReserve(cost, actual ?? cached.percent, n.batteryReservePercent);
  if (!plan) return null;
  const amber = p.dark ? '#FFBF71' : '#924D0B';
  const outbound = Math.max(0, plan.needed - plan.returnNeeded);
  const row = (icon: React.ComponentProps<typeof Ionicons>['name'], label: string) => (
    <View style={{flexDirection: 'row', alignItems: 'center', gap: 7}}>
      <Ionicons aria-hidden name={icon} size={18} color={p.accent} />
      <Text style={{color: p.text, fontSize: 14, flexShrink: 1}}>{label}</Text>
    </View>
  );
  return <View style={{gap: 11}}>
    {custom && !missingTarget && !back && <View style={{flexDirection: 'row', gap: 5, alignItems: 'center'}}>
      <ActivityIndicator size="small" color={p.muted} />
      <Text style={{color: p.muted, fontSize: 12, flexShrink: 1}}>Checking return battery…</Text>
    </View>}
    {plan.warning && <Text accessibilityRole="alert" style={{color: amber, fontSize: 12, fontWeight: '700'}}>Battery reserve may be insufficient.</Text>}
    {row('battery-half-outline', t('Estimated {percent}% usage').replace('{percent}', outbound.toFixed(0)))}
    {plan.returnTrip && row('return-down-back-outline', t('Estimated return usage {percent}%').replace('{percent}', plan.returnNeeded.toFixed(0)))}
    {plan.available !== null && row('battery-charging-outline', t('Estimated arrival charge {percent}%').replace('{percent}', Math.max(0, plan.available - outbound).toFixed(0)))}
    {actual === null && cached.source === 'assumed' && <Text style={{color: amber, fontSize: 12}}>{t('Assuming {percent}% battery').replace('{percent}', cached.percent.toFixed(0))}</Text>}
    {(missingTarget || back?.failed) && <Text style={{color: amber, fontSize: 12}}>Return route unavailable. Battery estimate covers the outward trip only.</Text>}
  </View>;
}
