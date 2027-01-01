# Verification
Use Node 24 and Python 3.11 or later (build checksums use hashlib.file_digest), npm ci, npm run lint, npm run typecheck, npm test and python3 -m unittest discover -s tests -p 'test_*.py'. Run node scripts/validate-uads.mjs for structural checks. See [inspection](M365_INSPECTION.md) for the separate, stationary Pro 2 procedure. Fixtures must not open real BLE sessions. Never substitute captured data for a new physical check.

## Explore sheet

After serving the web export locally, run `node scripts/test-explore-sheet.mjs http://127.0.0.1:8898` with Playwright available. Set `CHROME_CHANNEL=chrome` to use an installed Chrome. The test opens isolated contexts and checks a first movement beyond the grabber, reversal before release, full-height and compact positions, reduced motion, keyboard activation and navigation into the planner. Repeat with a finger on iPhone, iPad and Android. Check that the list scrolls normally, moving the sheet preserves planner edits and the keyboard, system bars and route actions remain reachable.

## 2.9.0 candidate

Use the focused coverage command in [.github/workflows/check.yml](../.github/workflows/check.yml) for the controls, account and positioning logic. Run both `npm test` and the Python suite on a clean checkout before starting an artifact build. The Python release fixtures require `hashlib.file_digest` (Python 3.11+). See [scope, results and remaining device checks](reports/compliance/2.9.0.md). Verify the direct native downloads independently of the web bundle. Never test a proximity lock on a moving scooter.

## Airlock and speed display

Run `node --import tsx --test tests/airlock-settings.test.mjs tests/proximity.test.ts tests/proximity-background.test.ts tests/parking-controls.test.ts tests/web-speed-selector.test.ts` from the repository root. The settings fixture renders the component with a client snapshot and substitutes storage, host controls and a controller identity. It exercises callbacks without performing a Bluetooth write. The radio tests use synthetic samples at recorded times. Results establish the decision at each sample, not the physical range or system wake latency.

- Check **Vehicles → your scooter → Bluetooth Connection → Scooter controls → Airlock · Experimental** on an authenticated supported phone. The sliders appear independently when their matching actions are on. Start at level 3, change just Lock to 4, then check reconnection, another scooter and the individual Reset buttons. Moving a slider changes no controller setting. Do not rely on signal strength as proof of physical proximity.
- For a real background check, use a stationary, attended scooter. Enable local debug logs before locking the phone. Check for a fresh `airlock/background-signal-received` followed by a confirmed lock or a specific skip. Compare an outside location with a trusted stop. Do not test by leaving a scooter unattended. A simulated callback cannot establish that iOS provided execution time.
- In **Settings → Recording & battery → Displayed speed**, select GPS and enable both speeds. The same selection must appear under Navigation and Bluetooth. Check both orientations before recording and during navigation. With no dashboard sample, GPS stays in the left column and Dashboard shows a dash. Change the primary source and verify the columns exchange places. See [2.9.2 test evidence](reports/compliance/2.9.2.md).

## Explore weather

Run `node --import tsx --test tests/ride-weather.test.ts` for coordinate rounding, time alignment, rating rules, forecast comparison, clock changes, privacy, cache expiry and network error handling. The Verify workflow also gathers coverage for the three new logic modules. The client test uses synthetic provider responses. It does not collect a rider’s actual location.

Check the live Explore screen with a test location. Confirm that no provider receives a request before consent, then enable Ride weather, compare both requests and inspect the next three hours and the full local day. Select an early hour, swipe fully right, tap and deselect the last hour and verify that the offset stays put. Step through Today, Tomorrow and the dated forecasts and back again. Check partial coverage when only MET Norway responds. Confirm the same surface grows from and reverses to the logo, that the web wordmark still works and that keyboard focus returns after Escape. Dismiss without losing a planned ride. Repeat on a short landscape display and with Reduced Motion. Disable it in Privacy & data, reload and verify that requests stop. Check denied location, offline, one source only and sample mode separately. See [Ride weather](features/RIDE_WEATHER.md) for accepted units, data boundaries and fallback behavior.

## Scratch coverage

Run `node --import tsx --test tests/scratch-map.test.ts tests/scratch-viewport.test.ts tests/map-overlays.test.ts`. Check with an isolated index on a pitched map, rotating the camera and opening and closing Your ride. The outer rectangle should stay outside the screen. Visited holes must remain aligned and the resolution should only change on real zoom changes. Repeat with the native Apple map, offline MapLibre and web.

### Forecast browser regression

