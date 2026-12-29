// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync,mkdtempSync,readFileSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import YAML from 'yaml';

test('each platform requires verified release metadata and publication keeps the full matrix',()=>{
 const workflow=YAML.parse(readFileSync('.github/workflows/release.yml','utf8'));
 assert.equal(workflow.on.workflow_dispatch.inputs.artifact_targets.default,'all');
 for(const name of ['ios','ios-simulator','android','web']){
  const job=workflow.jobs[name];
  assert.ok(job.if.includes("), '"+name+"')"));
  const at=job.steps.findIndex(step=>step.id==='download_notes');
  assert.ok(at>=0);
  const verify=job.steps[at+1];
  assert.equal(verify.run,'node scripts/resolve-release-metadata.mjs');
  assert.ok(!verify['continue-on-error']&&!verify.if);
  assert.match(verify.env.EXPECTED_NOTES_DIGEST,/prepare.outputs.metadata_digest/);
  assert.ok(workflow.jobs.publish.if.includes("needs."+name+".result == 'success'"));
 }
});

test('missing notes rebuild identically from Git and mismatched or untrusted metadata blocks packaging',t=>{
 const base=mkdtempSync(join(tmpdir(),'velunivo-release-meta-'));
 t.after(()=>rmSync(base,{recursive:true,force:true}));
 const root=join(base,'source');
 mkdirSync(join(root,'scripts'),{recursive:true});
 mkdirSync(join(root,'src/core'),{recursive:true});
 for(const name of ['generate-developer-changelog','resolve-release-metadata','release-anchors']){
  const file='scripts/'+name+'.mjs';copyFileSync(file,join(root,file));
 }
 const env={...process.env,APP_VERSION:'2.9.1',GIT_AUTHOR_NAME:'Test',GIT_AUTHOR_EMAIL:'release@example.invalid',GIT_COMMITTER_NAME:'Test',GIT_COMMITTER_EMAIL:'release@example.invalid'};
 for(const k of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE'])delete env[k];
 const run=(cwd,command,...args)=>execFileSync(command,args,{cwd,env,encoding:'utf8',stdio:'pipe'}).trim();
 const git=(...args)=>run(root,'git',...args);
 git('init','-q');
 git('add','.');
 git('commit','--no-gpg-sign','-qm','chore: test baseline');
 git('tag','v2.9.0');
 git('commit','--no-gpg-sign','--allow-empty','-qm','fix: test artifact');
 env.GITHUB_SHA=git('rev-parse','HEAD');
 run(root,process.execPath,'scripts/generate-developer-changelog.mjs');
 const resolve=(cwd,...args)=>run(cwd,process.execPath,'scripts/resolve-release-metadata.mjs',...args);
 const prepare=YAML.parse(readFileSync('.github/workflows/release.yml','utf8')).jobs.prepare;
 const output=prepare.steps.find(step=>step.id==='metadata');
 assert.equal(prepare.outputs.metadata_digest,'${{ steps.metadata.outputs.digest }}');
 env.GITHUB_OUTPUT=join(base,'output');
 run(root,'bash','-euc',output.run);
 const pair=readFileSync(env.GITHUB_OUTPUT,'utf8').trim().match(/^digest=([a-f0-9]{64})$/);
 assert.ok(pair,'the workflow must send the digest to downstream jobs');
 env.EXPECTED_NOTES_DIGEST=pair[1];
 assert.match(env.EXPECTED_NOTES_DIGEST,/^[a-f0-9]{64}$/);
 const clone=join(base,'shallow');
 git('clone','-q','--depth=1','file://'+root,clone);
 mkdirSync(join(clone,'src/core'),{recursive:true});
 env.DOWNLOAD_OUTCOME='failure';
 assert.match(resolve(clone),/Verified platform release notes/);
 const notes='.release-metadata/src/core/';
 mkdirSync(join(clone,notes),{recursive:true});
 for(const file of ['buildIdentity.generated.json','developerReleaseNotes.json'])
  copyFileSync(join(root,'src/core',file),join(clone,notes,file));
 env.DOWNLOAD_OUTCOME='success';
 assert.match(resolve(clone),/Verified platform release notes/);
 writeFileSync(join(clone,notes,'developerReleaseNotes.json'),'{"2.9.1":[]}');
 assert.throws(()=>resolve(clone),/differ from prepare/);
 env.APP_VERSION='2.9.2';
 assert.throws(()=>resolve(clone),/Invalid release notes or identity/);
 env.GITHUB_SHA='0'.repeat(40);
 assert.throws(()=>resolve(clone),/checkout mismatch/);
});

test('only nonpublishing builds can opt into another Apple runner and only the device IPA disables signing',()=>{
 const workflow=YAML.parse(readFileSync('.github/workflows/release.yml','utf8'));
 const choice=workflow.on.workflow_dispatch.inputs.apple_runner;
 assert.equal(choice.default,'xcode-27');
 assert.deepEqual(choice.options,['xcode-27','macos-26','macos-26-intel']);
 for(const job of [workflow.jobs.ios,workflow.jobs['ios-simulator']]){
  assert.equal(job['runs-on'],"${{ inputs.release_channel == 'artifacts' && (inputs.apple_runner == 'macos-26-intel' && 'macos-26-intel' || inputs.apple_runner == 'macos-26' && 'macos-26') || 'xcode-27' }}");
  assert.ok(job.steps.some(step=>step.run?.includes('select-xcode.py --allow-stable')));
 }
 const build=(name)=>workflow.jobs[name].steps.map(step=>step.run).join('\n').split('\n').find(line=>line.includes('xcodebuild ')&&line.includes('Velunivo.xcworkspace'));
 assert.match(build('ios'),/CODE_SIGNING_ALLOWED=NO/);
 assert.match(build('ios-simulator'),/-sdk iphonesimulator/);
 assert.doesNotMatch(build('ios-simulator'),/CODE_SIGN|PROVISIONING/);
 assert.match(build('ios-simulator'),/ARCHS=arm64 ONLY_ACTIVE_ARCH=NO/);
 for (const [id,platform,pack] of [['ios','iphoneos','zip -qry'],['ios-simulator','iphonesimulator','ditto -c']]){
  const steps=workflow.jobs[id].steps.map(step=>step.run).join('\n');
  const validate=steps.indexOf('python3 scripts/check-apple-product.py '+platform+' ');
  assert.ok(validate>steps.indexOf('xcodebuild -')&&validate<steps.indexOf(pack));
 }
});

test('both Apple runners check the compiled sidebar API before resolving native packages',()=>{
 const workflow=YAML.parse(readFileSync('.github/workflows/release.yml','utf8'));
 const swift=readFileSync('modules/velunivo-appearance/ios/MapSidebar.swift','utf8');
 assert.match(swift,/#if compiler\(>=6\.4\)\s+if #available\(iOS 27\.0, \*\) \{ return tabs\.sidebar\.isAvailable \}\s+#endif\s+return tabs\.mode == \.tabSidebar/);
 assert.equal(swift.match(/sidebar\.isAvailable/g)?.length,1);
 const module=readFileSync('modules/velunivo-appearance/ios/VelunivoAppearanceModule.swift','utf8');
 assert.match(module,/mapSidebarAvailable\(tabs\) && !tabs\.sidebar\.isHidden/);
 assert.doesNotMatch(module,/sidebar\.isAvailable/);
 for(const id of ['ios','ios-simulator']){
  const steps=workflow.jobs[id].steps;
  const check=steps.findIndex(s=>s.run?.includes('MapSidebar.swift'));
  assert.ok(check>steps.findIndex(s=>s.run?.includes('select-xcode.py'))&&check<steps.findIndex(s=>s.run==='npm ci'));
  assert.match(steps[check].run,/swiftc -typecheck/);
  assert.ok(!steps[check]['continue-on-error']);
 }
});

test('Android prepares the pinned NDK once, retries damaged downloads, and stops on persistent failure',t=>{
 const workflow=YAML.parse(readFileSync('.github/workflows/release.yml','utf8'));
 const steps=workflow.jobs.android.steps;
 const i=steps.findIndex(s=>s.run?.includes('ndkVersion'));
 assert.ok(i>steps.findIndex(s=>s.run==='npm ci') && i<steps.findIndex(s=>s.name==='Build APK'));
 const version=readFileSync('node_modules/react-native/gradle/libs.versions.toml','utf8').match(/^ndkVersion\s*=\s*"([\d.]+)"/m)[1];
 const dir=mkdtempSync(join(tmpdir(),'ndk-retry-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const trial=limit=>{
  const code=`attempts=0
   function sleep(){ :; }
   function sdkmanager(){
     [[ "$1" == 'ndk;${version}' ]] || exit 4
     attempts=$((attempts+1))
     echo "request $attempts"
     if (( attempts <= ${limit} )); then return 1; fi
     mkdir -p "$ANDROID_HOME/ndk/${version}"
     echo sdk > "$ANDROID_HOME/ndk/${version}/source.properties"
   }
   ${steps[i].run}`;
  return execFileSync('bash',['-eu','-c',code],{env:{...process.env,ANDROID_HOME:dir},encoding:'utf8'});
 };
 assert.equal(trial(0).match(/request/g).length,1);
 assert.equal(trial(1).match(/request/g).length,2);
 assert.throws(()=>trial(4),/after three attempts/);
});

test('optional native cache setup cannot consume the Intel recovery jobs',t=>{
 const flow=YAML.parse(readFileSync('.github/workflows/release.yml','utf8'));
 const base=mkdtempSync(join(tmpdir(),'velunivo-ccache-'));
 t.after(()=>rmSync(base,{recursive:true,force:true}));
 const file=join(base,'env');
 for(const id of ['ios','ios-simulator']){
   const steps=flow.jobs[id].steps;
   const install=steps.filter(step=>step.run?.includes('brew install ccache'));
   assert.equal(install.length,1);
   assert.equal(install[0].if,"runner.arch == 'ARM64'");
   assert.equal(install[0]['continue-on-error'],true);
   assert.equal(install[0]['timeout-minutes'],2);
   const probe=steps[steps.indexOf(install[0])+1];
   assert.ok(!probe.if&&!probe['continue-on-error']);
   for(const installed of [false,true]){
     writeFileSync(file,'');
     const code=(installed?'function ccache(){ return 0; }\n':'')+'PATH=/nonexistent\n'+probe.run;
     execFileSync('bash',['-eu','-c',code],{env:{...process.env,GITHUB_ENV:file}});
     assert.equal(readFileSync(file,'utf8').trim(),installed?'VELUNIVO_CCACHE=1':'');
   }
 }
});

test('failed uploads retry the same verified files once, with a mandatory last attempt',()=>{
 const workflow=YAML.parse(readFileSync('.github/workflows/release.yml','utf8'));
 const action='./.github/actions/persist-artifact';
 const [first,delay,retry]=YAML.parse(readFileSync(action+'/action.yml','utf8')).runs.steps;
 assert.equal(first['continue-on-error'],true);
 assert.equal(first.id,'upload');
 assert.equal(first.with['if-no-files-found'],'error');
 assert.equal(delay.run,'sleep 30');
 assert.equal(retry.if,delay.if);
 assert.equal(retry.if,"${{ !cancelled() && steps.upload.outcome == 'failure' }}");
 assert.equal(first.uses,retry.uses);
 assert.deepEqual(retry.with,{...first.with,overwrite:true});
 assert.equal(retry['continue-on-error'],undefined);
 for(const platform of ['web','android','ios','ios-simulator']){
   const step=workflow.jobs[platform].steps.find(s=>s.with?.name===platform && s.uses===action);
   assert.ok(step?.with?.path,platform);
   assert.equal(step['continue-on-error'],undefined);
 }
});
