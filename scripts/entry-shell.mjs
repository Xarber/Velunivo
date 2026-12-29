// SPDX-License-Identifier: AGPL-3.0-only
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

// The normal Expo export uses a single deferred entry. Keep its exact URLs,
// integrity metadata and order inside the inert template. The same browser
// bootstrap also supports multiple initial Metro chunks.
export async function withEntryShell(html,chunks=[]) {
  const original = html
    .replace(/<!-- velunivo:boot -->[\s\S]*?<!-- velunivo:end -->/g, '')
    .replace(/<template id="velunivo-entry">([\s\S]*?)<\/template>/g, '$1');
  const scripts = /<script\b[^>]*\bsrc="\/_expo\/static\/js\/web\/[^"]+\.js"[^>]*><\/script>/g;
  const entries = original.match(scripts);
  if (!entries?.length) {
    if (original.includes('/_expo/static/js/web/')) throw Error('Unsupported Expo entry in web export');
    return original;
  }
  if (!original.includes('</body>')) throw Error('Missing document body in web export');
  const mapChunk=chunks.find(path=>/^\/_expo\/static\/js\/web\/MapSurface(?:\.web)?-[a-f0-9]+\.js$/.test(path))??'';
  const languages=Object.create(null);
  for(const path of chunks){
    const match=/^\/_expo\/static\/js\/web\/(it|es|de|pt|fr)(?:\.json)?-[a-f0-9]+\.js$/.exec(path);
    if(match)languages[match[1]]=path;
  }
  const bundled = await build({
    entryPoints: [fileURLToPath(new URL('../src/services/webLaunch.ts', import.meta.url))],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    write: false,
    minify: true,
    define: {__DEV__: 'false',__VELUNIVO_MAP_CHUNK__:JSON.stringify(mapChunk),
      __VELUNIVO_LANGUAGE_CHUNKS__:JSON.stringify(languages)},
    legalComments: 'none',
  });
  const source = bundled.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const markup =
    '<template id="velunivo-entry">' +
    entries.join('') +
    '</template>' +
    '<!-- velunivo:boot -->' +
    '<style>#velunivo-landing{position:fixed;inset:0;border:0;width:100%;height:100%;background:#101b21;z-index:10}' +
    '.launch-status{position:fixed;z-index:11;bottom:max(24px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);' +
    'width:max-content;max-width:85vw;padding:12px 18px;font:600 16px/1.35 system-ui;color:#fff;background:#13292e;' +
    'border-radius:18px;box-shadow:0 6px 24px #0003}.launch-status a{display:inline-block;padding:12px;color:#67ddc6}</style>' +
    '<script>' +
    source +
    '</script><!-- velunivo:end -->';
  return original.replace(scripts, '').replace('</body>', () => markup + '</body>');
}
