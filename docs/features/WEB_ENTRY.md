# Web home and app entry — 2.8.5

The public web home is `/`. An ordinary first visit shows the product introduction there, with the browser URL unchanged. Choosing Open web app remembers `velunivo-web-opened-v1=true` in browser-local storage and displays the application. Later ordinary visits go straight to the app. This preference is not a synced setting or backup record. If browser storage is blocked, entering still works for the current session; persistence across restarts cannot be guaranteed.

The web Velunivo logo is an accessible About Velunivo button. It reopens the introduction over the existing app, which remains mounted and inert behind it; returning does not discard application state or unmount ongoing services. It does not introduce a new router-history entry. Native `WebEntryGate.tsx` passes children straight through and native `Brand` keeps its original non-interactive View: iOS/Android never show this page or subscribe to its DOM events.

## Modules and boundaries

- `core/webEntry.ts`: ordinary-root/deep-link policy and strict message-origin/source validation.
- `components/WebEntryGate.web.tsx`: browser-only entry state, persistent choice and same-origin landing frame. Children are not mounted on the initial landing screen, so app providers and automatic location/Bluetooth work do not start merely to display the introduction. Once opened, app services stay mounted when the introduction is revisited.
- `public/about.html`, `about.css`, `about-entry.js`: reusable standalone introduction and small open-app bridge. `/about.html` remains a compatibility URL, not the primary homepage. Canonical URL is `/`. An embedded open request is accepted only from that exact iframe window and the current origin; no user records or credentials pass through messages. Direct-link fallback uses `/?openApp=1` and the host removes that reserved parameter after entry.
- `/share/*`, `/offline`, `/settings` and root navigation/screenshot parameters bypass the introduction. Ordinary source/UTM marketing parameters do not. `/?landing=1` explicitly requests it even after prior entry.
- Existing app/deep-link URLs, PWA identity, routing and separate marketing/app cache keys stay intact. The small entry script participates in cache versioning/precache. No server/PeerServer runtime change or new hosting service is needed.

## Web links and returning visitors in 2.9.0

- GitHub blocks embedded navigation. The landing frame opens the repository, release page, guide, documentation and license in an independent tab with no opener. The host resolves stable IPA and APK assets at `/api/releases/latest`. It validates the repository, stable version and artifact sizes. The release page remains available if discovery fails. Neither private build artifacts nor the metadata tag are downloads.
- The PWA export stamps the same content revision into the landing script and CSS URLs and into their offline precache entries. This prevents a still-active older worker from returning old links and layout code for a newly served document. Validate an upgrade with a tab still open, before activating the new worker.
- The top-level page retains the browser install prompt. Only an install request from the current same-origin landing frame with active user interaction can invoke it. A dismissal does not enter the app or record a completed installation.
- The web storage adapter leaves the small browser entry marker in localStorage. Older clients could transfer it into IndexedDB on app startup and then return to the landing page on a subsequent visit. On an undecided root visit the gate looks up just that marker in a read-only transaction before mounting the app. It aborts creation of an absent store and falls back to the introduction after 600 ms if the lookup stalls. An old positive result restores the local marker, while explicit entry links, deep links and `?landing=1` take priority. No app records are removed by recovery.
- Test ordinary first entry, two reloads, a visit through Settings, the logo shortcut, an old IndexedDB-only marker, a blocked storage provider and a failed release lookup. Checking one reload alone may miss the previous storage migration race.

### Updating the web shell

Run Expo's web export with a fresh Metro cache (`--clear` in an isolated temporary directory) after changing the build revision. Check the visible version and short commit in Settings → Developer Options after deployment. Searching the bundle for a hash alone is insufficient because it contains commit history.

The PWA build adds the exported Ionicons URLs (and any MaterialCommunityIcons font still present in previous builds) to the service worker install list. These two families render menu and vehicle actions. Their hashed filenames participate in the shell revision. An updated worker can therefore reopen the controls offline before a first online app visit. Other font families and private data stay out of this precache.

## Validation

Lint, type checking and all 557 JavaScript tests passed. Added tests for first/repeat visits, explicit entry/reopen URLs, deep-link bypass, and rejecting foreign-frame/wrong-origin/malformed open requests. Existing offline cache isolation tests passed.

Integrated browser against a production web export: first root visit visibly showed the introduction; Open web app displayed Your ride while the URL stayed `/`; reload skipped the introduction; the web logo reopened it; a second open and reload returned to the app. Existing What's New was dismissed before testing the logo (it intentionally blocks background controls). No console errors were reported. A read-only browser diagnostic could not access localStorage directly in its isolated evaluation scope; persistence was verified through actual reload behavior instead. Browser test did not grant location, Bluetooth, camera or microphone permissions.

Native pass-through separation is reviewed in source and TypeScript; no simulator or physical-device visual test was performed. This change does not claim native runtime validation. Final deployment and build status are recorded below.

## Deployment

Implementation commit `c344d9921a9c1d466417bca9fc09e81ac77b7b0f`, version 2.8.5, pushed unsigned through development → testing. Remote build submitted: https://github.com/Xarber/Velunivo/actions/runs/42398341023 ; completion is not assumed. Final web export includes generated 2.8.5 identity/developer notes for that exact commit. Public metadata, HTML, landing assets and stamped worker match it; health reports web/peer true and a fresh public WSS PeerServer connection returned OPEN. X-Center uses the existing protected-release convention; previous 2.8.4 selector retained in `rollback-2.8.5-web-target.txt`. No healthy service restarted, source/server configuration changed, SDK installed or simulator used. No temporary branch/worktree created; local preview server stopped.
