// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const require=createRequire(import.meta.url);
const {setupShareExtensionFiles}=require('../node_modules/expo-sharing/plugin/build/ios/setupShareExtensionFiles.js');
const withMapShare=require('../plugins/withMapShare.js');
const {prepareShareExtension}=withMapShare;
const plist=require('@expo/plist').default;
test('the widget and Maps extension own separate group-relative Info.plist references',async()=>{
  const plugins=require('../app.json').expo.plugins.map(p=>Array.isArray(p)?p[0]:p);
  const position=plugins.indexOf('./plugins/withMapShare');
  assert.ok(position>=0 && ['expo-sharing','expo-widgets'].every(p=>plugins.indexOf(p)>position));

  // Generate the same duplicate as Expo SDK 57, including node-xcode's
  // quoted group-relative paths. Newer generators may already separate them.
  const project=require('xcode').project('test.pbxproj');
  const objects={PBXGroup:{},PBXFileReference:{},PBXBuildFile:{},PBXNativeTarget:{},XCBuildConfiguration:{},XCConfigurationList:{}};
  project.hash={project:{objects}};
  const mods=withMapShare({name:'Velunivo',slug:'velunivo'}).mods.ios;
  const platformProjectRoot=resolve('ios');
  const apply=()=>mods.xcodeproj({modRequest:{platformProjectRoot},modResults:project});
  await assert.rejects(apply(),/Check the Expo extension plugin order/);
  const add=(name,files)=>project.addPbxGroup(files,name,name).pbxGroup.children;
  const [main]=add('Velunivo',['Velunivo/Info.plist']);
  const [widget]=add('ExpoWidgetsTarget',['Info.plist']);
  const [share,swift]=add('expo-sharing-extension',['Info.plist','ShareIntoViewController.swift']);
  const {addXCConfigurationList}=require('../node_modules/expo-sharing/plugin/build/ios/xcode/addXCConfigurationList.js');
  const {addToPbxNativeTargetSection}=require('../node_modules/expo-sharing/plugin/build/ios/xcode/addToPbxNativeTargetSection.js');
  function addTarget(name) {
    const list=addXCConfigurationList(project,name,'app.velunivo.mobile.'+name,'16.4','1','2.11.0');
    addToPbxNativeTargetSection(project,name,project.generateUuid(),{fileRef:project.generateUuid()},list);
    return list.xcConfigurationList.buildConfigurations.map(({value})=>objects.XCBuildConfiguration[value].buildSettings);
  }
  const shareConfigs=addTarget('expo-sharing-extension');
  const otherConfigs=[...addTarget('Velunivo'),...addTarget('ExpoWidgetsTarget')];
  const originalWidget=widget.value, originalMain=main.value, originalSwift=swift.value;
  // Always exercise the collision even if a future node-xcode fixes it.
  share.value=widget.value;
  await apply();
  // Only the standalone extension lacks a CocoaPods base configuration.
  // Both its linker and compiler must resolve in Debug and Release.
  assert.equal(shareConfigs.length,2);
  for(const settings of shareConfigs) {
    assert.match(settings.REACT_NATIVE_PATH,/^"\$\(SRCROOT\)\//);
    const root=JSON.parse(settings.REACT_NATIVE_PATH).replace('$(SRCROOT)',platformProjectRoot);
    for(const wrapper of ['ccache-clang.sh','ccache-clang++.sh']) {
      assert.equal(resolve(root,'scripts/xcode',wrapper),resolve('node_modules/react-native/scripts/xcode',wrapper));
    }
  }
  assert.ok(otherConfigs.every(settings=>settings.REACT_NATIVE_PATH===undefined));
  assert.equal(new Set([main.value,widget.value,share.value]).size,3);
  assert.equal(main.value,originalMain);
  assert.equal(widget.value,originalWidget);
  assert.equal(swift.value,originalSwift);
  const refs=objects.PBXFileReference;
  assert.deepEqual(refs[share.value],refs[widget.value]);
  assert.notEqual(refs[share.value],refs[widget.value]);
  assert.equal(refs[share.value+'_comment'],'Info.plist');
  const result=JSON.stringify(objects);
  await apply();
  assert.equal(JSON.stringify(objects),result);
});

test('installed Expo generates a named, one-shot map target without a text composer or widget changes',()=>{
  const config=require('../app.json').expo;
  const props=config.plugins.find(item=>item[0]==='expo-sharing')[1];
  assert.deepEqual(props.android.singleShareMimeTypes,['text/plain']);
  assert.ok(props.ios.enabled&&props.android.enabled);
  const target='expo-sharing-extension',root=mkdtempSync(join(tmpdir(),'velunivo-share-'));
  const directory=join(root,target);
  try{
    setupShareExtensionFiles(directory,target,props.ios.appGroupId,config.scheme,props.ios.activationRule);
    for(const github of [true,false]){
      prepareShareExtension(root,github);
      const info=plist.parse(readFileSync(join(directory,'Info.plist'),'utf8'));
      assert.equal(info.CFBundleDisplayName,'Velunivo');
      assert.equal(info.NSExtension.NSExtensionPointIdentifier,'com.apple.share-services');
      assert.match(info.NSExtension.NSExtensionAttributes.NSExtensionActivationRule,/public.url/);
      const source=readFileSync(join(directory,'ShareIntoViewController.swift'),'utf8');
      assert.doesNotMatch(source,/SLComposeService|EXPO_SHARE_/);
      assert.match(source,/context.open\(url\)/);
      assert.match(source,/velunivo:\/\/share\/maps/);
      assert.match(source,/\.completeFileProtection/);
      assert.equal(source.includes('application.open('),github);
    }
  }finally{rmSync(root,{recursive:true,force:true});}
});

test('native Apple share candidates keep a full route over pins and preserve a MapKit current origin', {
  skip: process.platform !== 'darwin' && 'The Swift handoff requires an Apple toolchain'
},()=>{
  const source=readFileSync(new URL('../native/MapShareViewController.swift',import.meta.url),'utf8');
  const implementation=source.slice(source.indexOf('struct MapShareCandidates'),source.indexOf('/// A one-shot'));
  const check=spawnSync('swift',['-'],{encoding:'utf8',timeout:45000,input:`import Foundation
${implementation}
let full = URL(string: "https://maps.apple.com/directions?destination=3,4&waypoint=1,2&mode=cycling")!
let plain = URL(string: "https://maps.apple.com/directions?source=5,6&destination=3,4")!
var links = MapShareCandidates()
links.add(plain)
links.add(full)
links.add(URL(string:"https://maps.apple.com/place?coordinate=1,2")!)
links.add(URL(string:"https://example.test/directions?destination=3,4&waypoint=1,2&waypoint=3,4")!)
links.addMapItems([("1,2","Preview")])
precondition(links.preferred == full)
var items = MapShareCandidates()
items.addMapItems([(nil,"My location"),("1,2","First"),("2,3","Second"),("3,4","End")])
let points = URLComponents(url:items.preferred!,resolvingAgainstBaseURL:false)!.queryItems!
precondition(!points.contains { $0.name == "source" })
precondition(points.filter { $0.name == "waypoint" }.compactMap { $0.value } == ["1,2","2,3"])
precondition(points.first { $0.name == "destination" }?.value == "3,4")
var direct = MapShareCandidates()
direct.addMapItems([("1,2","A"),("3,4","B")])
precondition(direct.preferred!.absoluteString.contains("source=1,2"))
`});
  assert.equal(check.status,0,check.error?.message??check.stderr);
});
