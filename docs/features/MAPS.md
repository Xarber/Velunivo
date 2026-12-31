# Maps sharing and display

## Import a shared place or itinerary

Share a place or directions from Apple Maps or Google Maps to Velunivo. On web, or when an installer removes extensions, paste the Maps link into a location field in **Where to**. Velunivo starts the route search immediately. The ride panel shows **Finding routes…** while it obtains a current fix and builds alternatives. A failed location request opens the planner with the shared stops intact. A ride in progress blocks import. Planning never starts a ride automatically.

The app reads the origin, destination, ordered stops (up to 12) and driving or cycling preference supplied by the link. An omitted origin means current location at planning time. The standard planner builds new routes using the rider's vehicle and preferences. Links generally omit the original provider's chosen road geometry, conditions and turn instructions. A visible map center is not a destination. Modes other than driving or cycling open the usual bicycle and car comparison. Check the preview before riding. An ID with no usable name, coordinates or address may require sharing a dropped pin instead.

* `src/core/sharedMaps.ts` parses Apple [unified URLs](https://developer.apple.com/documentation/mapkit/unified-map-urls), [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) and common legacy forms. `src/app/share/maps.tsx` resolves points in order. It prefers a unique exact saved place, then an exact match in the geocoder response, then the provider’s top valid result. Only a failed lookup needs editing. Addresses alone can be ambiguous. The route preview lets the rider check them before starting.
* `expo-sharing` 57 generates iOS and Android share targets. `plugins/withMapShare.js` installs the one-shot Swift receiver after prebuild. iOS checks attributed text, link attributes, providers and MapKit items. Android checks URL and text payloads. Complete direction links with stops take precedence over a preview pin. For ordered MapKit items the first item is the start, middle items are stops and the last is the destination. An explicit current location becomes an omitted source. A lone map item is a destination. A shared place alone cannot recover omitted geometry or stops.
* X-Center ID's earlier share issues informed the removal of the Post composer and the decision to avoid depending on a provisioned App Group. A URL handoff is attempted first. The existing GitHub distribution includes Expo's launch adapter. Its behavior depends on iOS and sideload tooling. Set `VELUNIVO_IOS_DISTRIBUTION=store` to omit the SDK's responder-based launcher. If opening is refused, the extension saves a single protected, verified pending link for the next foreground in the existing application group. Without a group, explicitly copying the link puts it on the local clipboard for five minutes. Check both the widget and share extension after signing.

## Library map previews

Cards have a separate display path from live navigation. No card subscribes to location, the rider list, Bluetooth, scratch discovery or rail updates. `previewGeometry.ts` fits the full track in Web Mercator and retains endpoints, stops, return boundaries and at most 1,024 points per leg for display. It never writes to the original. Invalid coordinates do not create a route. North-up stills leave room for provider credits.

- iOS uses `MKMapSnapshotter` in the appearance module. A still is rendered at up to 2× and annotated using the snapshot's final projection. A detached or resized view cancels its request. The system keeps its own map attributions. A development client predating this view can only show the path.
- Android keeps a noninteractive MapLibre basemap only for visible previews with gestures disabled. The route and stops use the same planar camera as the base.
- Web uses a single, lazy MapLibre renderer for intercepted cards. It copies a still into a small 2D canvas and preserves the style's sanitized attribution links outside the card action. On scroll, superseded requests are removed. A short idle delay allows reuse during transitions. A failed layer, missing attribution or offline connection leaves the path visible. Cards are retried on the next visit or when connectivity returns.

Thumbnails use the same map services as the main map. Tile requests can reveal a general area to the provider. No new location permission, route upload or persistent image cache is involved. No change to navigation, GPX, playback geometry or downloaded map data.

## Scratch map coverage

MapKit, MapLibre Native and web share the same scratch projector. The camera's reported bounds continue to select the H3 display resolution and drive the separate transit lookup. The projector buffers visited cells by one viewport span on each side in 2D and two in 3D, accounting for longitude scale. The outer fog rectangle extends three times as far as the cell buffer, so drawing more distant fog only costs four corners. It has no border.

Small position changes reuse that geometry, including the camera offset as Your ride opens and closes. It is rebuilt if the center moves over half a span, the scale changes by over 25%, a display resolution changes or a new scratch, highlight, tile style or tilt arrives. This only changes presentation. It never writes scratch visits or widens the radius that earns discoveries.

## iOS project generation

Expo SDK 57 generates a group-relative `Info.plist` for both the share and widget extensions. The bundled Xcode project writer can reuse the same file identifier in both groups. Xcode 27.3 RC rejects that project before resolving the app scheme. Keep `./plugins/withMapShare` before `expo-sharing` and `expo-widgets` in `app.json`. Expo processes the Xcode modifications in reverse registration order. When the two identifiers coincide, the plugin gives the share group its own file reference. It leaves the plist contents, build phases, app group, signing and target settings alone.

The Maps extension is a standalone Swift target without a CocoaPods configuration. React Native 0.86.3 sets compiler and linker wrappers at the project level when the runner has ccache. Its inherited `REACT_NATIVE_PATH` starts with `PODS_ROOT`, which would be empty for the standalone target. During prebuild, `withMapShare` resolves the installed React Native directory relative to the generated iOS project and sets the Maps target's `REACT_NATIVE_PATH` using `$(SRCROOT)`. Both Debug and Release inherit the same working path. The app and widget retain their own CocoaPods settings.

`tests/map-share-target.test.mjs` exercises the installed project writer and the sharing package's configuration generator, catches a changed plugin order, verifies both compiler paths and checks that the correction is idempotent. For an SDK upgrade, generate a fresh iOS project in a separate checkout, install its pods and check that `xcodebuild -list -workspace ios/Velunivo.xcworkspace` includes Velunivo, ExpoWidgetsTarget and expo-sharing-extension. Each group must own a distinct plist reference.

## Privacy and trust boundaries

Incoming text, links and App Group files are untrusted. Only recognized HTTPS map destinations are accepted. Route history gets a short-lived receipt in place of the address. The latest handoff replaces the previous one, expires after five minutes and is discarded on use or cancellation. The fallback file is removed on the next readable foreground, including when expired. The custom scheme may be registered by other apps on the device. It never carries session or scooter credentials.

Full Maps URLs are parsed locally. Shortened URLs require the first-party `POST /api/maps/resolve` service. The anonymous broker in `server/mapRedirect.ts` bounds request size, concurrency, request rate, redirect count and time. Only allowlisted shorteners are contacted, without cookies or a device location. It rejects loops, credentials, nonstandard ports, cross-provider redirects and arbitrary targets. The final page is never fetched. Responses are private and non-cacheable. No route database is created. As with ordinary planning, geocoding and routing may send place names and coordinates to the configured providers.

The link parser treats a localized current-location source and Apple’s `source-place-id=my-location` as GPS requests. Repeated `waypoint` fields keep their order even when they follow the destination. Incoming journeys clear any pending map picker or earlier planner request. When opening external directions Velunivo sends selected intermediate coordinates as repeated Apple waypoints or a Google waypoints list. The receiving provider can impose its own limit.

Regression coverage lives in `tests/shared-maps.test.ts` and `tests/map-share-target.test.mjs`. Physical checks include sharing a dropped pin, a short link, and a multi-stop link to a cold and warm app, checking the chosen route type and testing fallback after re-signing.

## Satellite and 3D

The globe switches between hybrid imagery and the street map. Use the cube for 3D, including while imagery is on. The perspective control remains independent of the map type. The saved preferences are `navigation.satellite` (off for existing installations) and `navigation.tilted`. The app uses the same tablet sidebar, bottom accessory or ride controls as the other map tools. Shared views, analysis, memories, location pickers and Scratch Map have a compact control. Noninteractive library thumbnails have no separate actions. Area downloads stay top-down for accurate bounds. Viewing imagery does not add it to offline downloads.

- Tilted satellite maps narrow both the route and its outline on MapKit Flyover and MapLibre terrain, including alternatives and recorded tracks. Returning to 2D or the street map restores the normal stroke. The geographic path stays the same.
- Online iOS maps use MapKit hybrid imagery and Hybrid Flyover in 3D. Photographic building detail varies by region. This uses the bundled React Native Maps 1.27.2 map types.
- Android and maps backed by MapLibre retain their vector base and apply the imagery below labels and building extrusions on the default Liberty style. 3D uses a pitched camera and the buildings available in the selected style. Custom downloaded styles can have less detail. The street map remains underneath if imagery tiles cannot load.
- Web uses the same imagery. Tilting it enables [Mapzen terrain](https://registry.opendata.aws/terrain-tiles/) with [source credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Switching off the imagery removes these additional tile sources without resetting the route.
- The MapLibre overlay requests online [Sentinel-2 cloudless](https://cloudless.eox.at/) by [EOX IT Services GmbH](https://eox.at/) (Contains modified Copernicus Sentinel data 2016), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The year matters for licensing. This imagery has lower street detail than Apple's and is not current traffic or road information. It is rendered with partial transparency under the route. Imagery and terrain hosts can infer the visible area and IP address from tile requests. They receive no ride history or Velunivo session.
- The presentation policy is in `src/core/mapDisplay.ts`, with native and web implementations in `src/components/RideMap*`, `OfflineRideMap.tsx` and `src/services/webImagery.ts`. Layer and preference tests are in `tests/map-display.test.ts`.

On the web, the credits disclosure opens on demand. In the Liberty style, flat imagery hides opaque vector rooftops and tilted imagery uses translucent buildings. Returning to the street map restores the original style. If an intermediate stop cannot be connected by one of the requested vehicle modes, the planner lists the available alternative and explains the failed leg under expanded ride controls. Move the stop to a connected road to retry.

## iPhone text entry

The iPhone and iPad navigation stack keeps its full height while typing. The editable screen's own scroll view uses React Native's keyboard insets to reveal the active field. Apply `phoneForm` from `src/components/KeyboardPage.tsx` to the main vertical form scroller only. A second inset on a nested list or the whole navigator would shift the tab bar and obscure content.

On Explore and the recording setup screen, `usePanelKeyboard` temporarily grows the open sheet towards the safe top edge. It uses the current scene height, including after rotation, and restores normal sizing on dismissal. The route planner fits above the actual keyboard frame, including after rotation, then scrolls its focused stop into view. The same form logic covers iPhone and iPad so a docked tablet keyboard cannot lift the tab navigator. Other forms keep their individual scroll insets. The offline map name scrolls independently of its selection square. Android and web retain their previous keyboard boundary.

## Map and ETA update costs

`src/core/eta.ts` keeps a cumulative time curve for each immutable route. A new geometry, provider details object or effective cruising speed replaces the curve. Subsequent queries binary-search distance, interpolate the unfinished segment and apply current maneuver delays. The model still respects surface, speed and road-class limits. Geometry and detail arrays must be replaced on edits, as for the existing route-length cache. Run `node --import tsx scripts/benchmark-navigation.ts 22bfcad` to compare repeated fixes against the former per-segment calculation. This measures JavaScript calculation time, independent of GPU or device frame rates.

The map uses the same local `last-map-position-v1` viewport hint. Only local Explore and recording fixes refresh it. Playback, shared riders and previews never set a future launch location. An in-flight storage read cannot supersede a newer fix. The web camera uses the first followed fix while tiles load and respects manual browsing. The hint is never used as a sensor measurement.

`src/services/webRoutes.ts` tracks application-owned layers separately for each map. Only changed sources receive geometry. Candidate changes retain route order above transit and traffic. MapKit and MapLibre Native continue to rotate the actual navigation image natively. The still-location diamond has a fixed angle and needs no camera polling. Transit requests start after the first real viewport, and maps without an active rail query have no retry interval. Static markers have no polling timer. Live markers schedule just their two freshness boundaries.

### Camera updates when stationary

The shared camera in MapKit, MapLibre Native and the browser follows live input without polling for changes. `cameraSchedule` keeps at most one wakeup for the latest pending target. The original turn and movement thresholds, one-second transition window and 2.5-second small-drift interval are unchanged. Replacing pending input preserves its deadline relative to the last transition. A return to the same position, manual panning, losing focus or backgrounding cancels the pending work. Foreground focus issues a fresh target. The recording camera continues to handle compass updates immediately and uses a separate position anchor. Only the screen's camera is suspended. GPS recording, Bluetooth and background ride services run on their own schedules.

### Map colors

The default Liberty map and its Library previews use a dark street palette with the dark appearance. The palette replaces only the paint colors of recognized base layers. It preserves geometry, route and transit overlays, label rules, attribution, satellite imagery, 3D buildings and custom styles. MapKit retains the system appearance. In a browser the loader applies colors before the first frame and keeps the original expressions so the map can change appearance in place. On Android the app shares one style download for the dark palette. If it times out or has an unexpected format the map falls back to the configured URL. Existing offline packs continue to use their installed style. A provider change that renames layers needs a visual review of those layers and a style validation pass.

### Public map lookups

Velunivo identifies requests from its native client by application name, version and public project URL. Web browsers keep their own identification. No installation, account or vehicle ID is added. Searches and elevation lookups use separate queues per public service. The ordinary one-second spacing and five-minute, 100-entry memory cache still apply. The queue checks the cache again before a queued duplicate goes to the network. Editing or leaving a point cancels its pending autocomplete requests.

The address fallback still tries downloaded places on provider failure. A busy service, an invalid query and unavailable search use localizable messages. Unexpected HTML is never shown or logged. Public search is intended for occasional use. A dedicated provider should use the existing configured routing endpoint. Verify this path with `tests/public-maps.test.ts` and an Android build by selecting a real public place, a downloaded match offline and an address on a simulated slow connection.

### Android location providers

The foreground preview, manual navigation, ride recording, map pickers, route origin and one-off parking requests share the same position adapter. Android first checks Google Play services availability, using the existing Expo provider wherever possible. If it is unavailable or rejects starting, `modules/velunivo-ride-wake/android` can subscribe to Android's LocationManager using the existing foreground grant. A coarse grant remains coarse. Expo on Apple platforms and the browser watch remain unchanged.

This is a foreground fallback. It removes listeners on pause and on teardown, retains only active subscriptions for resume, and withdraws a one-off request on timeout. A device without the Expo background provider skips the extra background permission flow. Keep the application visible for tracking in this mode. This module never starts an invisible background service. It changes no Bluetooth or automatic locking policy.

Location boundaries and verification (UADS §43). The module does not ask for permissions, store data or make network requests. Validate timestamps and accuracy, preserve mocked flags, and represent missing altitude, bearing and speed with null. The existing parking filter rejects mocked or imprecise fixes. Test denial and approximate access, simulated GPS on a device with no Play services, foreground resumption, disabled GPS, a provider exception and subscription cleanup. Do not equate emulator fixes with road or trusted-parking tests.

### Web location and satellite streets

When a route needs a new origin, the web adapter requests high accuracy with no cached age allowance. It checks the original sensor timestamp against the same 15-second freshness window as the planner. A rejected or stale reading leaves the manual start picker available.

The visible web app asks the browser for a position directly. Permission remains with the browser even when WebKit has no usable Permissions API. A watch is primary. A quiet watch gets a bounded one-off request after four seconds and is renewed after twenty seconds without a current watch fix. Hidden pages stop watching, and returning from the page cache starts a new subscription. Timestamp, bounds and accuracy checks reject invalid, duplicate, stale and out-of-order results. A transient failure does not invalidate a still-recent position. A permission denial ends the subscription until the user retries. This does not enable tracking in a suspended web app. No new location storage or recipients are introduced.

The satellite layer uses the existing EOX imagery. OpenMapTiles road edges and high-contrast place labels remain readable beyond the image's native zoom. The vector overlays are cartography, not additional detail in the satellite photography. Switching out restores the previous map style. Check both pitch modes, attribution, route overlays, denied location and back-forward cache recovery with the web location and map display tests.

### Optimize stops

Add two to twelve intermediate stops in **Where to?**, choose **Optimize stops**, then **Bicycle** or **Car**. Velunivo changes the intermediate order only on an estimated improvement. The start and final destination stay fixed, including a current-position endpoint or round trip. Undo restores the previous stops. The ordinary route button still plans both candidates and checks road data. A newly optimized trip initially selects the chosen mode if available.

The action sends one batched matrix request, never one per ordering. The existing public client has a five-minute in-memory result cache. It sends coordinates, vehicle speed limits and routing preferences to the same Valhalla host already used for directions. A configured routing server receives a bounded POST to `/stop-matrix` instead, with no silent public fallback. That adapter uses the existing provider queue, budget, request limits and configured Valhalla provider. Installations with public providers disabled must explicitly configure Valhalla to use it. It does not forward stop names, profile identifiers or arbitrary upstream parameters. Treat these coordinates as private trip data.

The directed time matrix omits departures from the destination and arrivals at the origin. `src/core/stopOrder.ts` finds the exact fastest order for that matrix using a bounded subset search. No live traffic, dwell time or guaranteed arrival time is implied. Null times are unreachable directions, never zero. Invalid responses, offline operation, stale requests and failures leave the manual order intact. Edits and navigation away cancel the pending comparison. Final street routing can differ from these estimates.

### On-device street routing

A map image cannot supply directions. Download the **road network** for the relevant area, then turn on **Settings → Maps & downloads → Prefer downloaded road networks** to try local streets before the hosted service. The existing network fallback remains available. The normal online-first mode also tries a matching download after provider failure. Coverage, turn restrictions and travel mode can make a route unavailable. Stop optimization requires an online time matrix, while manual ordering works offline.

The decoded region cache in `src/services/offlineRouting.ts` holds one validated download. Its per-mode graph is reusable during a multi-leg search. The graph expires five seconds after last use or when switching area or changing downloads. Costs, endpoints, profile limits, restrictions and directions are recalculated per leg. Only the graph for that same mode is reusable. The nearest-node scan skips latitude differences over 0.0007 degrees, outside the existing 75 m limit. Routing and local address lookup bypass display-name geocoding. The download and backup formats and provider preference have not changed.
