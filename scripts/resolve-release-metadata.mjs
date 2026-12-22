// SPDX-License-Identifier: AGPL-3.0-only
// Prepare binds the notes and build identity to the checked-out source.
// A platform runner may rebuild the pair if artifact delivery fails. A
// different version, revision or digest is always fatal.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const version=process.env.APP_VERSION;
const sha=process.env.GITHUB_SHA;
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
if(!version||!sha||git('rev-parse','HEAD')!==sha)throw Error('Release checkout mismatch');
const paths=['src/core/buildIdentity.generated.json','src/core/developerReleaseNotes.json'];

function readPair(root) {
  const files=paths.map(path=>readFileSync(join(root,path)));
  const identity=JSON.parse(files[0]);
  const entries=JSON.parse(files[1])[version];
  if(identity.version!==version||identity.commit!==sha||!Array.isArray(entries)||
      entries.some(entry=>entry.releaseCommit!==sha))throw Error('Invalid release notes or identity');
  const hash=createHash('sha256');
  for(const file of files)hash.update(String(file.length)+':').update(file);
  return {files,digest:hash.digest('hex')};
}

if(process.argv[2]==='--digest'){
  console.log('digest='+readPair('.').digest);
}else{
  const expected=process.env.EXPECTED_NOTES_DIGEST;
  if(!/^[a-f0-9]{64}$/.test(expected||''))throw Error('Missing prepare digest');
  const rebuild=process.env.DOWNLOAD_OUTCOME==='failure';
  if(rebuild){
    console.log('::warning::Release notes download unavailable. Recreating from verified revision.');
    if(git('rev-parse','--is-shallow-repository')==='true'){
      git('fetch','--no-recurse-submodules','--unshallow','--tags','origin');
    }
    execFileSync(process.execPath,['scripts/generate-developer-changelog.mjs'],{stdio:'inherit'});
  }
  const {files,digest}=readPair(rebuild?'.':'.release-metadata');
  if(digest!==expected)throw Error('Platform release notes differ from prepare');
  if(!rebuild)paths.forEach((path,index)=>writeFileSync(path,files[index]));
  console.log('Verified platform release notes for',version,sha);
}
