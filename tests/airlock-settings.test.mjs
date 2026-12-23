// SPDX-License-Identifier: AGPL-3.0-only
// Exercise the real settings, slider callbacks and preference store without
// a Bluetooth peripheral. Native layout and radio timing require a phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {setImmediate as settle} from 'node:timers/promises';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import * as policy from '../src/bluetooth/plugins/proximityPolicy.ts';
import * as sensitivity from '../src/bluetooth/plugins/proximitySensitivity.ts';

const web=createRequire(import.meta.url)('react-native-web');

function settingsFixture(){
  const storage=new Map();
  const sliders=new Map(),buttons=new Map(),switches=new Map();
  const device={OS:'ios',serial:'one',connected:true,rejectSave:false};
  let confirmation;
  function collect(map){
    return props=>{
      if(props.accessibilityLabel)map.set(props.accessibilityLabel,props);
      return props.children??null;
    };
  }
  function load(path,deps){
    const imports={
      react:React,
      'react-native':{
        Platform:device,StyleSheet:web.StyleSheet,View:web.View,Switch:collect(switches),
        Alert:{alert:(_title,_text,actions)=>{confirmation=actions;}},
      },
      '@expo/vector-icons':{Ionicons:()=>null},'../i18n/core':{t:v=>v},
      './ui':{styles:{card:{}},usePalette:()=>({dark:true})},
      './LocalizedText':web.Text,'./MotionView':web.View,'./WebMotion':{motionProps:()=>({})},
      './PressMotion':collect(buttons),...deps,
    };
    const source=readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
    const js=ts.transpileModule(source,{compilerOptions:{
      module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true,target:ts.ScriptTarget.ES2022,
    }}).outputText;
    const context={exports:{},require:name=>{assert.ok(Object.hasOwn(imports,name),name);return imports[name];}};
    runInNewContext(js,context);
    return context.exports;
  }
  const store=load('bluetooth/plugins/proximity.ts',{
    // Use the client snapshot. Server rendering otherwise gets the empty fallback.
    react:{...React,useSyncExternalStore:(_subscribe,read)=>read()},
    '@react-native-async-storage/async-storage':{
      getItem:async key=>storage.get(key)??null,
      setItem:async(key,value)=>{
        if(device.rejectSave)throw Error('Storage unavailable');
        storage.set(key,value);
      },
    },
    './shfwStorage':{shfwKey:async(serial,key)=>serial+':'+key},'./proximityPolicy':policy,
  });
  const slider=load('components/AirlockSensitivitySlider.tsx',{
    '@react-native-community/slider':collect(sliders),'../bluetooth/plugins/proximitySensitivity':sensitivity,
  }).default;
  const panel=load('components/ProximitySettings.tsx',{
    './AirlockSensitivitySlider':slider,'../services/proximitySteps':{allowStepDetection:async()=>false},
    '../bluetooth/plugins/proximity':store,'../bluetooth/plugins/proximityPolicy':policy,
    '../bluetooth/service':{bluetoothBridge:{
      association:()=>({identity:{serial:device.serial}}),
      verifiedM365:()=>device.connected?{setProximityMonitoring:()=>{}}:null,
    }},
    '../services/store':{useStore:()=>({places:[]})},
  }).default;
  async function render(){
    await settle();
    await store.getProximityStore(device.serial).load();
    sliders.clear();buttons.clear();switches.clear();confirmation=undefined;
    return renderToStaticMarkup(React.createElement(panel,{id:'test'}));
  }
  async function enable(action){
    switches.get(action).onValueChange(true);
    assert.ok(confirmation);
    assert.equal(sliders.size,action==='Lock when far away'?0:1);
    confirmation.find(a=>a.text==='Enable').onPress();
    await render();
  }
  return {device,render,store,sliders,switches,buttons,enable};
}

test('Airlock saves on release, scopes levels to a controller, and resets one direction at a time',async()=>{
  const {render,enable,device,store,sliders,buttons}=settingsFixture();
  const lock='Lock sensitivity',unlock='Unlock sensitivity';
  const values=()=>[sliders.get(lock).value,sliders.get(unlock).value];
  assert.match(await render(),/Airlock/);
  assert.equal(sliders.size,0);
  await enable('Lock when far away');
  await enable('Unlock when very close');
  assert.deepEqual(values(),[3,3]);
  for(const slider of sliders.values()){
    assert.deepEqual([slider.minimumValue,slider.maximumValue,slider.step,slider.accessibilityValue.now],[1,5,1,3]);
  }
  sliders.get(lock).onValueChange(4);
  assert.equal((await store.savedProximity('one')).lockSensitivity,undefined);
  sliders.get(lock).onSlidingComplete(4);
  await render();
  assert.deepEqual(values(),[4,3]);
  sliders.get(unlock).onSlidingComplete(5);
  assert.match(await render(),/before you reach it/);
  store.clearProximitySettings();
  device.serial='two';
  await render();
  assert.equal(sliders.size,0);
  device.serial='one';
  await render();
  assert.deepEqual(values(),[4,5]);
  buttons.get('Reset to default, '+unlock).onPress();
  assert.doesNotMatch(await render(),/before you reach it/);
  assert.deepEqual(values(),[4,3]);
});

test('failed save keeps the old level and a disconnected rider can turn Airlock off',async()=>{
  const {render,enable,device,sliders,switches}=settingsFixture();
  device.OS='android';
  const action='Lock when far away';
  await render();
  await enable(action);
  device.rejectSave=true;
  sliders.get('Lock sensitivity').onSlidingComplete(1);
  assert.match(await render(),/Could not save scooter controls/);
  assert.equal(sliders.get('Lock sensitivity').value,3);
  device.rejectSave=false;
  device.connected=false;
  await render();
  assert.equal(switches.get(action).disabled,false);
  switches.get(action).onValueChange(false);
  await render();
  assert.equal(sliders.size,0);
  assert.equal(switches.get(action).disabled,true);
  device.OS='web';
  assert.doesNotMatch(await render(),/Airlock/);
});

test('foreground-only unlock persists per scooter and warns before allowing locked-phone access again',async()=>{
  const {render,switches,device,store,enable}=settingsFixture();
  const key='Require Velunivo open to unlock';
  await render();
  assert.equal(switches.get(key).value,false);
  await enable('Lock when far away');await enable('Unlock when very close');
  assert.match(await render(),/Someone carrying your locked phone/);
  switches.get(key).onValueChange(true);
  assert.doesNotMatch(await render(),/Someone carrying your locked phone/);
  assert.equal((await store.savedProximity('one')).foregroundUnlock,true);
  switches.get(key).onValueChange(false); // No confirmation, so retain protection.
  await render();assert.equal(switches.get(key).value,true);
  device.serial='two';await render();assert.equal(switches.get(key).value,false);
  device.serial='one';store.clearProximitySettings();await render();assert.equal(switches.get(key).value,true);
});
