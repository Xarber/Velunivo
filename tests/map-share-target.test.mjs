// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {createRequire} from 'node:module';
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
