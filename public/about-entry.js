// SPDX-License-Identifier: AGPL-3.0-only
// The host validates both origin and the exact iframe window before opening the app.
for(const link of document.querySelectorAll('[data-open-app]'))link.addEventListener('click',event=>{
 try{window.localStorage.setItem('velunivo-web-opened-v1','true');}catch{/* The explicit openApp URL also works with storage disabled. */}
 if(window.parent!==window){event.preventDefault();window.parent.postMessage('velunivo:open-web-app',window.location.origin);}
});

const install = document.getElementById('install');
const installTip = document.getElementById('install-tip');
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (ios) installTip.textContent = 'On iPhone or iPad, choose Share, then Add to Home Screen.';
if (window.parent !== window) {
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'velunivo:install-status') return;
    install.hidden = event.data.available !== true || event.data.installed === true;
    installTip.hidden = !install.hidden || event.data.installed === true;
    if (event.data.failed) installTip.textContent = 'Could not open the installation prompt. Try your browser menu instead.';
  });
  install.addEventListener('click', () => window.parent.postMessage('velunivo:install', location.origin));
}

async function nativeDownloads() {
  const status = document.getElementById('download-status');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch('/api/releases/latest', {credentials:'omit',signal:controller.signal});
    if (!response.ok) throw new Error();
    const release = await response.json();
    if (!/^\d+\.\d+\.\d+$/.test(release?.version) || !Array.isArray(release.downloads)) throw new Error();
    const prefix = 'https://github.com/Xarber/Velunivo/releases/download/v' + release.version + '/';
    let count = 0;
    for (const link of document.querySelectorAll('[data-package]')) {
      const file = release.downloads.find(item => item?.platform === link.dataset.package);
      if (!file || typeof file.url !== 'string' || !file.url.startsWith(prefix) ||
          !/^[\w.-]+\.(?:ipa|apk)$/i.test(file.url.slice(prefix.length)) ||
          !Number.isSafeInteger(file.size) || file.size <= 0) continue;
      link.href = file.url;
      const size = (file.size / 1000000).toLocaleString(undefined, {maximumFractionDigits:1});
      link.querySelector('small').textContent = 'v' + release.version + ' · ' + size + ' MB';
      const label = link.dataset.package === 'ios' ? 'iPhone and iPad, unsigned IPA' : 'Android APK';
      link.setAttribute('aria-label', 'Download ' + label + ', version ' + release.version + ', ' + size + ' MB');
      link.hidden = false;
      count++;
    }
    if (!count) throw new Error();
    if (release.stale) {
      status.textContent = 'Showing the last verified downloads. Check GitHub for newer releases.';
      status.hidden = false;
    }
  } catch {
    status.textContent = 'Downloads are temporarily unavailable here. Try Native downloads on GitHub.';
    status.hidden = false;
  } finally { clearTimeout(timeout); }
}
void nativeDownloads();
