import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {applyPatch,patchSources} from '../scripts/patch-widgets.mjs';
test('installed widget renders all Velunivo factories directly before touching shared storage',()=>{
 const utils=fs.readFileSync('node_modules/expo-widgets/ios/Widgets/Utils.swift','utf8');
 const body=utils.slice(utils.indexOf('func getLiveActivityNodes('));
 assert.ok(body.indexOf('name == "VelunivoNavigation" || name == "VelunivoNavigationTest" || name == "VelunivoSharedTrip"') < body.indexOf('let layout = WidgetsStorage'));
 assert.match(body,/return \["__velunivo_native": true\]/);
 const views=fs.readFileSync('native/VelunivoActivityViews.swift','utf8');
 assert.match(views,/JSONSerialization.jsonObject/);
 for(const key of ['turn','symbol','distance','arrival','minutes','remaining'])assert.ok(views.includes(`values["${key}"]`));
 const widget=fs.readFileSync('node_modules/expo-widgets/ios/Widgets/WidgetLiveActivity.swift','utf8');
 assert.match(widget,/VelunivoActivitySection\(context: context/);
 assert.equal(widget.split('context.state.name.hasPrefix("Velunivo")').length,3,'both banner and island bypass shared storage directly');
 assert.match(widget,/VelunivoActivityBanner\(context: context\)/);
 assert.match(widget,/else if #available\(iOS 18.0/,'normal Expo rendering remains for other factories');
 assert.match(widget,/banner.widgetURL\(url\)/,'deep links are preserved');
});
test('patch is repeatable and refuses unreviewed upstream versions',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'velunivo-widgets-test-'));
 try {
  fs.mkdirSync(path.join(root,'native'));fs.copyFileSync('native/VelunivoActivityViews.swift',path.join(root,'native/VelunivoActivityViews.swift'));
  fs.copyFileSync('native/VelunivoVehicleHandoff.swift',path.join(root,'native/VelunivoVehicleHandoff.swift'));
  const dir=path.join(root,'node_modules/expo-widgets');fs.mkdirSync(path.join(dir,'ios/Widgets'),{recursive:true});
  fs.writeFileSync(path.join(dir,'ios/WidgetsModule.swift'),'    Name("ExpoWidgets")');
  fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({version:'57.0.23'}));
  for(const name of ['WidgetLiveActivity.swift','Utils.swift'])fs.copyFileSync(`node_modules/expo-widgets/ios/Widgets/${name}`,path.join(dir,'ios/Widgets',name));
  const utilsFile=path.join(dir,'ios/Widgets/Utils.swift');fs.writeFileSync(utilsFile,fs.readFileSync(utilsFile,'utf8').replace(' || name == "VelunivoSharedTrip"',''));
  applyPatch(root);assert.match(fs.readFileSync(utilsFile,'utf8'),/name == "VelunivoSharedTrip"/);const before=fs.readFileSync(path.join(dir,'ios/Widgets/WidgetLiveActivity.swift'),'utf8');applyPatch(root);
  assert.equal(fs.readFileSync(path.join(dir,'ios/WidgetsModule.swift'),'utf8').split('claimVelunivoVehicleAction').length,2);
  assert.match(fs.readFileSync(path.join(dir,'ios/VelunivoVehicleHandoff.swift'),'utf8'),/CheckedContinuation/);
  assert.equal(fs.readFileSync(path.join(dir,'ios/Widgets/WidgetLiveActivity.swift'),'utf8'),before);
  fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({version:'57.0.24'}));assert.throws(()=>applyPatch(root),/Review native activity patch/);
  assert.throws(()=>patchSources('changed','changed',''),/source changed/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('native patch is installed during clean CI install and cannot be replaced with a precompiled module',()=>{
 const p=JSON.parse(fs.readFileSync('package.json','utf8'));
 assert.equal(p.dependencies['expo-widgets'],'57.0.23');
 assert.ok(p.scripts.postinstall.includes('node scripts/patch-widgets.mjs'));
 assert.deepEqual(p.expo.autolinking.ios.buildFromSource,['^expo-widgets$']);
 assert.equal(JSON.parse(fs.readFileSync('app.json','utf8')).expo.ios.infoPlist.VelunivoNativeActivityRenderer,true);
});

test('native battery and viewer badges consume mixed JSON props and support OS-driven stale state',()=>{const views=fs.readFileSync('native/VelunivoActivityViews.swift','utf8');for(const key of ['batteryPercent','batteryUpdatedAt','batteryOld','viewerCount','oldLabel'])assert(views.includes(`values["${key}"]`));assert.match(views,/context.isStale/);assert.match(views,/Text\(date, style: .relative\)/);assert.match(views,/old \? .orange/);assert.match(views,/VelunivoActivityBadges\(data: data, stale: velunivoActivityIsStale\(context\)\)/);});

test('Velunivo activities retain foreground relevance on starts and updates',async()=>{const {patchActivityPriority}=await import('../scripts/patch-widgets.mjs');for(const name of ['LiveActivityFactory.swift','LiveActivity.swift']){const text=fs.readFileSync('node_modules/expo-widgets/ios/'+name,'utf8');assert.match(text,/relevanceScore: name.hasPrefix\("Velunivo"\) \? 100 : 0/);assert.equal(patchActivityPriority(text),text);}});

test('native riding prompt renders explicit actions and keeps developer intents scoped to their source',()=>{const views=fs.readFileSync('native/VelunivoActivityViews.swift','utf8');assert.match(views,/if data.ridingPrompt/);assert.match(views,/VelunivoRidingPromptContent/);assert.match(views,/VelunivoRidePromptIntent\(source: source, target: "ride-prompt:record"\)/);assert.match(views,/VelunivoRidePromptIntent\(source: source, target: "ride-prompt:search"\)/);assert.match(views,/openAppWhenRun: Bool = true/);assert.match(views,/\.disabled\(stale\)/);assert.match(views,/systemImage: "play.fill"/);const prompt=views.slice(views.indexOf("private struct VelunivoRidingPromptContent"));assert(prompt.indexOf('values["promptLockTarget"]')>prompt.indexOf('target: "ride-prompt:search"'));});

test('protected unlock opens the app through a checked intent and disconnect expiry cancels on recovery',()=>{
  const views=fs.readFileSync('native/VelunivoActivityViews.swift','utf8');
  assert.equal(views.split('velunivoLockButton(data, source, target)').length,3);
  assert.match(views,/struct VelunivoOpenUnlockIntent[\s\S]*?openAppWhenRun: Bool = true[\s\S]*?requiresAuthentication[\s\S]*?guard target.hasPrefix\("ride-prompt:unlock:"\)/);
  assert.match(views,/target.hasPrefix\("ride-prompt:unlock:"\), data.values\["unlockOpensApp"\]/);
  const dir='node_modules/expo-widgets/ios/';
  const activity=fs.readFileSync(dir+'LiveActivity.swift','utf8');
  assert.equal(activity.split('VelunivoReconnectDeadline.cancel(id)').length,3);
  assert.equal(activity.split('VelunivoReconnectDeadline.update(').length,2);
  assert.equal(fs.readFileSync(dir+'VelunivoReconnectDeadline.swift','utf8'),fs.readFileSync('native/VelunivoReconnectDeadline.swift','utf8'));
});
