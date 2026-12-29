// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import SegmentPicker from './SegmentPicker';
import {RideMetric} from './RideSummary';
import InfoButton from './InfoButton';
import ProgressTrack from './ProgressTrack';
import {RowGroup, InlineAction} from './InsetRows';
import MotionView from './MotionView';
import TelemetryEvidence from './TelemetryEvidence';
import {
  telemetryInsights,
  normalizedComparisons,
  SensorQuality,
  TelemetryInsight,
  NormalizedComparison,
} from '../core/telemetryInsights';
import {recentCandidates, type Comparison} from '../core/rideComparison';
import {presentationRides} from '../services/rideHistory';
import TelemetryScatter from './TelemetryScatter';
import {useBluetoothPreferences} from '../bluetooth/react';
import {metricVisible} from '../bluetooth/preferences';
import React, {useEffect, useMemo, useState} from 'react';
import {ScrollView, View, ActivityIndicator} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useIsFocused, useLocalSearchParams} from 'expo-router';
import {AdvancedAnalytics} from '../core/advancedTelemetry';
import {RecordedRide} from '../core/recordings';
import {
  comparisonForRide,
  rideAnalysisWithSensors,
  comparableEfficiency,
} from '../services/advancedTelemetry';
import {useStore} from '../services/store';
import {goBack} from '../services/navigation';
import RideMap from './RideMap';
import TelemetryChart from './TelemetryChart';
import Text from './LocalizedText';
import {IconButton, usePalette} from './ui';
import {languageTag, t} from '../i18n/core';
import {recordedTime} from '../core/playback';
import {displaySpeed, distanceLeft, rideDistanceValue} from '../core/rideView';
function recordedRoute(r: RecordedRide): import('../core/types').Route {
  return {
    id: 'analytics-' + r.id,
    name: r.name,
    kind: 'track',
    source: 'gpx',
    coordinates: r.trace?.flat() || r.preview,
    steps: [],
    details: {},
    warnings: [],
  };
}
function metricIcon(label:string):keyof typeof Ionicons.glyphMap{
  if(/temperature/i.test(label))return 'thermometer-outline';
  if(/voltage/i.test(label))return 'pulse-outline';
  if(/battery/i.test(label))return 'battery-half-outline';
  if(/recovered|regenerative/i.test(label))return 'battery-charging-outline';
  if(/efficiency/i.test(label))return 'leaf-outline';
  if(/energy|power|electrical/i.test(label))return 'flash-outline';
  if(/time|interval/i.test(label))return 'time-outline';
  if(/distance/i.test(label))return 'navigate-outline';
  if(/speed|^P[0-9]/i.test(label))return 'speedometer-outline';
  if(/connection|bluetooth/i.test(label))return 'bluetooth-outline';
  if(/gps/i.test(label))return 'locate-outline';
  return 'alert-circle-outline';
}
const sections = [
  'Overview',
  'Performance',
  'Electrical',
  'Battery & temperature',
  'Diagnostics',
  'Compare',
].map((title) => ({key: title, title}));
export default function AdvancedRideAnalytics() {
  const {id} = useLocalSearchParams<{id: string}>();
  const {navigationOptions: n} = useStore();
  return <Report key={JSON.stringify([id, n.analyticsSpeedRanges, n.accelerationBenchmarks])} id={id} />;
}
function Report({id}: {id: string}) {
  const focused = useIsFocused();
  const p = usePalette(),
    {navigationOptions: n} = useStore(),
    {preferences: visibility} = useBluetoothPreferences(),
    [comparisons, setComparisons] = useState<NormalizedComparison[]>([]),
    [sensors, setSensors] = useState<SensorQuality[]>([]),
    [insights, setInsights] = useState<TelemetryInsight[]>([]),
    [ride, setRide] = useState<RecordedRide | null>(null),
    [data, setData] = useState<AdvancedAnalytics | null>(null),
    [section, setSection] = useState('Overview'),
    [selected, setSelected] = useState<number | null>(null),
    [error, setError] = useState(''),
    [comparison, setComparison] = useState<ReturnType<typeof comparableEfficiency>>(null),
    [others, setOthers] = useState<RecordedRide[]>([]),
    [compareId, setCompareId] = useState(''),
    [other, setOther] = useState<Comparison | null>(null);
  useEffect(() => {
    if (!focused) return;
    let alive = true;
    void presentationRides()
      .then(async (rides) => {
        const item = rides.find((r) => r.id === id);
        if (!item) throw new Error('Recorded ride not found.');
        if (!alive) return;
        const {analytics: result, sensors} = await rideAnalysisWithSensors(
          item,
          n.analyticsSpeedRanges,
          n.accelerationBenchmarks
        );
        if (!alive) return;
        setError('');
        setComparison(null);
        setComparisons([]);
        setRide(item);
        setData(result);
        setSensors(sensors ?? []);
        const recent = rides
          .filter((r) => r.id !== id && r.vehicle.id === item.vehicle.id && r.status !== 'recording')
          .sort((a, b) => b.startedAt - a.startedAt);
        setOthers(recent);
        setInsights(telemetryInsights({ride: item, analytics: result}, []));
        const peers = [];
        const candidates = recentCandidates(item, result, recent);
        if (!candidates.length) return;
        for (const r of candidates) {
          if (!alive) return;
          try {
            const analytics = await comparisonForRide(r, n.analyticsSpeedRanges, n.accelerationBenchmarks);
            peers.push({ride: r, analytics});
          } catch {
            if (alive) setError('Some comparison rides could not be loaded.');
          }
        }
        if (!alive) return;
        setComparison(comparableEfficiency(item, result, peers));
        setInsights(telemetryInsights({ride: item, analytics: result}, peers));
        setComparisons(normalizedComparisons({ride: item, analytics: result}, peers));
      })
      .catch(() => {
        if (alive) {
          setData(null);
          setRide(null);
          setError('Could not read ride analytics.');
        }
      });
    return () => {
      alive = false;
    };
  }, [focused, id, n.analyticsSpeedRanges, n.accelerationBenchmarks]);
  const peer = others.find((r) => r.id === compareId) ?? others[0];
  const [failedPeer, setFailedPeer] = useState('');
  const locale = languageTag();
  const formats=useMemo(()=>[0,1,2,3].map(digits=>new Intl.NumberFormat(locale,{
    minimumFractionDigits:digits,maximumFractionDigits:digits,
  })),[locale]);
  const labels = useMemo(() => {
    const date = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    return others
      .slice(0, 30)
      .map((ride) => ({key: ride.id, title: date.format(ride.startedAt), literal: true}));
  }, [locale, others]);
  useEffect(() => {
    let alive = true;
    if (focused && peer && section === 'Compare')
      void comparisonForRide(peer, n.analyticsSpeedRanges, n.accelerationBenchmarks)
        .then((value) => {
          if (alive) setOther(value);
        })
        .catch(() => {
          if (alive) setFailedPeer(peer.id);
        });
    return () => {
      alive = false;
    };
  }, [focused, peer, section, n.analyticsSpeedRanges, n.accelerationBenchmarks]);
  const mapRoute = useMemo(() => (ride ? recordedRoute(ride) : null), [ride]);
  const mapRoutes = useMemo(() => (mapRoute ? [mapRoute] : []), [mapRoute]);
  const point = selected === null ? undefined : data?.series[selected];
  const bounds = useMemo(() => {
    if (!point) return;
    const [x, y] = point.coordinate;
    return [x - 0.003, y - 0.002, x + 0.003, y + 0.002] as [number, number, number, number];
  }, [point]);
  const placeholder = (message: string) => (
    <View style={{gap: 10, padding: 20, borderRadius: 18, alignItems: 'center', backgroundColor: p.card}}>
      <Ionicons aria-hidden name="pulse-outline" size={24} color={p.muted} />
      <Text style={{textAlign: 'center', fontSize: 15, color: p.muted}}>{message}</Text>
    </View>
  );
  const allowed = (label: string) => {
    const field = /voltage/i.test(label)
      ? 'voltage'
      : /temperature/i.test(label)
        ? 'batteryTemperature'
        : /power|energy|efficiency/i.test(label)
          ? 'power'
          : /speed|^P\d/i.test(label)
            ? 'speed'
            : /battery us/i.test(label)
              ? 'batteryPercent'
              : undefined;
    return !field || metricVisible(visibility, field);
  };
  const metric = (label: string, value: number | undefined, unit = '', digits = 1) =>
    allowed(label) && value !== undefined && Number.isFinite(value) ? (
      <RideMetric card key={label} icon={metricIcon(label)} label={label}
        value={formats[digits].format(value)+(unit?(unit==='%'?'':' ')+unit:'')}/>
    ) : null;
  const tripTime = ride && recordedTime(ride, data?.duration);
  const speedScale = n.unit === 'mi' ? 1 / 1.609344 : 1,
    speedUnit = n.unit === 'mi' ? 'mph' : 'km/h';
  const chart = (
    title: string,
    field: React.ComponentProps<typeof TelemetryChart>['field'],
    unit: string,
    scale = 1
  ) =>
    data &&
    metricVisible(
      visibility,
      field === 'voltage'
        ? 'voltage'
        : field === 'current'
          ? 'current'
          : field === 'battery'
            ? 'batteryPercent'
            : field === 'temperature'
              ? 'batteryTemperature'
              : field === 'vehicleKmh' || field === 'gpsKmh' || field === 'acceleration'
                ? 'speed'
                : 'power'
    ) && (
      <TelemetryChart
        key={field}
        title={t(title)}
        field={field}
        unit={unit}
        scale={scale}
        points={data.series}
        selected={selected}
        onSelect={setSelected}
      />
    );
  return (
    <SafeAreaView style={{flex: 1, backgroundColor: p.bg}}>
      <ScrollView
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          padding: 20,
          gap: 16,
          maxWidth: 850,
          width: '100%',
          alignSelf: 'center',
          paddingBottom: 110,
        }}
      >
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 12}}>
          <IconButton label={t('Back')} icon="chevron-back" onPress={() => goBack('/offline/rides')} />
          <Text style={{flex: 1, color: p.text, fontSize: 26, fontWeight: '800'}}>Ride analytics</Text>
        </View>
        {ride && (
          <Text translate={false} numberOfLines={2} style={{color: p.muted}}>
            {ride.name} · {new Date(ride.startedAt).toLocaleString(locale)}
          </Text>
        )}
        {!data && !error && <ActivityIndicator accessibilityLabel={t('Analyzing rides')} color={p.accent} />}
        {!!error && (
          <Text accessibilityRole="alert" style={{color: p.muted}}>
            {error}
          </Text>
        )}
        {data && ride && (
          <>
            <View style={{height: 216, borderRadius: 22, overflow: 'hidden'}}>
              {focused && <RideMap
                toolsTop={10}
                routes={mapRoutes}
                selected={mapRoute}
                position={point?.coordinate}
                mapBounds={bounds}
              />}
            </View>
            {point && (
              <View style={{flexDirection: 'row', alignItems: 'center', gap: 8}}>
                <Ionicons aria-hidden name="time-outline" size={20} color={p.accent} />
                <Text translate={false} style={{color: p.text, fontVariant: ['tabular-nums'], flex: 1}}>
                  {new Date(point.at).toLocaleTimeString(locale)}
                </Text>
                <IconButton
                  label={t('Show full route')}
                  icon="expand-outline"
                  onPress={() => setSelected(null)}
                />
              </View>
            )}
            <SegmentPicker label="Ride analytics" items={sections} value={section} onSelect={setSection} />
            {section === 'Overview' && (
              <>
                <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 10}}>
                  {metric('Distance', rideDistanceValue(ride.meters, n.unit), n.unit)}
                  {tripTime && <RideMetric card icon={metricIcon('Trip time')} label="Trip time" value={tripTime}/>}
                  {metric('Moving time', data.movingSeconds / 60, 'min')}
                  {metric(
                    'Average moving speed',
                    data.averageMovingKmh === undefined
                      ? undefined
                      : displaySpeed(data.averageMovingKmh, n.unit),
                    speedUnit
                  )}
                  {metric(
                    'Maximum GPS speed',
                    data.maxGPSKmh === undefined ? undefined : displaySpeed(data.maxGPSKmh, n.unit),
                    speedUnit
                  )}
                  {metric(
                    'Maximum vehicle speed',
                    data.maxVehicleKmh === undefined ? undefined : displaySpeed(data.maxVehicleKmh, n.unit),
                    speedUnit
                  )}
                  {metric('Battery used', data.batteryDrop ?? ride.batteryUsagePercent, '%')}
                  {metric(
                    'Net energy',
                    data.electrical.coveredSeconds ? data.electrical.netWh : undefined,
                    'Wh'
                  )}
                  {metric('Energy efficiency', data.whPerKm, 'Wh/km')}
                  {metric('Battery temperature change', data.temperatureChange, '°C')}
                  {metric(
                    'Largest observed voltage sag',
                    data.sag.length ? data.sag.reduce((max, e) => Math.max(max, e.drop), 0) : undefined,
                    'V'
                  )}
                </View>
                <View style={{flexDirection: 'row', gap: 12, alignItems: 'center'}}>
                  <View style={{flex: 1, gap: 6}}>
                    <Text style={{color: p.text, fontWeight: '600'}}>
                      {t('Telemetry quality')} · {Math.round(data.quality.score)}%
                    </Text>
                    <ProgressTrack label={t('Telemetry quality')} ratio={data.quality.score / 100} />
                  </View>
                  <InfoButton title={t('Telemetry quality')}>
                    Energy covers fresh electrical intervals only. Efficiency requires at least 80% electrical
                    and GPS coverage. This is not a battery-health diagnosis.
                  </InfoButton>
                </View>
                {metricVisible(visibility, 'power') && comparison && (
                  <Text style={{color: p.muted}}>
                    {t('Efficiency versus comparable rides') +
                      ' · ' +
                      comparison.changePercent.toFixed(0) +
                      '% · ' +
                      comparison.rides +
                      ' ' +
                      t('rides')}
                    {!comparison.terrainKnown ? ' · ' + t('Elevation unavailable') : ''}
                  </Text>
                )}
              </>
            )}
            {section === 'Performance' && (
              <>
                <TelemetryScatter
                  title={t('Speed versus voltage')}
                  points={data.series}
                  xField="voltage"
                  yField="speedKmh"
                  xUnit="V"
                  yUnit={speedUnit}
                  yScale={speedScale}
                  selected={selected}
                  onSelect={setSelected}
                />
                <TelemetryScatter
                  title={t('Speed versus power')}
                  points={data.series}
                  xField="power"
                  yField="speedKmh"
                  xUnit="W"
                  yUnit={speedUnit}
                  yScale={speedScale}
                  selected={selected}
                  onSelect={setSelected}
                />
                <TelemetryScatter
                  title={t('Speed versus battery charge')}
                  points={data.series}
                  xField="battery"
                  yField="speedKmh"
                  xUnit="%"
                  yUnit={speedUnit}
                  yScale={speedScale}
                  selected={selected}
                  onSelect={setSelected}
                />
                {chart('Vehicle speed over time', 'vehicleKmh', speedUnit, speedScale)}
                {chart('GPS speed over time', 'gpsKmh', speedUnit, speedScale)}
                {chart('Acceleration', 'acceleration', 'm/s²')}
                <View style={{flexDirection: 'row', gap: 10, flexWrap: 'wrap'}}>
                  {Object.entries(data.percentiles).map(([key, value]) =>
                    metric(key, value === undefined ? undefined : value * speedScale, speedUnit)
                  )}
                  {metric(
                    'Speed variability',
                    data.consistency === undefined ? undefined : data.consistency * 100,
                    '%'
                  )}
                  {metric('Acceleration energy', data.accelerationWh, 'Wh')}
                </View>
                {metricVisible(visibility, 'speed') && (
                  <PerformanceBands data={data} speedScale={speedScale} speedUnit={speedUnit} unit={n.unit} />
                )}
              </>
            )}
            {section === 'Electrical' && (
              <>
                {!data.energySource &&
                  !data.series.some(
                    (row) => row.current !== undefined || row.voltage !== undefined || row.power !== undefined
                  ) &&
                  placeholder(t('No electrical readings for this ride.'))}
                {chart('Battery voltage', 'voltage', 'V')}
                {chart('Battery current', 'current', 'A')}
                {chart('Electrical power', 'power', 'W')}
                {chart('Cumulative energy', 'netWh', 'Wh')}
                {chart('Recovered energy', 'recoveredWh', 'Wh')}
                <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 10}}>
                  {metric(
                    'Energy consumed',
                    data.electrical.coveredSeconds ? data.electrical.consumedWh : undefined,
                    'Wh'
                  )}
                  {metric(
                    'Energy recovered',
                    data.electrical.coveredSeconds ? data.electrical.recoveredWh : undefined,
                    'Wh'
                  )}
                  {metric(
                    'Peak power',
                    data.electrical.coveredSeconds ? data.electrical.peakWatts : undefined,
                    'W',
                    0
                  )}
                  {metric(
                    'Peak regenerative power',
                    data.electrical.coveredSeconds ? data.electrical.peakRecoveredWatts : undefined,
                    'W',
                    0
                  )}
                  {metric('Average net power', data.electrical.meanWatts, 'W', 0)}
                </View>
                {data.energySource && (
                  <Text style={{color: p.muted, fontSize: 12}}>
                    {data.energySource === 'calculated'
                      ? 'Power calculated from measured voltage and current.'
                      : 'Power reported by the vehicle.'}
                  </Text>
                )}
              </>
            )}
            {section === 'Battery & temperature' && (
              <>
                {!data.series.some(
                  (row) =>
                    row.battery !== undefined || row.temperature !== undefined || row.voltage !== undefined
                ) && placeholder(t('No battery readings for this ride.'))}
                <TelemetryScatter
                  title={t('Temperature versus power')}
                  points={data.series}
                  xField="power"
                  yField="temperature"
                  xUnit="W"
                  yUnit="°C"
                  selected={selected}
                  onSelect={setSelected}
                />
                <TelemetryScatter
                  title={t('Temperature versus current')}
                  points={data.series}
                  xField="current"
                  yField="temperature"
                  xUnit="A"
                  yUnit="°C"
                  selected={selected}
                  onSelect={setSelected}
                />
                <TelemetryScatter
                  title={t('Voltage versus current')}
                  points={data.series}
                  xField="current"
                  yField="voltage"
                  xUnit="A"
                  yUnit="V"
                  selected={selected}
                  onSelect={setSelected}
                />
                {chart('Battery percentage', 'battery', '%')}
                {chart('Battery temperature', 'temperature', '°C')}
                {chart('Voltage discharge curve', 'voltage', 'V')}
                <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 10}}>
                  {metric('Observed resting voltage', data.restingVoltage, 'V')}
                  {metric('Observed loaded voltage', data.loadedVoltage, 'V')}
                  {metric('Battery temperature change', data.temperatureChange, '°C')}
                </View>
                {metricVisible(visibility, 'voltage') &&
                  data.sag.slice(0, 20).map((s, i) => (
                    <View key={i} style={{padding: 12, borderRadius: 14, backgroundColor: p.card}}>
                      <Text translate={false} style={{color: p.text}}>
                        {new Date(s.at).toLocaleTimeString()} · −{s.drop.toFixed(1)} V
                        {s.current === undefined ? '' : ` · ${s.current.toFixed(1)} A`}
                        {s.recovery === undefined ? '' : ` · +${s.recovery.toFixed(1)} V`}
                      </Text>
                      <Text style={{color: p.muted, fontSize: 12}}>
                        {s.confidence === 'high'
                          ? 'Acceleration and load observed'
                          : 'Acceleration observed; current unavailable'}
                      </Text>
                    </View>
                  ))}
              </>
            )}
            {section === 'Diagnostics' && (
              <>
                <TelemetryEvidence sensors={sensors} insights={insights} comparisons={comparisons} />
                <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 10}}>
                  {metric('GPS coverage', data.quality.gps, '%', 0)}
                  {metric('Electrical coverage', data.quality.electrical, '%', 0)}
                  {metric('Battery coverage', data.quality.battery, '%', 0)}
                  {metric('Bluetooth coverage', data.quality.bluetooth, '%', 0)}
                  {metric('GPS gaps', data.quality.gpsGapSeconds, 's', 0)}
                  {metric('Electrical gaps', data.quality.electricalGapSeconds, 's', 0)}
                  {metric('Connection interruptions', data.quality.interruptions, '', 0)}
                  {metric('Reconnection attempts', data.quality.connectionAttempts, '', 0)}
                  {metric('Connection failures', data.quality.connectionFailures, '', 0)}
                  {metric('Invalid readings', data.quality.invalidReadings, '', 0)}
                  {metric('Median sample interval', data.quality.samplingMedianSeconds, 's')}
                  {metric('P95 sample interval', data.quality.samplingP95Seconds, 's')}
                  {metric('Vehicle / GPS distance', data.gpsOdometer?.factor, '×', 3)}
                  {metric('Distance discrepancy', data.gpsOdometer?.percent, '%')}
                  {metric('Vehicle / GPS speed', data.speedCalibration?.factor, '×', 3)}
                  {metric(
                    'Median speed discrepancy',
                    data.speedCalibration?.medianErrorKmh === undefined
                      ? undefined
                      : data.speedCalibration.medianErrorKmh * speedScale,
                    speedUnit
                  )}
                </View>
                <View style={{flexDirection: 'row', alignItems: 'center', gap: 12}}>
                  <Text style={{flex: 1, color: p.muted}}>How to read these numbers</Text>
                  <InfoButton title={t('Diagnostics')}>
                    Quality is coverage, not certification of sensor accuracy. GPS, battery and electrical
                    confidence are separate. Calibration comparisons need precise GPS and enough overlapping
                    measurements. Firmware is never changed.
                  </InfoButton>
                </View>
              </>
            )}
            {section === 'Compare' &&
              (peer ? (
                <>
                  <Text style={{color: p.muted, fontSize: 14, lineHeight: 20}}>
                    Choose another ride on the same vehicle. Differences in hills, wind, load and riding
                    conditions can affect comparisons.
                  </Text>
                  <SegmentPicker
                    label="Compare"
                    items={labels}
                    value={peer.id}
                    onSelect={(value) => {
                      setCompareId(value);
                      setFailedPeer('');
                    }}
                  />
                  <Text
                    numberOfLines={2}
                    translate={false}
                    style={{color: p.text, fontWeight: '600', fontSize: 17}}
                  >
                    {peer.name}
                  </Text>
                  {other?.rideId === peer.id ? (
                    <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 10}}>
                      {metric('Other ride efficiency', other.whPerKm, 'Wh/km')}
                      {metric(
                        'Other ride moving speed',
                        other.averageMovingKmh === undefined ? undefined : other.averageMovingKmh * speedScale,
                        speedUnit
                      )}
                      {metric('Other ride electrical coverage', other.quality.electrical, '%', 0)}
                      {metric('Other ride battery use', other.batteryDrop, '%')}
                      {metric(
                        'Other ride maximum vehicle speed',
                        other.maxVehicleKmh === undefined ? undefined : other.maxVehicleKmh * speedScale,
                        speedUnit
                      )}
                    </View>
                  ) : failedPeer === peer.id ? (
                    placeholder(t('Could not read ride analytics.'))
                  ) : (
                    <ActivityIndicator color={p.accent} />
                  )}
                </>
              ) : (
                placeholder(t('No other rides on this vehicle.'))
              ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function PerformanceBands({
  data,
  speedScale,
  speedUnit,
  unit,
}: {
  data: AdvancedAnalytics;
  speedScale: number;
  speedUnit: string;
  unit: 'km' | 'mi';
}) {
  const p = usePalette(),
    {preferences} = useBluetoothPreferences();
  const [details, setDetails] = useState(false);
  const bands = data.speedBands.filter((b) => b.seconds > 0);
  const total = bands.reduce((sum, b) => sum + b.seconds, 0);
  const entries = Object.entries(data.benchmarks).filter(([, events]) => events.length > 0);
  const modes = metricVisible(preferences, 'ridingMode') ? Object.entries(data.modes) : [];
  const canSeeEnergy = metricVisible(preferences, 'power');
  function summary(value: {seconds: number; meters: number; coveredSeconds: number; wh: number}) {
    return (
      Math.round(value.seconds) +
      ' s · ' +
      distanceLeft(value.meters, unit) +
      (canSeeEnergy && value.coveredSeconds ? ' · ' + value.wh.toFixed(1) + ' Wh' : '')
    );
  }
  return (
    <>
      {bands.length > 0 && (
        <View style={{gap: 10}}>
          <Text accessibilityRole="header" style={{fontWeight: '700', fontSize: 18, color: p.text}}>
            Time by speed
          </Text>
          <RowGroup>
            <View style={{padding: 16, gap: 16}}>
              {bands.map((b) => {
                const label =
                  (b.from * speedScale).toFixed(0) + '–' + (b.to * speedScale).toFixed(0) + ' ' + speedUnit;
                return (
                  <View style={{gap: 7}} key={b.from}>
                    <View
                      style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        alignItems: 'baseline',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <Text translate={false} style={{color: p.text, fontWeight: '600'}}>
                        {label}
                      </Text>
                      <Text translate={false} style={{color: p.muted, fontSize: 13}}>
                        {summary(b)}
                      </Text>
                    </View>
                    <ProgressTrack label={label} ratio={b.seconds / total} thin />
                  </View>
                );
              })}
            </View>
          </RowGroup>
        </View>
      )}
      {entries.length > 0 && (
        <View style={{gap: 10}}>
          <Text accessibilityRole="header" style={{fontWeight: '700', fontSize: 18, color: p.text}}>
            Observed acceleration
          </Text>
          <RowGroup>
            <View style={{padding: 16, gap: 12}}>
              {entries.map(([target, events]) => (
                <View
                  key={target}
                  style={{flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8}}
                >
                  <Text translate={false} style={{color: p.text}}>
                    0–{(Number(target) * speedScale).toFixed(0)} {speedUnit}
                  </Text>
                  <Text translate={false} style={{fontWeight: '600', color: p.text}}>
                    {events.reduce((best, event) => Math.min(best, event.seconds), Infinity).toFixed(1)} s
                  </Text>
                </View>
              ))}
            </View>
          </RowGroup>
        </View>
      )}
      {data.sustained.length > 0 && (
        <RowGroup>
          <InlineAction
            icon="speedometer-outline"
            title="Sustained speed"
            expanded={details}
            onPress={() => setDetails(!details)}
          />
          {details && (
            <MotionView style={{paddingHorizontal: 16, paddingBottom: 16, gap: 12}}>
              {data.sustained.slice(0, 12).map((v, i) => (
                <Text key={i} translate={false} style={{color: p.text}}>
                  {(v.speedKmh * speedScale).toFixed(1)} {speedUnit} · {Math.round(v.seconds)} s
                </Text>
              ))}
            </MotionView>
          )}
        </RowGroup>
      )}
      {modes.length > 0 && (
        <RowGroup>
          <View style={{padding: 16, gap: 12}}>
            {modes.map(([mode, v]) => (
              <View
                key={mode}
                style={{flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between'}}
              >
                <Text translate={false} style={{color: p.text, fontWeight: '600'}}>
                  {mode}
                </Text>
                <Text translate={false} style={{color: p.muted}}>
                  {summary(v)}
                </Text>
              </View>
            ))}
          </View>
        </RowGroup>
      )}
    </>
  );
}
