import {FormViewport} from './KeyboardPage';
import React, {useEffect, useState} from 'react';
import {View, ScrollView, Switch} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useBluetoothVehicle} from '../bluetooth/react';
import {bluetoothBridge} from '../bluetooth/service';
import {defaultM365RideControls} from '../bluetooth/plugins/m365ControlPolicy';
import {loadM365RideControls, saveM365RideControls} from '../bluetooth/plugins/m365RideControls';
import Text from './LocalizedText';
import BatteryInspection from './BatteryInspection';
import ProximitySettings from './ProximitySettings';
import ShfwSettings from './ShfwSettings';
import {usePalette, IconButton, styles} from './ui';
import {goBack} from '../services/navigation';
import {t} from '../i18n/core';
export default function M365ControlsSettings({id}: {id: string}) {
  const p = usePalette(),
    s = useBluetoothVehicle(id),
    [value, setValue] = useState(defaultM365RideControls),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    void loadM365RideControls(id)
      .then((v) => {
        if (!cancelled) {
          setValue(v);
          setLoaded(true);
        }
      })
      .catch(() => setError('Could not read scooter controls.'));
    return () => {
      cancelled = true;
    };
  }, [id]);
  const supported =
    (s.vehicleId === id ? s.pluginId : bluetoothBridge.association(id)?.pluginId) === 'xiaomi-m365-v1';
  const update = (key: 'unlockOnStart' | 'lockOnFinish', enabled: boolean) => {
    const next = {...value, [key]: enabled};
    setValue(next);
    void saveM365RideControls(id, next).catch(() => setError('Could not save scooter controls.'));
  };
  return (
    <SafeAreaView style={{flex: 1, backgroundColor: p.bg}}>
      <FormViewport><ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 20,
          paddingBottom: 110,
          gap: 18,
          maxWidth: 700,
          width: '100%',
          alignSelf: 'center',
        }}
      >
        <View style={{flexDirection: 'row', gap: 12, alignItems: 'center'}}>
          <IconButton
            icon="chevron-back"
            label={t('Back to vehicle')}
            onPress={() => goBack(`/scooter/${id}`)}
          />
          <Text style={[styles.title, {color: p.text, flex: 1}]}>Scooter controls</Text>
        </View>
        {supported ? (
          <View style={[styles.card, {backgroundColor: p.card, gap: 16}]}>
            {(
              [
                ['unlockOnStart', 'Unlock when starting a ride'],
                ['lockOnFinish', 'Lock when ending a ride'],
              ] as const
            ).map(([key, label]) => (
              <View key={key} style={{flexDirection: 'row', alignItems: 'center', gap: 12}}>
                <Text style={{flex: 1, color: p.text}}>{label}</Text>
                <Switch
                  accessibilityLabel={t(label)}
                  disabled={!loaded}
                  value={value[key]}
                  onValueChange={(enabled) => update(key, enabled)}
                  trackColor={{true: p.accent}}
                />
              </View>
            ))}
            <Text style={{color: p.muted, fontSize: 12}}>
              Requires a connected scooter. Skipped actions are never queued for later.
            </Text>
          </View>
        ) : (
          <Text style={{color: p.muted}}>Scooter controls are unavailable for this vehicle.</Text>
        )}
        {supported && (
          <>
            <BatteryInspection key={bluetoothBridge.association(id)?.device.id ?? id} id={id} />
            <ProximitySettings key={'proximity-' + id} id={id} />
            <ShfwSettings key={id} id={id} />
          </>
        )}
        {!!error && <Text style={{color: p.muted}}>{error}</Text>}
      </ScrollView></FormViewport>
    </SafeAreaView>
  );
}
