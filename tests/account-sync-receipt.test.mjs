// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as receipts from '../src/core/syncReceipt.ts';
import * as status from '../src/core/accountSyncStatus.ts';

function runner(saved,options){
  let summaries=0;
  const deps={
    '@react-native-async-storage/async-storage':{__esModule:true,default:{
      async getItem(key){return saved.get(key)??null;},
      async setItem(key,value){saved.set(key,value);},
    }},
    'react-native':{AppState:{currentState:'active'},Platform:{OS:'ios'}},
    './accountSync':{
      request:async()=>({json:async()=>({account:'test',binding:'test-binding',signedIn:true,canSync:true})}),
      syncSummaries:async()=>{summaries++;return 1;},
    },
    './accountArchive':{
      requireAccount:async()=>{if(options.expired)throw Error('401');},
      syncAccountArchive:async(_,progress,failed,stage,skipped)=>{
        stage({category:'recorded-rides'});progress(.66);
        if(options.count)skipped(options.count);
        if(options.failed)failed('settings',Error('503'));
        return options.empty?new Map():new Map([['recorded-rides',2]]);
      },
    },
    './trackedPreferences':{activateTracking:async()=>{}},'../bluetooth/accountKeyCache':{clearPendingKeys(){}},
    './accountPairings':{},'./rideLock':{isRideLocked:()=>false},'../core/diagnosticEvents':{diagnostic(){}},
    '../core/syncReceipt':receipts,'../core/accountSyncStatus':status,
  };
  const exports={};
  const source=ts.transpileModule(fs.readFileSync('src/services/accountSyncRun.ts','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText;
  vm.runInNewContext(source,{require:name=>{assert.ok(name in deps,name);return deps[name];},exports,Error});
  return {api:exports,summaries:()=>summaries};
}
test('real account worker records a completed partial pass, skips summaries, and clears the notice after a full pass',async()=>{
  const saved=new Map(),partial=runner(saved,{count:3});
  await partial.api.runAccountSync('test');
  const actual=partial.api.accountSyncState();
  assert.equal(actual.running,false);assert.equal(actual.skipped,3);
  assert.ok(actual.last>0);assert.equal(actual.error,undefined);
  assert.equal(partial.summaries(),0);
  const reopened=runner(saved,{});
  assert.deepEqual(await reopened.api.lastSyncReceipt('test'),{last:actual.last,skipped:3});
  assert.equal(await reopened.api.lastSyncReceipt('different'),undefined);
  await reopened.api.runAccountSync('test');
  assert.equal(reopened.summaries(),1);assert.equal(reopened.api.accountSyncState().skipped,0);
  assert.equal((await runner(saved,{}).api.lastSyncReceipt('test')).skipped,0);
});
test('failed categories, wrong bindings and all-skipped transfers never advance the receipt',async()=>{
  for(const [options,error] of [[{failed:true},'503'],[{expired:true},'401'],[{empty:true},'no-complete-rides']]){
    const saved=new Map([['account-sync-success-v1:test','123']]);
    const {api}=runner(saved,{count:2,...options});
    await api.runAccountSync('test');
    assert.equal(api.accountSyncState().error,error);
    assert.equal(await api.lastAccountSync('test'),123);
  }
});