With Python Playwright and an installed Chrome, run `python3 scripts/test-weather-browser.py http://127.0.0.1:8082` against a served export. This does not start a build. It opens isolated light/reduced-motion and dark/standard contexts, uses synthetic Rome coordinates, intercepts both providers, tests the single-source fallback and checks consent, end-of-strip selection, day bounds and Escape focus. Repeat on the real candidate with provider access for visual and multi-source checks. Test the iOS material and Android backdrop separately on device.

### iPhone and iPad keyboard regression

Run `node --import tsx --test tests/keyboard-page.test.ts` for the navigation wrapper, scrolling options, safe height, interactive dismissal, Reduce Motion and cleanup. The harness delivers synthetic events to the component. It does not exercise UIKit.

On iPhone and on iPad with a docked keyboard, open **Your ride → Plan a ride**, enter a destination and add a stop. With a tall keyboard, check that the tabs stay at the screen edge behind the keyboard, the panel grows upwards, the focused field remains visible and the first tap on a suggestion selects it. Rotate with the keyboard open. In portrait and landscape, scroll to the last action and check that **Open external maps** is reachable. Tap the chevron in the header to dismiss the keyboard while keeping the entered stops. In a long itinerary, focus a stop near the bottom and rotate again. Drag to dismiss, cancel partway, then dismiss fully and check the prior sheet height returns. Repeat after rotation and with Reduce Motion. Check Settings search, vehicle fields with a numeric keyboard, the recording setup panel and offline map naming. The selected map square should stay fixed. Check an iPad separately for its original behavior.

### Interaction pass for 2.11.2

- From the root, run `node --import tsx --test tests/{battery-display,browser-toolbar,library-preview,settings-directory,sheet-gestures,display-preferences,viewport-hint,route-timing,web-route-updates}.test.ts` in a shell with brace expansion. Use `node --import tsx scripts/benchmark-navigation.ts 22bfcad` to compare repeated route estimates. This is a JavaScript microbenchmark, not a frame-rate measurement.
- Run `node scripts/test-interface.mjs https://YOUR-TEST-ORIGIN` with Playwright available. Set `CHROME_CHANNEL=chrome` for installed Chrome, `VELUNIVO_PLAYWRIGHT_PACKAGE` for an external package path and `VELUNIVO_CHECK_DIR` for optional captures. The script starts empty contexts with a fixed test location and no real account, verifies the planner, pointer gestures, 320-pixel toolbar hit targets, keyboard selection and feedback in the vehicle chooser, language and speed units, search navigation, and empty Library in both appearances. Service workers are disabled for this interaction test, so verify PWA behavior separately.
- Exercise sample memories and maps through Developer Options. Check that empty collections have one action, that only larger sections show Show All, and that offscreen map previews release their WebGL contexts on tab changes. Confirm the preview and rider names with sample data. Do not copy real data into fixtures.
- On devices, also check VoiceOver or TalkBack, larger text, keyboard insets, orientation changes, the planner's gesture handles, stop reordering, selected vehicle, stale or disconnected batteries, full-screen turns and inactive tabs. A browser screenshot is not evidence for the native checks.

For the four web tour images in each size, run `CHROME_CHANNEL=chrome node scripts/capture-web-tour.mjs https://velunivo.xcenter.it FULL_GIT_SHA REVIEW_DIRECTORY` with Playwright available. This reads the entry bundle to confirm the revision, sets a fixed public test position and opens two empty browser profiles in English with sample data. It requires the signed-out production account panel. Check maps for missing tiles, wait states, labels, clipping and any private content before accepting all eight PNGs. Replace only the named web images in `assets/onboarding` and update their web provenance, dimensions, hashes and source revision from `captures.json`. Use separately verified native captures for native devices. The browser check does not install an application or change anyone's account.

## Library, profile and analytics

Use `node scripts/test-ride-details.mjs https://<candidate-host>` with Playwright available on the module path. The default local endpoint is the existing static web server. The script starts two new disposable browser contexts with isolated synthetic rides and geolocation, blocked service workers and no accounts. The checks cover narrow screens, both color schemes, reduced motion, sensor details, ride actions, history periods, keyboard selection across charts, reward previews and help on short landscape screens. It exits on a failed assertion. `CHROME_CHANNEL=chrome` selects an installed Chrome. Set `VELUNIVO_CHECK_DIR` to an external evidence directory for images and `VELUNIVO_AXE_PATH` to an installed axe-core browser bundle for WCAG A/AA checks. No external browser automation service is required. This is separate from the Explore and tab checks in `scripts/test-interface.mjs`.

