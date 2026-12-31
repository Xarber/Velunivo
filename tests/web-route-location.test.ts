// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {getCurrentPositionAsync,supportsBackground} from '../src/services/positionSource.web';

test('the browser route origin cannot silently use a stale cached position',async t=>{
  const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  t.after(()=>{
    if(nav)Object.defineProperty(globalThis,'navigator',nav);
    else Reflect.deleteProperty(globalThis,'navigator');
  });
  let timestamp=Date.now()-40000,code=0,accuracy=4;
  const geo={
    getCurrentPosition(success:PositionCallback,fail:PositionErrorCallback,options:PositionOptions){
      assert.deepEqual(options,{enableHighAccuracy:true,maximumAge:0,timeout:6000});
      if(code){fail({code} as GeolocationPositionError);return;}
      success({timestamp,coords:{latitude:45,longitude:9,accuracy,heading:null,speed:null,
        altitude:null,altitudeAccuracy:null}} as GeolocationPosition);
    },
  };
  const browser={geolocation:geo as typeof geo|undefined};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:browser});
  const fresh=()=>getCurrentPositionAsync({},6000);
  await assert.rejects(fresh(),/GPS took too long/);
  const when=Date.now()-650;
  timestamp=when-978307200000;
  const pos=await fresh();
  assert.equal(pos.timestamp,when);
  assert.equal(pos.coords.latitude,45);
  timestamp=when;
  accuracy=NaN;
  await assert.rejects(fresh(),/GPS took too long/);
  code=1;
  await assert.rejects(fresh(),/Allow precise location/);
  code=2;
  await assert.rejects(fresh(),/GPS took too long/);
  browser.geolocation=undefined;
  await assert.rejects(fresh(),/GPS took too long/);
  assert.equal(await supportsBackground(),false);
});
