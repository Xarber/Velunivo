// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createRequire} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

// Render the actual radio elements with RN Web. Checking RN's props alone
// misses a regression where the selected color changes without a DOM state.
const web=createRequire(process.cwd()+'/package.json')('react-native-web');
function renderSpeedPicker(preferredSpeed:'dashboard'|'gps') {
  const sources:Record<string,unknown>={
    react:React,'react-native':web,'@expo/vector-icons':{Ionicons:()=>null},
    '../bluetooth/react':{useBluetoothPreferences:()=>({preferences:{}})},
    '../bluetooth/preferences':{metricVisible:()=>true},
    '../i18n/core':{t:(x:string)=>x},
    '../services/store':{useStore:()=>({ready:true,navigationOptions:{preferredSpeed,showBothSpeeds:false,showOtherSpeed:false}})},
    './LocalizedText':web.Text,'./SettingsAnchor':React.Fragment,
    './ui':{styles:{card:{}},usePalette:()=>({accent:'#123456',text:'#ffffff',bg:'#000000'})},
  };
  function component(name:string) {
    const source=readFileSync('src/components/'+name+'.tsx','utf8');
    const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
    const context={exports:{} as {default:React.ComponentType},require:(key:string)=>sources[key]};
    runInNewContext(js,context);
    return context.exports.default;
  }
  sources['./PressMotion']=component('PressMotion.web');
  return renderToStaticMarkup(React.createElement(component('SpeedDisplaySettings')));
}
test('the browser announces exactly the speed source selected, including after switching',()=>{
  for(const preferred of ['dashboard','gps'] as const){
    const html=renderSpeedPicker(preferred);
    const radios=html.match(/<div [^>]*role="radio"[^>]*>/g)??[];
    assert.equal(radios.length,2);
    assert.match(radios[0],new RegExp('tabindex="'+(preferred==='gps'?'0':'-1')+'"','i'));
    assert.match(radios[1],new RegExp('tabindex="'+(preferred==='dashboard'?'0':'-1')+'"','i'));
    assert.match(html,/Show both speeds side by side/);
    assert.match(radios[0],new RegExp('aria-checked="'+(preferred==='gps')+'"'));
    assert.match(radios[1],new RegExp('aria-checked="'+(preferred==='dashboard')+'"'));
  }
});

test('side-by-side meters keep both source labels and their order when GPS drops',()=>{
  const sources:Record<string,unknown>={
    react:React,'react-native':web,'./LocalizedText':web.Text,'../i18n/core':{t:(value:string)=>value},
    '../core/rideView':{displaySpeed:(value:number)=>value},
    './ui':{usePalette:()=>({dark:true,muted:'#eeeeee',text:'#ffffff',card:'#101010'})},
  };
  const js=ts.transpileModule(readFileSync('src/components/SpeedReadout.tsx','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true},
  }).outputText;
  const context={exports:{} as {default:React.ComponentType<Record<string,unknown>>},require:(key:string)=>sources[key]};
  runInNewContext(js,context);
  const html=renderToStaticMarkup(React.createElement(context.exports.default,{
    speeds:{primarySource:'gps',secondarySource:'dashboard',secondary:{source:'dashboard',kmh:19}},
    unit:'km',limit:25,
  }));
  assert.match(html,/aria-label="GPS No reading".*?aria-label="Dashboard 19 km\/h"/);
  assert.match(html,/>GPS<.*?>—<.*?>Dashboard<.*?>19</);
});
