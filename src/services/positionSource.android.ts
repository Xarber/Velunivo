// SPDX-License-Identifier: AGPL-3.0-only
import {requireOptionalNativeModule} from 'expo-modules-core';
import * as Location from 'expo-location';
import {androidPositionSource, type SystemReceiver} from '../core/systemLocation';

const receiver = requireOptionalNativeModule<SystemReceiver>('VelunivoSystemLocation');
export const {watchPositionAsync, getCurrentPositionAsync, supportsBackground} =
  androidPositionSource(receiver, Location);
