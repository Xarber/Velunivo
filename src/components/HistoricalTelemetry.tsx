// SPDX-License-Identifier: AGPL-3.0-only
import React, {useEffect, useMemo, useState, useSyncExternalStore} from 'react';
import {ActivityIndicator, View} from 'react-native';
import {useBluetoothPreferences} from '../bluetooth/react';
import {metricVisible} from '../bluetooth/preferences';
import type {AnalyticsPoint} from '../core/advancedTelemetry';
import {createTrendReader} from '../core/historicalTelemetry';
import {languageTag, t} from '../i18n/core';
import {presentationRides} from '../services/rideHistory';
import {advancedRideAnalytics} from '../services/advancedTelemetry';
import {getAppDataRevision, subscribeDataChange} from '../services/dataChange';
import {useStore} from '../services/store';
import InfoButton from './InfoButton';
import Text from './LocalizedText';
import ProgressTrack from './ProgressTrack';
import SegmentPicker from './SegmentPicker';
import TelemetryChart from './TelemetryChart';
import {Button, usePalette} from './ui';

const periods = [
  {key: '7', title: '7 days'},
  {key: '30', title: '30 days'},
  {key: '0', title: 'All time'},
];
export default function HistoricalTelemetry({vehicleId, revision}: {vehicleId: string; revision: number}) {
  const p = usePalette(),
    {navigationOptions: n} = useStore();
  const [days, setDays] = useState('30');
  const imported = useSyncExternalStore(subscribeDataChange, getAppDataRevision, getAppDataRevision);
  const ranges = n.analyticsSpeedRanges,
    starts = n.accelerationBenchmarks;
  const version = JSON.stringify([vehicleId, revision, ranges, starts, imported]);
  return (
    <View style={{gap: 14}}>
      <View style={{flexDirection: 'row', alignItems: 'center', gap: 12}}>
        <Text accessibilityRole="header" style={{color: p.text, fontSize: 20, fontWeight: '700', flex: 1}}>
          Historical telemetry
        </Text>
        <InfoButton title={t('Historical telemetry')}>
          Each point is one ride. Trends are observational; changes in route, load, weather and riding mode can
          affect the result. Missing metrics are omitted.
        </InfoButton>
      </View>
      <SegmentPicker label="Historical telemetry" items={periods} value={days} onSelect={setDays} />
      <Period key={version} vehicleId={vehicleId} days={days} ranges={ranges} starts={starts} />
    </View>
  );
}

function Period({
  vehicleId,
  days,
  ranges,
  starts,
}: {
  vehicleId: string;
  days: string;
  ranges?: string;
  starts?: string;
}) {
  const [read] = useState(() => createTrendReader((ride) => advancedRideAnalytics(ride, ranges, starts)));
  return <TrendList key={days} vehicleId={vehicleId} days={Number(days)} read={read} />;
}

