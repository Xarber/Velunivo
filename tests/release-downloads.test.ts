// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publishedDownloads,latestDownloads} from '../server/releaseDownloads';

const url='https://github.com/Xarber/Velunivo/releases/';
const asset=(name:string)=>({name,size:1234,state:'uploaded',browser_download_url:url+'download/v1.2.3/'+name});
const release={draft:false,prerelease:false,tag_name:'v1.2.3',html_url:url+'tag/v1.2.3',assets:[
  asset('Another-name.ipa'),asset('Universal-v1.2.3.apk'),asset('Simulator.app.zip'),asset('build_info.json'),
]};
test('device links come from a published stable release in this repository',()=>{
 const data=publishedDownloads(release);
 assert.equal(data?.version,'1.2.3');
 assert.deepEqual(data?.downloads.map(d=>d.platform),['ios','android']);
 assert.equal(data?.downloads[0]?.url,release.assets[0]?.browser_download_url);
 for(const edit of [{draft:true},{prerelease:true},{tag_name:'1.0'},{tag_name:'v1.2.3-beta'},{html_url:'https://example.com'},{assets:null}]){
  assert.equal(publishedDownloads({...release,...edit}),undefined);
 }
 for(const edit of [{size:0},{state:'starter'},{browser_download_url:'https://example.com/test.ipa'},asset('../x.ipa'),asset('x.ipa?x')]){
   assert.equal(publishedDownloads({...release,assets:[{...release.assets[0],...edit}]}),undefined);
 }
 assert.equal(publishedDownloads({...release,assets:[...release.assets,asset('second.apk')]}),undefined);
});
test('release cache coalesces, revalidates and expires a stale response', async()=>{
 let time=0,calls=0;
 const get=latestDownloads(async(_url,init)=>{
   calls++;
   assert.equal(new Headers(init?.headers).get('if-none-match'),calls===1?null:'v1');
   if(calls===1)return Response.json(release,{headers:{etag:'v1'}});
   if(calls===2)return new Response(null,{status:304});
   if(calls===3)throw new Error('offline');
   return new Response(null,{status:429});
 },()=>time);
 await Promise.all([get(),get()]);
 assert.equal(calls,1);
 time+=600001;
 assert.equal((await get())?.stale,false);
 time+=600001;
 assert.equal((await get())?.stale,true);
 await get();
 assert.equal(calls,3);
 time+=86400000;
 assert.equal(await get(),undefined);
 assert.equal(calls,4);
});
test('removed releases invalidate earlier links even inside the stale fallback window',async()=>{
 let time=1;
 const get=latestDownloads(async()=>time===1?Response.json(release):new Response(null,{status:404}),()=>time);
 assert.equal((await get())?.downloads.length,2);
 time+=600001;
 assert.equal(await get(),undefined);
});
test('embedded landing opens outbound links separately, preserving in-frame navigation',()=>{
 const html=readFileSync('public/about.html','utf8');
 const links=Array.from(html.matchAll(/<a\b[^>]*>/g),m=>m[0]);
 const external=links.filter(link=>link.includes('href="https://')||link.includes('data-package'));
 assert.equal(external.length,9);
 for(const link of external){
  assert.match(link,/target="_blank"/);
  assert.match(link,/rel="noopener noreferrer"/);
 }
 assert.ok(links.some(link=>link.includes('href="#download"')&&!link.includes('target')));
 assert.ok(links.some(link=>link.includes('data-open-app')&&link.includes('target="_top"')));
 for(const [,path] of html.matchAll(/<img [^>]*src="(\/pwa\/[^"]+)"/g))assert.ok(readFileSync('public'+path).length>0);
});
