# Launch and first use

The welcome tour uses the modal's safe dimensions. On a landscape phone the preview sits beside the explanation, including on 568 × 320 displays. If enlarged text or a narrow window prevents that arrangement, the short view puts the explanation first. Shorter windows can scroll the buttons into view. The shared geometry is in `welcomeLayout` in `src/core/adaptiveChrome.ts`. Check all four pages with `scripts/test-first-run.mjs`.

Velunivo starts the headless background handlers from `index.js`. Interface code must not delay background ride recovery, change Bluetooth reconnect policy or request permissions when the user has only opened the public website.

## Local state

`src/services/store.tsx` requests garage, navigation preferences, places and the old single profile in one storage transaction. Map setup and setting edits load concurrently. On a failed or incomplete settings read, the planner remains available without persisting default values over existing settings. Valid restored values are compared to their original serialization once, so a migration still persists and a later deliberate change back to the original value still saves.

Saved routes load on demand. The focused Library overview fetches the ID index and just the first three usable routes. The total is the index length minus any unreadable records encountered. The full list loads groups of twelve. Migration from `routes-v1`, listing, saving and deletion share one queue in `src/core/routeArchive.ts`. If a save is the first action after an upgrade, it finishes migration before creating an entry. Delete and save touch the index and the affected record only. `tests/route-archive.test.ts` covers interrupted migration, invalid indexes and a 713-route collection.

One completed-history subscription supplies battery learning, maintenance mileage, the sharing preset's usage, frequent ride suggestions and battery feedback prompts. Foreground, completed ride events, imports, and web storage changes refresh the source. It excludes active checkpoints. The focused Library, ride information, planner and recovery of a missing charge cache reuse the last complete in-memory summary list. Every consumer gets a separate array. The list is discarded on a queued write, live-session change, archive revision, web storage event, foreground event or provider teardown. A partial read is never cached. Backup, account synchronization, editors and live recorders keep the dedicated archive API, independent of this shortcut. Recovery accepts only valid reported percentages with measurement timestamps. A fresh live or manually adjusted value takes priority over an older summary. Avoid reading full sample blocks for a summary-only consumer. No new location or Bluetooth data is stored by this optimization.

The ride detail, replay, vehicle performance and historical charts also use this presentation snapshot. Reference comparisons first check the ten most recent other rides on that vehicle against the summary-only distance, speed-limit, terrain and mass criteria. A manual selection can still load any offered ride. The reader shares concurrent raw reads, retains small comparison metrics by the archive row and settings, and keeps at most one full sensor report with up to 12,000 chart points. Import revisions and changed summaries prevent reuse. A larger report can still be opened and viewed in full. No backup, sync or recording write uses this cache.

