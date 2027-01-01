import {FormViewport} from './KeyboardPage';
import {t} from '../i18n/core';
import {usePreviewReady} from '../services/introduction';
import Text from './LocalizedText';
import React, {useState} from 'react';
import {useForeground} from '../services/useForeground';
import {Modal, View, KeyboardAvoidingView, Platform, ScrollView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {saveBatteryUsage} from '../services/rideHistory';
import {pendingBatteryRide, validBatteryUsage} from '../core/batteryLearning';
import {RecordedRide} from '../core/recordings';
import {useCompletedRides, useStore} from '../services/store';
import {Button, Field, usePalette} from './ui';
import {distanceLeft} from '../core/rideView';
export default function BatteryUsagePrompt() {
  const {ready, vehicleLocked, navigationOptions: n} = useStore();
  const rides = useCompletedRides();
  const previewReady = usePreviewReady();
  const foreground = useForeground();
  const ride = ready && n.askBatteryUsage ? pendingBatteryRide(rides) : undefined;
  if (!ride) return null;
  return (
    <BatteryEditor
      key={ride.id}
      ride={ride}
      unit={n.unit}
      visible={previewReady && foreground && !vehicleLocked}
    />
  );
}

function BatteryEditor({ride, unit, visible}: {ride: RecordedRide; unit: 'km' | 'mi'; visible: boolean}) {
  const p = usePalette(),
    insets = useSafeAreaInsets();
  const [value, setValue] = useState(''),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false),
    [saved, setSaved] = useState(false);
  const percent = Number(value.trim().replace(',', '.')),
    valid = !!value.trim() && validBatteryUsage(percent);
  async function save(percent: number | null) {
    if (saved || saving) return;
    setSaving(true);
    try {
      await saveBatteryUsage(ride.id, percent);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save battery usage.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']}
      visible={visible && !saved}
      transparent
      animationType="fade"
      onRequestClose={() => void save(null)}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{
          flex: 1,
          justifyContent: 'center',
          backgroundColor: '#00000080',
          padding: 20,
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 20,
        }}
      >
        <FormViewport><ScrollView
          contentContainerStyle={{flexGrow: 1, justifyContent: 'center'}}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={{
              width: '100%',
              maxWidth: 480,
              alignSelf: 'center',
              backgroundColor: p.bg,
              borderRadius: 26,
              padding: 24,
              gap: 16,
            }}
          >
            <Text style={{color: p.text, fontSize: 24, fontWeight: '800'}}>Battery used on this ride</Text>
            <Text style={{color: p.muted}}>
              {ride.vehicle.name} · {distanceLeft(ride.meters, unit)}
            </Text>
            <Text style={{color: p.muted, lineHeight: 21}}>
              How many percentage points did your vehicle use? For example, from 80% to 65% is 15%. Skip if
              you charged during the ride or do not know.
            </Text>
            <Field
              autoFocus
              label={t('Battery used (%)')}
              keyboardType="decimal-pad"
              value={value}
              onChangeText={setValue}
              placeholder={t('15')}
            />
            <Text style={{color: p.muted, fontSize: 12}}>
              Used to learn this vehicle’s range after three qualifying rides. Estimates still depend on
              hills, weather and riding style.
            </Text>
            {!!error && (
              <Text accessibilityRole="alert" style={{color: '#D75451'}}>
                {error}
              </Text>
            )}
            <Button
              title={t(saving ? 'Saving…' : 'Save battery usage')}
              icon="battery-half-outline"
              disabled={!valid || saving}
              onPress={() => void save(percent)}
            />
            <Button
              title={t('Skip')}
              icon="close"
              secondary
              disabled={saving}
              onPress={() => void save(null)}
            />
          </View>
        </ScrollView></FormViewport>
      </KeyboardAvoidingView>
    </Modal>
  );
}