The unit suites `history-performance`, `historical-telemetry`, `telemetry-plot`, `scatter-plot`, `ride-battery-curve`, `explorer-display` and `help-placement` use deterministic fixtures. On a device, test long archive lists, interrupted reads, screen-reader increments, selection with larger text, keyboard avoidance, full scroll under the tab bar and GPS stopping after challenge allocation. Verify the estimate hides when switching to an ineligible vehicle and live readings replace it after reconnecting. Test with physical hardware before treating Bluetooth behavior or background handling as validated.

Run `CHROME_CHANNEL=chrome RIDES=305 node scripts/measure-library.mjs https://<candidate-host>` for a disposable unsigned guest. In addition to counting summary and sample reads, it records elapsed time, long tasks and WebGL creations across Library, Recorded Rides, an analytics report, returning, scrolling, and leaving the tab. `BASELINE=1` collects observations from older builds without applying the new read limits. `VELUNIVO_CHECK_DIR` saves local screenshots. These figures describe a browser on the test host, not device memory. The shared fixture refuses to seed an existing collection.

### Startup and first use

For an unmodified legacy history the first session can read sample blocks for the learning window. On a subsequent page load with the same archive the `cached.samples` field should be zero. Confirm the cache does not travel in a backup and that replacing history, even with matching IDs, requires fresh measurements. See `tests/history-performance.test.ts`.

Run `CHROME_CHANNEL=chrome TRIALS=5 RIDES=305 node scripts/measure-startup.mjs https://velunivo.xcenter.it` with Playwright available as for `scripts/test-interface.mjs`. Pass an already served staged origin to test a candidate. The probe generates isolated, unsigned guest contexts, grants a synthetic location, times the landing action, tour, home controls, first interactive tabs and reload, and watches for the marker installed by the actual map load handler. A missing marker or absent service worker controller means that part was **not verified**. It counts browser storage requests by category without retaining their values. The archive fixture is about 84 MB of generated, in-memory sample strings before IndexedDB overhead. It is never attached to a real account.

Use medians from repeated runs under comparable network and CPU conditions. The tour and home readings include browser automation delays, map readiness depends on the tile service, and a warm browser run is not native evidence. To vary the load, set `SCENARIOS=archive`, `CPU=4` or `RIDES=100`. The previous 2.11.3 baseline and current regression checks are recorded in the queue.

### First-run regression

Run `CHROME_CHANNEL=chrome node scripts/test-first-run.mjs https://YOUR-TEST-ORIGIN` on a complete export with Playwright available. This uses fresh browser contexts and a synthetic location. It verifies the public entry, visible download names against a synthetic release response, reloading an unfinished tour, numeric and spoken step progress, accessible Continue and Back controls, no geolocation calls before dismissal, completed and skipped tours, a skipped-version update, the direct link to notes, developer-only history and the offline relaunch. Set `VELUNIVO_CHECK_DIR` to an external scratch directory for captures. No personal storage or account is required.

For iOS, use a clean app sandbox and reset the test app's location permission. Launch and check that the welcome screen can be navigated with no system permission alert on top. Terminate before completion and relaunch. Dismiss, allow or deny, check both controls and subsequent launches, then verify the same app while offline. Repeat with an active session and a permission alert if a physical device is available. The screenshot and OS result on the actual device take precedence over a unit simulation of AppState.

### Startup regression limits

`node scripts/check-startup.mjs dist` checks the final exported landing HTML plus entry scripts, including deferred entry tags and gzip level 6. It fails on missing, empty or oversized entry scripts. Run it on the web artifact before deployment. The deferred map renderer, on-demand sharing and other chunks are also checked in the installed, offline browser exercise.

For matched-device results, save the JSON lines from the five-trial test above to a file and run `node scripts/check-startup.mjs --trials /path/to/measurements.jsonl`. Each mode must install the offline shell, revisit warm, load the marker and visit every tab. Populated trials also check how often the 305 fixture summaries are read. The configured medians apply to a local lab comparison at normal CPU speed. Throttled runs are diagnostic. Native start, frame timing and field Web Vitals require separate evidence and cannot be inferred from Chrome automation.

`Verify` runs targeted line and branch coverage on launch coordination, localization, archive reads and ETA learning. Its source-check job can run on development without exporting the application. The export and artifact workflows enforce the compressed and raw size budgets in [performance-budgets.json](../config/performance-budgets.json).

### Short iPhone windows

Use the 16 Pro simulator with accessibility-large text and restart the app so the system applies the size. In both orientations, check that the weather label clears the ride sheet and **Record trip** fits. With an active destination field, rotate and reach **Open external maps** while the keyboard stays open. The short header keeps the close, information and keyboard buttons reachable. `tests/browser-toolbar.test.ts` checks the overlay bounds including tab and toolbar space.

### Replay checks