Tests include `tests/startup-data.test.ts`, `tests/history-performance.test.ts` and the [browser probe](../TESTING.md#startup-and-first-use).

## First run and permission order

The store restores the welcome marker and seen marketing versions with the garage. It writes a pending marker before persisting a fresh default garage so a force-close during the tour won't look like an upgrade. Legacy garages still skip onboarding. Dismissal or completion acknowledges the version and the tour together. Failed acknowledgment cannot trap someone in the presentation. Unseen updates are limited to three highlights with a direct route to their full notes. An empty release is silent. The user can revisit the tour via Settings.

The stack and automatic recording worker stay mounted. On a regular home launch, the passive preview, riding suggestion and battery prompt wait until the introduction closes. On iOS that means the dismissal event, with a bounded fallback if interrupted. An inactive system permission sheet does not trigger a second request. True backgrounding stops the preview. Concurrent preview callers share the pending permission and a new preview can check again after it settles. A denied request leaves manual map selection available. A deep link into a ride bypasses the tour and ride-owned subscriptions keep their own lifecycle.

To reproduce the earlier conflict, install on an empty phone simulator, launch normally and watch for a location sheet covering the first page. With this fix the tour should be interactive first. Terminate before dismissing, relaunch, skip or complete the tour, grant or deny permission, then relaunch and verify the app opens normally. Repeat with a short landscape window, a screen reader and Reduce Motion. The simulator cannot stand in for all physical device launch or background conditions.

The initial frame uses the enclosing window's safe-area values, then the modal provider's own values after rotation or resizing. The tour announces its current step and the total through a named progress bar. On the web landing page, each package link takes its accessible name from the visible platform, version, size and format so spoken commands can refer to the displayed label.

## Web entry and offline loading

The production export passes index.html through scripts/entry-shell.mjs. Its small inline browser entry uses the same webEntryTarget routing and one-key compatibility read as Expo. A new visitor can browse, install or follow a download link before mounting React or touching the app's account and data stores. The generated document keeps the original deferred Expo scripts in a template. A returning visitor, application route or Open App action starts them in order. The frame stays visible until React signals readiness. A failed transfer provides a retry link. A second tap cannot boot the app twice.

The install prompt stays with the top-level page. The early screen and the regular web logo route use one service worker session and the same frame checks. An install request requires the current frame, origin and a user gesture where available. Entry messages only update the local marker and navigation state. No credentials or personal data belong in the entry document. A direct application link bypasses the landing, including when browser storage is unavailable. Development Metro continues to use the normal in-app gate.

The worker prepares content-hashed scripts including async dependencies, UI fonts, tour images and the map engine worker before activation. A missing script or HTML fallback fails installation so an older installation can continue serving a coherent shell. Browser visits cannot replace that offline HTML with another release's entry points. Map tiles, account requests and route results remain outside the cache. Loading the peer constructor is deferred until the first actual peer request.

Import Ionicons directly from its @expo/vector-icons subpath. The package root re-exports every family, including unrelated glyph tables. The few additional weather, vehicle and call icons use the original vector paths in RideSymbol. The service worker retains support for older MaterialCommunityIcons exports, but new builds should not need that font. See [licensing](../LICENSING.md) for regeneration.

Diagnostic collection still starts at the entry point when enabled. The all-keys retention pass waits three seconds and coalesces repeated activations for an hour. Each export checks the seven-day cutoff again before reading log contents. Log writes no longer wait for a database scan. A failed cleanup can retry on the next foreground event.

The battery prompt is keyed by the pending ride identifier so another ride starts with empty fields. Foreground state comes directly from the native lifecycle. That lets the same form retain typed values across an OS interruption and avoids opening an extra modal or doing a second render while initializing.

To avoid waiting for a second network round trip, the exported Explore entry preloads the content-hashed web map script in parallel with React when the exporter can identify it. A retryable loader shares the same map module across previews. The developer changelog requests a different, offline-cached module only after preferences are ready and Developer Mode is enabled. Long commit lists render in batches, with full selectable identifiers. Public version highlights remain independent.

### Language assets

On web, `src/i18n/sources.web.ts` requests only the chosen dictionary through a literal Metro import. English needs no dictionary. The entry script can hint a same-origin, content-hashed file for the browser locale while React loads. It never sets the preference. The saved language still wins. The app allows up to 450 ms for language restoration before opening with the last usable language, and can finish loading it later. Requests share a promise, expire after seven seconds and may be retried from General. Returning online rechecks a pending selection. A late response cannot change a different selection.

The service worker includes every language chunk in its regular versioned app shell for offline changes. This reduces bytes required to start, not all background installation traffic. The locale is never included in an account request by this loader. Native and background callers still use synchronous packaged dictionaries. Keep the same keys in both paths and run `scripts/test-web-languages.mjs` on an isolated guest browser against an exported site.

## Personalized travel time

Once the first frame appears, optional arrival-time learning first checks summaries and the small on-device cache. A miss defers all legacy GPS reads until a route needs a time. Opening the planner or exploration options, receiving a journey, selecting a route or listing saved routes requests those reads for the current vehicle and speed cap. The app does not show a partial estimate from whichever rides happened to be cached. Work starts on the next available idle slice with a 350 ms scheduling timeout where supported. Changing vehicles or disabling the setting cancels that work. This does not delay a requested trip, a live location provider or the recorder.

When a ride is finalized or repaired, `src/core/rideArchive.ts` adds optional `etaPaceV1` using the same raw GPS filters and speed limit as `src/core/learnedEta.ts`. Valid values carry ride and vehicle IDs, speed cap, eligible meters and seconds. Null means there was insufficient usable travel. An absent or invalid value takes the backward-compatible path. That reader retains the previous GPS fix across pages of at most four blocks. Partial pages never seed the in-memory estimate. Existing up-to-date rides are not rewritten to add this field. Completed legacy calculations are reused across restarts in a local cache of at most 60 entries and 65,536 characters. A hit requires matching ride and vehicle IDs, time bounds, limits, distance, sample and chunk counts, cleanup version and archive generation. Incomplete reads are never kept. This cache contains no coordinates, names, photos or raw telemetry. It never enters a backup, a data digest or account sync. Deletion or replacing ride entries changes the generation and clears the values. A stale writer from another tab cannot supply estimates across that boundary. Failure to read or save this optional cache falls back to the same calculations. The minimum of three comparable rides and cap of twenty qualifying rides remain unchanged.

## Diagnosing an interrupted launch

The JS runtime remembers one elapsed millisecond value per startup milestone. The diagnostic module loads before Expo Router. A value measures time from JS initialization, **not** from the OS starting the process. Debug logs must be explicitly enabled to write these timings. Enabling them during the same session includes the elapsed milestones already reached in the debug-enabled event. Later milestones emit `performance / first-launch-step` once. The event names distinguish the store becoming ready, the automatic presentation being requested/shown and dismissed, the permission call returning, watch registration and the first map-ready callback. They never include the permission choice, coordinates, route or user identity. A dismiss fallback indicates that the native dismissal callback was delayed or missing. Nothing is uploaded. An absent event alone does not establish a crash. A crash before opting in can still require the OS crash report.

### Introduction controls

The brand and labeled Skip tour action stay above the four pages. From page two onward, a visible Back action accompanies Continue. The bottom controls stack if scaled text makes two columns too tight and join the scroll area when a short screen would otherwise hide the content. The last page explains local use and the choice to sign in for sync. The web and native presentations retain their own screenshots. These changes do not reset an existing acknowledgment.

### Short displays

The tour uses a narrower device preview when it shares a row with text and controls in a short landscape window. The progress dots and actions keep their own space. The update panel suppresses repeated skipped topics that share the same icon, so the two weather updates do not consume two rows. The full archive is unaffected.

The route planner separates its fields from the two actions. It keeps both actions in view when the sheet has at least 340 points and can reserve 218 points for header and fields. With an iPhone keyboard, larger text or less room it moves the actions into the same scrolling form. The measured height includes them exactly once in either arrangement.


On wide home maps the camera reserves the actual width of the ride card and horizontal safe areas. Its two actions stretch to the height of the taller label at larger Dynamic Type sizes. The wordmark and the 2D/3D glyph keep a bounded size within their existing controls and have independent accessible names. Body text and action labels can continue to scale. This camera adjustment is for planning and the home map. Ride guidance retains its own offsets.

### Ride display workload

The home screen listens for the complete Bluetooth snapshot for an active native navigation activity, including controller shortcuts. Small speed and battery views use `src/bluetooth/displaySnapshot.ts` to subscribe just to their respective readings, connection and source. Reading timestamps still invalidate the display so a new identical value refreshes a stale label. Replay uses its archived readings. The bridge, recorder and safety checks continue to consume live data independently.

The route picker calculates terrain and return costs per vehicle and route. `batteryReserve` applies the current charge and reserve against those costs on subsequent renders. A changed route, return trip or vehicle invalidates that work. The charge must be a percentage from the selected vehicle to qualify as a live measurement. `tests/ride-display-work.test.ts` checks identity across 10,000 unrelated packets, value freshness, disconnects, charge bounds and route geometry access.

### First map presentation

During the first full-screen welcome, Explore defers the map surface as well as ordinary GPS permission. This avoids creating a live renderer behind an opaque tour. News uses a translucent background, so the map remains visible under that panel. Manual replay of the introduction keeps an existing camera. Route links, active rides, planning and location picking can always render their map. The route tree, ride recovery and safety subscriptions remain mounted. First-run coverage checks the absence of a web map canvas before and after paging the tour and its presence after dismissal.
