// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const require=createRequire(import.meta.url);
const {setupShareExtensionFiles}=require('../node_modules/expo-sharing/plugin/build/ios/setupShareExtensionFiles.js');
const {prepareShareExtension}=require('../plugins/withMapShare.js');
const plist=require('@expo/plist').default;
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
