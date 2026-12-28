import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
function worker(fetchResponse){const events={},stores=new Map(),cache={async put(key,value){stores.set(typeof key==='string'?key:key.url,value);},async match(key){return stores.get(typeof key==='string'?key:key.url);},async addAll(){}};const context={URL,Response,self:{location:{origin:'https://velunivo.test'},clients:{claim:async()=>{}},addEventListener(name,fn){events[name]=fn;},skipWaiting(){}},caches:{open:async()=>cache,keys:async()=>[],delete:async()=>{}},fetch:fetchResponse||async function(){throw new Error('Offline');}};vm.runInNewContext(fs.readFileSync('public/sw.js','utf8'),context);return{events,stores};}
test('PWA cache leaves map tiles, routing responses and non-GET requests untouched',()=>{const {events}=worker();for(const url of ['https://tiles.stadiamaps.com/1.png','https://velunivo.test/geocode?q=private','https://velunivo.test/routes','https://velunivo.test/traffic/1/1/1.png']){let intercepted=false;events.fetch({request:{url,method:'GET',mode:'cors'},respondWith(){intercepted=true;}});assert.equal(intercepted,false,url);}let intercepted=false;events.fetch({request:{url:'https://velunivo.test/assets/upload',method:'POST'},respondWith(){intercepted=true;}});assert.equal(intercepted,false);});
test('offline navigation reopens the cached shell and public assets',async()=>{const {events,stores}=worker();stores.set('/index.html',new Response('shell'));const url='https://velunivo.test/_expo/static/js/web/entry.js';stores.set(url,new Response('bundle'));for(const [request,expected] of [[{url:'https://velunivo.test/offline/routes',method:'GET',mode:'navigate'},'shell'],[{url,method:'GET',mode:'cors'},'bundle']]){let result;events.fetch({request,respondWith(p){result=p;}});assert.equal(await (await result).text(),expected);}});
test('manifest uses real icon sizes and in-scope shortcut destinations',()=>{const m=JSON.parse(fs.readFileSync('public/manifest.webmanifest','utf8'));assert.equal(m.id,'/');assert.equal(m.display,'standalone');assert.ok(m.icons.some(i=>i.purpose==='maskable'));assert.ok(m.icons.some(i=>i.purpose==='monochrome'));for(const i of m.icons){const b=fs.readFileSync(`public${i.src}`);const size=`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;assert.equal(i.sizes,size);}for(const s of m.shortcuts)assert.ok(s.url.startsWith(m.scope));assert.ok(m.screenshots.some(s=>s.form_factor==='wide'));assert.ok(m.screenshots.some(s=>s.form_factor==='narrow'));});

test('landing navigation cannot replace the cached application shell',async()=>{const {events,stores}=worker(async()=>new Response('landing'));stores.set('/index.html',new Response('app'));let result;events.fetch({request:{url:'https://velunivo.test/about.html',method:'GET',mode:'navigate'},respondWith(p){result=p;}});assert.equal(await(await result).text(),'landing');assert.equal(await stores.get('/index.html').text(),'app');assert.equal(await stores.get('/about.html').text(),'landing');});
test('offline landing uses its own cache, and normal navigation keeps the app shell',async()=>{const {events,stores}=worker();stores.set('/index.html',new Response('app'));stores.set('/about.html',new Response('landing'));for(const [path,expected] of [['/about.html','landing'],['/offline','app']]){let result;events.fetch({request:{url:'https://velunivo.test'+path,method:'GET',mode:'navigate'},respondWith(p){result=p;}});assert.equal(await(await result).text(),expected);}});

test('account API navigations bypass the offline app shell',()=>{
 const {events}=worker();
 let intercepted=false;
 events.fetch({
  request:{url:'https://velunivo.test/api/account/callback?code=one-time',method:'GET',mode:'navigate'},
  respondWith(){intercepted=true;},
 });
 assert.equal(intercepted,false);
});

test('an installed older worker cannot shadow the landing script and styles on upgrade',async t=>{
 const {execFileSync}=await import('node:child_process');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const dir=fs.mkdtempSync(join(tmpdir(),'velunivo-landing-'));
 t.after(()=>fs.rmSync(dir,{recursive:true}));
 fs.writeFileSync(join(dir,'index.html'),'<html></html>');
 for(const file of ['about.html','about.css','about-entry.js'])fs.copyFileSync(join('public',file),join(dir,file));
 const build=()=>{
  execFileSync(process.execPath,['scripts/build-pwa.mjs',dir],{env:{...process.env,WEB_PUBLIC_ORIGIN:''}});
  const landing=fs.readFileSync(join(dir,'about.html'),'utf8'),sw=fs.readFileSync(join(dir,'sw.js'),'utf8');
  const revision=sw.match(/velunivo-shell-([a-f0-9]{16})/)?.[1];
  assert.ok(revision);
  for(const name of ['about-entry.js','about.css']){
   const key='/'+name+'?v='+revision;
   assert.ok(landing.includes('"'+key+'"'));
   assert.ok(sw.includes("'"+key+"'"));
  }
  assert.ok(!landing.includes('__BUILD__')&&!sw.includes('__BUILD__'));
  return revision;
 };
 const before=build();
 assert.equal(build(),before);
 fs.appendFileSync(join(dir,'about-entry.js'),'\n// updated click handler');
 const revised=build();
 assert.notEqual(revised,before);

 const folder='assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts';
 fs.mkdirSync(join(dir,folder),{recursive:true});
 for(const name of ['Ionicons.12345678.ttf','MaterialCommunityIcons.abcdef12.ttf','Octicons.12345678.ttf','unknown.ttf']){
  fs.writeFileSync(join(dir,folder,name),'font');
 }
 const fonts=build();
 assert.notEqual(fonts,revised);
 assert.equal(build(),fonts);
 const worker=fs.readFileSync(join(dir,'sw.js'),'utf8');
 for(const name of ['Ionicons.12345678.ttf','MaterialCommunityIcons.abcdef12.ttf']){
  assert.ok(worker.includes('/'+folder+'/'+name));
 }
 assert.doesNotMatch(worker,/Octicons|unknown\.ttf/);
 const scriptDir=join(dir,'_expo/static/js/web');
 fs.mkdirSync(scriptDir,{recursive:true});
 fs.writeFileSync(join(scriptDir,'peer-aaa.js'),'module');
 fs.writeFileSync(join(scriptDir,'no.js.map'),'map');
 assert.notEqual(build(),fonts);
 const lazy=fs.readFileSync(join(dir,'sw.js'),'utf8');
 assert.ok(lazy.includes('/_expo/static/js/web/peer-aaa.js'));
 assert.ok(!lazy.includes('no.js.map'));
 fs.renameSync(join(dir,folder,'Ionicons.12345678.ttf'),join(dir,folder,'Ionicons.87654321.ttf'));
 assert.notEqual(build(),fonts);
});

test('a later visit cannot replace an offline shell with pages pointing to other assets',async()=>{
 const {events,stores}=worker(async()=>new Response('page from another release'));
 stores.set('/index.html',new Response('installed app'));
 let response;
 events.fetch({request:{url:'https://velunivo.test/settings',method:'GET',mode:'navigate'},respondWith(p){response=p;}});
 assert.equal(await (await response).text(),'page from another release');
 assert.equal(await stores.get('/index.html').text(),'installed app');
});

test('public launch preserves Expo script order and signed attributes without repeated wrapping',async()=>{
 const {withEntryShell}=await import('../scripts/entry-shell.mjs');
 const tags=['common-abc123','index-def456'].map(file=>'<script src="/_expo/static/js/web/'+file+'.js" defer crossorigin="anonymous"></script>').join('');
 const original='<html><body><div id="root"></div>'+tags+'</body></html>';
 const html=await withEntryShell(original);
 assert.ok(html.includes('<template id="velunivo-entry">'+tags+'</template>'));
 assert.ok(html.includes('velunivo:entry-ready'));
 assert.equal(await withEntryShell(html),html);
 assert.equal(await withEntryShell('<html></html>'),'<html></html>');
 await assert.rejects(withEntryShell('<script type="module">import "/_expo/static/js/web/index.js"</script>'),/Unsupported Expo/);
});

test('offline installation rejects missing or fallback scripts and a missing map worker',async()=>{
 for(const bad of ['missing','html','missing-worker',null]){
  const {events,stores}=worker(async path=>{
   if(path==='/index.html')return new Response('<script src="/_expo/static/js/web/index-abc.js"></script>');
   if(path==='/maplibre-gl-worker.mjs')return new Response('worker',{status:bad==='missing-worker'?404:200});
   return new Response('script',{status:bad==='missing'?404:200,headers:{'Content-Type':bad==='html'?'text/html':'text/javascript'}});
  });
  let done;
  events.install({waitUntil(p){done=p;}});
  if(bad)await assert.rejects(done,/unavailable/);
  else{
   await done;
   assert.equal(await stores.get('/_expo/static/js/web/index-abc.js').text(),'script');
   assert.equal(await stores.get('/maplibre-gl-worker.mjs').text(),'worker');
  }
 }
});