Run `node scripts/test-replay.mjs <web-origin>` with Playwright available on the module path. Set `CHROME_CHANNEL=chrome` for installed Chrome, `VELUNIVO_CHECK_DIR` for local screenshots and `DARK=1 REDUCE=1` for the dark, reduced-motion run. The independent browser profile seeds local test data including a synthetic silent WebM. It checks Back, horizontal controls, keyboard and pointer seek, simulated visibility change, timed bookmarks, video playback, end and tab departure. `BASELINE=1` is only for observations of earlier versions. For native validation also check actual app suspension and resume, contrast, the platform slider, rotation and the tab or sidebar insets. A browser event does not establish native lifecycle behavior.

### Web language delivery

Run `CHROME_CHANNEL=chrome node scripts/test-web-languages.mjs <web-origin>` with Playwright available as above against an exported build. Use a private test server supporting the production service worker on HTTPS or loopback. The script creates disposable contexts, checks that English does not fetch another dictionary, changes languages with a delayed response, exercises failed and retried loads, and verifies offline switching. Run it alongside first-run and startup probes. A passing script does not check translation quality or native resources.

### Upgrade an installed web version

Run `CHROME_CHANNEL=chrome node --import tsx scripts/test-web-upgrade.mjs <old-dist> <new-dist> [target-version]` with the same Playwright setup as above. Supply two different complete exports with stamped workers. The target defaults to the package version. Use this check with successive versions and with two deliveries of one version.

The test runs the real web server on a temporary loopback port with account credentials removed. A new guest saves two rides, dismisses onboarding and waits for service worker control. The test switches only its temporary server link, checks for a waiting worker and uses **Update web app** in Settings. It verifies the new script path, the combined checksum of four saved sample blocks, the ride index and release history. Explore must show new notes once on a version change and skip them on a rebuild. A final offline restart must retain both rides and the release acknowledgment. This procedure never changes the hosted site.

### Native checks following the large-history comparison

See [build 180](reports/compliance/2.11.5.md) and [the follow-up](reports/compliance/2.11.6.md). Test the tour before granting location. Change text size, rotate and return. Try denial, background and resume and a later location grant. On Android without Google services, supply simulator GPS after granting access and confirm that foreground fixes return after resume. Search for a public place in short landscape, check the results above the keyboard and dismiss without losing the destination. On a synthetic ride, try a tap and a drag at different points along the replay timeline. Search Settings for Airlock and Trusted places. Exercise paired behavior with the isolated association fixtures, never a live vehicle during UI tests.

### Recording labels and destination selection

Use the guest-history fixture from scripts/qa in an isolated profile. On a production export run `scripts/measure-library.mjs` with RIDES set to 305. Confirm 3.9 km and 13:20 on both the full list and its report, then seek through the replay. A route plan should still use an estimated duration. The interface smoke test serves two same-name entrances at different coordinates. Confirm separate accessible labels and selection of the second. On a narrow landscape phone select one above the keyboard and check the chosen field is visible after dismissal. Repeat with saved stops further down the panel. Never write these fixtures to an owner account.

### Explore and shared tracks

Run `node --import tsx scripts/test-ride-panels.mts http://127.0.0.1:8898` against the loopback export with Playwright available. Set `VELUNIVO_CHECK_DIR` to capture the real interface and measured positions. It opens fresh browser sessions with a simulated Milan fix, checks the three desktop heights, starts a shared sample route and a free recording, then resizes the window. No real account or saved location is used. On an emulator, also try the opposite landscape direction, editing a map name with the keyboard open, opening a long modal and switching tabs. Confirm the square, speed sign, turn and active panel never compete for the same map space.

The manual Diagnose Simulator launch workflow can run `tests/ios/ExploreSheetUITests.swift` against an existing iPhone Simulator artifact with `verify_sheet`. It grants a test location to the installed app on its disposable simulator, exercises the portrait sheet, rotates, visits the four tabs and tries recording in both landscape directions. A separate launch opens a sample shared track, checks the turn list and tests the controls during navigation. Inspect `sheet-tests.log` and the exported screenshots. A completed build alone gives no interaction evidence.

Use a disposable local production export, with Playwright available. Run `node scripts/test-explore-sheet.mjs http://127.0.0.1:8898` and `node --import tsx scripts/test-shared-track.mts http://127.0.0.1:8898`. The latter blocks routing and checks original instructions, legacy locations, invalid payloads, the pinned footer and volume selection. Set `VELUNIVO_CHECK_DIR` to a temporary directory for captures. Check the same interactions on Android with three-button and gesture navigation. The optional simulator diagnostics flag `verify_sheet` exercises the installed iOS artifact with a separate UI test runner. These checks do not prove physical compass response.