function TrendList({
  vehicleId,
  days,
  read,
}: {
  vehicleId: string;
  days: number;
  read: ReturnType<typeof createTrendReader>;
}) {
  const {preferences: visibility} = useBluetoothPreferences(),
    p = usePalette(),
    {navigationOptions: n} = useStore();
  const [limit, setLimit] = useState(25),
    [points, setPoints] = useState<AnalyticsPoint[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [progress, setProgress] = useState<number | null>(null),
    [busy, setBusy] = useState(true);
  const [total, setTotal] = useState(0),
    [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    const start = Date.now() - days * 86400000;
    void presentationRides()
      .then(async (rides) => {
        if (!alive) return;
        const all = rides
          .filter(
            (r) => r.vehicle.id === vehicleId && r.status !== 'recording' && (!days || r.startedAt >= start)
          )
          .sort((a, b) => b.startedAt - a.startedAt);
        const result = await read(all, limit, setProgress, () => !alive);
        if (alive && result) {
          setPoints(result);
          setTotal(all.length);
          setSelected(null);
        }
      })
      .catch(() => {
        if (alive) setError(true);
      })
      .finally(() => {
        if (alive) setBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [vehicleId, days, limit, read]);
  const scale = n.unit === 'mi' ? 1 / 1.609344 : 1;
  const charts = useMemo(
    () =>
      (
        [
          {field: 'speedCalibration', title: 'Speed calibration trend', unit: '×'},
          {field: 'accelerationBenchmark', title: 'Observed 0–20 km/h acceleration trend', unit: 's'},
          {
            field: 'sustainedSpeed',
            title: 'Sustained speed trend',
            unit: n.unit === 'mi' ? 'mph' : 'km/h',
            scale,
          },
          {field: 'efficiency', title: 'Energy efficiency trend', unit: 'Wh/km'},
          {field: 'netWh', title: 'Energy consumption trend', unit: 'Wh'},
          {field: 'battery', title: 'Battery consumption trend', unit: '%'},
          {field: 'speedKmh', title: 'Moving speed trend', unit: n.unit === 'mi' ? 'mph' : 'km/h', scale},
          {
            field: 'vehicleKmh',
            title: 'Maximum vehicle speed trend',
            unit: n.unit === 'mi' ? 'mph' : 'km/h',
            scale,
          },
          {field: 'voltage', title: 'Battery voltage trend', unit: 'V'},
          {field: 'voltageSag', title: 'Voltage sag trend', unit: 'V'},
          {field: 'temperature', title: 'Temperature change trend', unit: '°C'},
          {field: 'calibration', title: 'Distance calibration trend', unit: '×'},
          {field: 'interruptions', title: 'Connection interruption trend', unit: ''},
          {field: 'quality', title: 'Telemetry quality trend', unit: '%'},
        ] as const
      )
        .filter((item) =>
          metricVisible(
            visibility,
            item.field === 'voltage' || item.field === 'voltageSag'
              ? 'voltage'
              : item.field === 'temperature'
                ? 'batteryTemperature'
                : item.field === 'battery'
                  ? 'batteryPercent'
                  : item.field === 'speedKmh' ||
                      item.field === 'vehicleKmh' ||
                      item.field === 'speedCalibration' ||
                      item.field === 'accelerationBenchmark' ||
                      item.field === 'sustainedSpeed'
                    ? 'speed'
                    : item.field === 'calibration'
                      ? 'odometer'
                      : item.field === 'netWh' || item.field === 'efficiency'
                        ? 'power'
                        : 'signal'
          )
        )
        .filter((item) => {
          let count = 0;
          for (const point of points) if (Number.isFinite(point[item.field]) && ++count === 2) return true;
          return false;
        }),
    [n.unit, scale, visibility, points]
  );
  const locale = languageTag();
  return (
    <>
      {error && (
        <Text accessibilityRole="alert" style={{color: p.text}}>
          Could not read historical analytics.
        </Text>
      )}
      {!busy && !error && !points.length && <Text style={{color: p.muted}}>No rides in this period.</Text>}
      {!busy && !error && points.length > 0 && charts.length === 0 && (
        <Text style={{color: p.muted}}>Trends need two rides with matching readings.</Text>
      )}
      {selected !== null && points[selected] && (
        <Text translate={false} style={{color: p.muted}}>
          {new Date(points[selected].at).toLocaleString(locale)}
        </Text>
      )}
      {charts.map((item) => (
        <TelemetryChart
          key={item.field}
          title={t(item.title)}
          points={points}
          field={item.field}
          unit={item.unit}
          scale={'scale' in item ? item.scale : 1}
          selected={selected}
          onSelect={setSelected}
          maxGap={Infinity}
        />
      ))}
      {busy && (
        <View style={{gap: 8}}>
          <View style={{flexDirection: 'row', gap: 8, alignItems: 'center'}}>
            {progress === null && <ActivityIndicator color={p.accent} />}
            <Text style={{flex: 1, color: p.muted}}>Analyzing rides</Text>
            {progress !== null && <Text style={{color: p.text}}>{Math.round(progress * 100)}%</Text>}
          </View>
          {progress !== null && <ProgressTrack label={t('Analyzing rides')} ratio={progress} />}
        </View>
      )}
      {!busy && !error && total > limit && (
        <Button
          title={t('Show more')}
          secondary
          onPress={() => {
            setProgress(null);
            setBusy(true);
            setLimit((v) => v + 25);
          }}
        />
      )}
    </>
  );
}
