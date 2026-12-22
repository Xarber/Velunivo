import fs from 'node:fs/promises';import crypto from 'node:crypto';
const dir=process.argv[2] || 'dist',html=await fs.readFile(`${dir}/index.html`,'utf8');
// Older workers serve the cache first for the original asset names. Make the
// requested URLs change together even while a previous tab is still open.
const landingPath=`${dir}/about.html`;
const landing=(await fs.readFile(landingPath,'utf8')).replace(
  /(\/(?:about-entry\.js|about\.css)\?v=)[a-f0-9]{16}(?=")/g,'$1__BUILD__',
);
const worker=await fs.readFile('public/sw.js','utf8');
const digest=crypto.createHash('sha256').update(html).update(landing).update(worker);
// Marketing documents must invalidate their own cached content without replacing the app shell.
for(const name of ['about.css','about-entry.js','pwa/logo-apple.svg','pwa/logo-android.svg','pwa/logo-github.svg','pwa/alt-source.png','pwa/obtainium.png']){try{digest.update(await fs.readFile(`${dir}/${name}`));}catch(error){if(error.code!=='ENOENT')throw error;}}
const version=digest.digest('hex').slice(0,16);
await fs.writeFile(landingPath,landing.replaceAll('__BUILD__',version));
await fs.writeFile(`${dir}/sw.js`,worker.replaceAll('__BUILD__',version));
console.log(`PWA shell cache: ${version}`);

// Absolute sharing metadata is filled only when the deployment origin is known.
const origin=process.env.WEB_PUBLIC_ORIGIN;
if(origin){const url=new URL(origin);if(url.protocol!=='https:' || url.pathname!=='/' || url.search || url.hash || url.username || url.password)throw new Error('WEB_PUBLIC_ORIGIN must be an HTTPS origin');const escaped=url.origin.replaceAll('&','&amp;').replaceAll('"','&quot;');const page=html.replaceAll('content="/pwa/social-preview.png"',`content="${escaped}/pwa/social-preview.png"`).replace('</head>',`<link rel="canonical" href="${escaped}/" /><meta property="og:url" content="${escaped}/" /></head>`);await fs.writeFile(`${dir}/index.html`,page);}
