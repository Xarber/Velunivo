// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import type {ShfwStorage} from './pro2Controls';

// Keep actuator preferences, calibration and temporary recovery local to one
// physical controller. None of these keys is included in backups or sync.
export async function shfwKey(serial:string, kind:'light'|'preferences'|'calibration'|'proximity'){
  const id = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,'velunivo:shfw:'+serial);
  return 'm365-shfw-v1:'+kind+':'+id;
}
export const shfwJournal: ShfwStorage = {
  async get(serial){return AsyncStorage.getItem(await shfwKey(serial,'light'));},
  async set(serial,value){await AsyncStorage.setItem(await shfwKey(serial,'light'),value);},
  async remove(serial){await AsyncStorage.removeItem(await shfwKey(serial,'light'));},
};
