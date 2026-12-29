// SPDX-License-Identifier: AGPL-3.0-only
import {Buffer} from 'node:buffer';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {softwareNotices} from '../scripts/software-notices.mjs';

const read = file => readFileSync(file, 'utf8');

test('offline notices match original texts and carry the full icon license',()=>{
  const included = JSON.parse(read('src/core/softwareNotices.json'));
  assert.deepEqual(included,softwareNotices(),'Regenerate with node scripts/software-notices.mjs');
  const icons = included.find(item=>item.name.startsWith('Material Design Icons'));
  assert.match(icons.text,/Pictogrammers Free License/);
  assert.match(icons.text,/END OF TERMS AND CONDITIONS/);
  assert.match(included.find(item=>item.name==='Velunivo').text,/GNU AFFERO GENERAL PUBLIC LICENSE/);
});

test('supplementary ride symbols keep original vehicle, call and forecast designs without the full font',()=>{
  const symbols = JSON.parse(read('src/components/rideSymbolPaths.json'));
  for (const name of ['phone-hangup-outline','pin','scooter-electric','bicycle-electric','weather-lightning-rainy','weather-night-partly-cloudy','thermometer','windsock','weather-cloudy-clock']) {
    assert.ok(symbols[name],name);
  }
  assert.equal(new Set(Object.values(symbols)).size,20);
  for (const value of Object.values(symbols)) assert.match(value,/^M[ .0-9a-zA-Z,-]+$/);
  for(const name of ['WeatherOverview','VehicleSelector','ui']){
    assert.doesNotMatch(read('src/components/'+name+'.tsx'),/@expo\/vector-icons\/MaterialCommunityIcons/);
  }
  assert.ok(Buffer.byteLength(JSON.stringify(symbols)) < 13000);
});
