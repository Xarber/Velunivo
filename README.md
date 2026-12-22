<p align="center">
  <img src="docs/brand/banner.png" alt="Velunivo — Your route. Your riding speed. Navigation for e-scooters and e-bikes." width="100%" />
</p>

<p align="center">
  <a href="https://github.com/Xarber/Velunivo/actions/workflows/check.yml"><img src="https://github.com/Xarber/Velunivo/actions/workflows/check.yml/badge.svg" alt="Source verification" /></a>
  <a href="https://github.com/Xarber/Velunivo/actions/workflows/release.yml"><img src="https://github.com/Xarber/Velunivo/actions/workflows/release.yml/badge.svg" alt="Native build and release" /></a>
  <a href="https://github.com/Xarber/Velunivo/releases"><img src="https://img.shields.io/github/v/release/Xarber/Velunivo?filter=v*&color=007F6D" alt="Latest app release" /></a>
</p>

# Velunivo

Ride-only exploration, optional routes through new areas, personal-vehicle maintenance reminders and profile ride statistics are available in **2.0**. The scratch map collects only during real navigation/recording, is hidden by default, and can be viewed, recovered or reset in Settings. Native Settings checks GitHub for newer builds. [2.0 feature guide and validation](docs/EXPLORATION_2.0.md).


**Your route. Your riding speed.**

An iOS-first navigator and route planner for e-scooters and e-bikes. Compare bicycle and car-road candidates, estimate travel time for the vehicle you actually ride, and plan on a fullscreen map with floating controls. Built with Expo and React Native for iPhone, iPad, Android and web.

[Download releases](https://github.com/Xarber/Velunivo/releases) · [Add to Obtainium](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22app.velunivo.mobile%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2FXarber%2FVelunivo%22%2C%22author%22%3A%22Xarber%22%2C%22name%22%3A%22Velunivo%22%7D) · [Setup guide](docs/SETUP.md) · [Build and signing guide](docs/RELEASES.md) · [Verification](docs/VERIFICATION.md) · [Brand assets](docs/BRANDING.md)

## Built around your ride

| Feature | What it does |
| --- | --- |
| Bicycle + car-road choices | Real provider routes with maneuver instructions, road exclusions and mapped speed-limit checks. No-key Photon/Valhalla services are available by default. |
| Your vehicle, your ETA | Saved e-scooter/e-bike profiles with speed capability, a separate riding cap, range, icons and custom photos. Practical ETA, arrival clock, time and distance remaining. |
| Clear guidance | Foreground GPS, spoken instructions, a forward-facing navigation arrow, optional 50° perspective and a temporary full-route overview. |
| Phone to desktop | Apple MapKit on iPhone/iPad; key-free OpenFreeMap/MapLibre on Android/web. Expandable phone controls and floating tablet/desktop panels. |
| Planning + GPX | Address and map selection, ordered intermediate stops, scheduling, optional automatic rerouting and GPX import/export. |
| Offline roads + library | Save routes and rides. Download regional OSM road networks for local planning/rerouting, separately from native licensed map imagery. |
| Global preferences | Km/miles, mph/km/h, compass and tilted-view settings shared across the app. |

**Scheduled ETAs exclude traffic conditions and traffic simulation.** An optional current traffic overlay does not change the ETA. Battery use is an estimate based on range, speed and available elevation; Bluetooth battery percentage is a separate actual reading.

## Get the app

[GitHub Releases](https://github.com/Xarber/Velunivo/releases) contains the APK, unsigned iPhone IPA, Apple Silicon Simulator `.app.zip`, web archive, checksums and release notes for successful builds. An iPhone IPA needs signing with your own account or an appropriate sideloading tool. A Simulator app is not an iPhone IPA.

<a href="https://altdirect.app/?url=https%3A%2F%2Fgithub.com%2FXarber%2FVelunivo%2Freleases%2Fdownload%2F1.0%2Fapps.json"><img src="public/pwa/alt-source.png" height="55" alt="Add Velunivo’s source via AltDirect"></a> <a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22app.velunivo.mobile%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2FXarber%2FVelunivo%22%2C%22author%22%3A%22Xarber%22%2C%22name%22%3A%22Velunivo%22%7D"><img src="public/pwa/obtainium.png" height="55" alt="Add Velunivo to Obtainium"></a>

Choose your installed sideloading app on AltDirect, or copy the source URL below. The link opens the chooser without automatically launching an app.

**AltStore Classic / SideStore source:**

```text
https://github.com/Xarber/Velunivo/releases/download/1.0/apps.json
```

The special **1.0** release hosts the mutable source feed and app icon. Actual app versions use `v`-prefixed tags. Builds run on GitHub using Xcode beta and the latest stable Android SDK available to SDK Manager, without EAS. Native app branding changes require a new binary. Push `testing` for a prerelease or `main` for a stable release; `development` has no push workflows. Successful stable builds automatically refresh AltSource and native screenshot galleries. See the [branch pipeline](docs/WORKFLOW_BRANCHES.md).

[velunivo.xcenter.it](https://velunivo.xcenter.it/) welcomes first-time web visitors. Open the web app once to skip that introduction on later visits; tap the web logo to see it again. Native apps open directly.

## Run the web planner

Requires Node 22.13+ (Node 24 recommended) and npm.

```sh
git clone https://github.com/Xarber/Velunivo.git
cd Velunivo
npm ci
npm run web
```

Address search and routing work through public Photon/Valhalla services when no routing URL is set. They have fair-use limits and no production service guarantee. Use the optional server or self-hosted/contracted providers for deployment; see [configuration and privacy details](docs/SETUP.md#configure-addresses-routing-and-traffic).

For a production export and local preview on port 8082, run `npm run web:preview`. Native development requires a development build and installed platform tools; Expo Go cannot run this project. [Full setup](docs/SETUP.md).

## Current boundaries

Velunivo is an MVP. A user reported a successful 8 km physical-device ride on an earlier build. Version 0.1.13 adds learned ETAs, reorganized Library screens, native audio-session cleanup and Live Activities; those native changes and offline pack downloads still need physical-device testing. Scooter access cannot be certified from bicycle/car access or incomplete OpenStreetMap data; inspect signs and local rules. Unknown street limits remain unknown. New vehicle profiles start at a generic 25 km/h capability; configure your actual capability and local riding cap.

Optional automatic rerouting, multi-stop planning and local offline route calculation inside downloaded OpenStreetMap regions are implemented. Energy estimates use configured/learned range, speed and available elevation; weather is not modeled. Map imagery downloads are separate from the road network. See [1.0 implementation and limitations](docs/V1_IMPLEMENTATION.md). Imported geometry-only GPX tracks have no invented turn instructions. [Test evidence and remaining work](docs/VERIFICATION.md).

## Development

```sh
npm run lint
npm run typecheck
npm test
npm run brand:generate  # Rebuild raster assets from the shared vector design
```

[Architecture](docs/ARCHITECTURE.md) · [Work log](docs/WORKLOG.md) · [Contributing](CONTRIBUTING.md) · [Privacy](PRIVACY.md)

Maps and route data retain their providers’ attribution and terms. Original brand geometry and editable SVG exports are included; see [branding](docs/BRANDING.md).

If no usable bicycle or car-road route is returned, Velunivo offers Apple Maps or Google Maps with your selected start and destination. Choose cycling or driving and confirm after three seconds. The other app computes its own route and ETA; your Velunivo vehicle settings are not transferred. Valid routes with unavailable road verification remain available after an explicit warning, with unknown speed limits rather than guessed signs.

### Ride history and garage

Global voice, motion and recording preferences live in Settings. Ride controls offer Loud, Quiet or Off directions. Recorded GPS rides stay locally in Library with map previews, endpoints, GPX and sensor-data exports; insights appear after three completed rides. Vehicles has a garage list with separate edit menus and retained photo galleries, including a permanent Sharing E-Scooter preset with 25 km/h hardware and 20 km/h riding limits, which can be hidden in Settings. GPX import is in Library; Where to owns address search, map selection, swapping, scheduling and the compact ride vehicle chooser. See [setup details](docs/SETUP.md#ride-recording-voice-and-revised-screens-0112).

### Learned ETA, places and navigation (0.1.13)

After three qualifying completed rides with the same vehicle and limits, route estimates can use its observed pace, including stops. Saved Places, Saved Routes and Recorded Rides have separate Library menus. Start again plans alternatives between the recorded endpoints without starting navigation. Normal sharing exports GPX; tap the app version at the bottom of Settings to reveal Developer Mode, then open Developer Options for JSON export, ride/telemetry simulation and Live Activity diagnostics.

Turn cards use readable metre/kilometre or feet/mile distances; swipe down on the active turn banner to browse upcoming directions. Native iOS builds include audio-session cleanup and optional Live Activities/Dynamic Island guidance. Live Activities need a registered widget extension and may be unavailable in LiveContainer. Transit labels/rail overlays and optional current traffic are map previews, not public transport routing or traffic-based ETA. See [0.1.13 setup](docs/SETUP.md#learned-eta-places-and-native-features-0113).

## Install on the web and navigate in the background

The web release includes an installable PWA with Velunivo Home Screen icons, install screenshots, app shortcuts and sharing metadata. Open Settings → Install Velunivo. Safari uses Share → Add to Home Screen on iPhone/iPad, or File → Add to Dock on Mac. Serve the exported site over HTTPS at the domain root; see [setup](docs/SETUP.md#installable-web-app-pwa). Web GPS needs the page open; cached app assets alone do not include roads or map tiles. Explicit road-network downloads provide local routing within their coverage; web map imagery remains online.

Native active rides can continue GPS guidance, recording and registered iOS Live Activity updates with background location permission. The OS controls update delivery; force-quitting ends updates. Motion/compass samples may pause when locked. Saved Places can be renamed using the pencil button. These native changes require the 0.1.14 build and physical-device verification.

### Record a trip without a destination

Open **Library → Recorded Rides → Record trip**, select your vehicle and start recording. The same action is in expanded **Your ride** before selecting a destination. The map dashboard displays speed, trip time, distance, average/top speed, GPS accuracy and range-based battery estimates, without turns or ETA. Explicit recording works independently of the automatic Record Rides preference. Finish & save returns the trip to Library for GPX export and insights. Keep the web page open; native background recording needs Always location permission and the global background-navigation setting.

Road limits are optional online OpenStreetMap lookups; your recording position is sent to Overpass at most once every 30 seconds. Missing/ambiguous data shows **Limit unknown** and never prevents recording. Your vehicle riding limit is displayed separately. Follow posted signs.

Developer tools are hidden: tap the Settings version three times in under three seconds, enable Developer Mode, then open **Developer Options** for ride simulation, vehicle telemetry simulation, recorded JSON exports, Live Activity tests and confirmed data reset. All debug action controls are in this submenu.

### Bluetooth vehicle telemetry (0.1.23)

**Vehicles → select vehicle → Add Bluetooth Pairing** connects supported vehicles through a universal telemetry plugin bridge. [Xiaomi controls](docs/features-m365-controls.md) include lock and unlock with fresh speed checks and verified readback. A compatible Pro 2 on SHFW 3.12.4 also offers profiles, lights and wheel calibration. The initial Xiaomi M365-family plugin implements compatible legacy UART and first-generation Pro 2 encrypted telemetry; FE95 Mi registration/login is also implemented. Fresh vehicle speed can replace GPS speed, and actual battery appears below the road-limit indicator. Recordings retain optional telemetry and use reliable automatic battery usage before the existing manual prompt. **Settings → Bluetooth** separates display preferences from trip collection.

Native Bluetooth needs a fresh iOS/Android build and is unavailable in Expo Go. Web Bluetooth uses the same telemetry protocol in Bluefy on iPhone/iPad and supported Android/desktop browsers over HTTPS; Firefox, Safari and Safari-installed PWAs cannot connect. A clearly labelled developer simulator is included. **Read-only Pro 2 pairing and telemetry were verified in Chrome. This release’s UI/reconnection changes still need native device testing; Bluefy remains unverified.** See the [plugin contract, compatibility and test requirements](docs/BLUETOOTH.md).

Live trip sharing and route links: during real navigation, expand Your ride → Share trip → confirm to generate a private 20-character session link. Recipients see the full route, rider location and ETA/remaining distance/time, with no speed, battery or vehicle telemetry. Route-link sharing opens the same endpoints in the recipient’s own planner. The repo includes a single-process web app + self-hosted PeerServer (`npm run serve:web`); official native builds use velunivo.xcenter.it and forks configure `SHARE_ORIGIN` in GitHub variables. See [hosting, deep links, privacy and native limitations](docs/SHARING.md).

### Ride replay and connection updates (0.1.29)

Recorded rides have a Replay action for their saved position, compass, motion and optional vehicle telemetry. Playback is historical and never records another ride or starts live sharing. Normal rides need 100 m of filtered total movement to save; a destination less than 100 m from the start has a hard 15 m minimum. Discarded rides show a notice and never ask for battery usage.

Denied GPS permission shows a warning and closes navigation when acknowledged, without saving a failed start. Explore has a gray recording shortcut before choosing a destination. Floating ride controls fit their contents, with bounded scrolling for longer menus. Long explanations live behind info buttons.

Browser pairing keeps its verified connection without a second confirmation. Paired vehicle pages reconnect automatically and show Connect, Replace and Forget only while disconnected. Last valid readings remain visible and turn orange after one minute; live speed and analytics still require fresh readings. Live sharing shows a viewer count with a one-minute grace period after the last progress update sent to each viewer.

Library now previews up to three Saved Places, Saved Routes and Recorded Rides in a single horizontal row per category, with existing Go here/Open/Replay actions. Full-category buttons remain available. Downloaded Maps is unchanged; preview tiles expose no edit/delete controls.

**Languages:** Settings → General → App language offers System (default), English, Italian, Spanish, French, German and Portuguese. New routes request directions in that language. Settings → Navigation & audio offers installed speech voices and a test button; Automatic uses the system default unless an explicitly higher-quality installed voice is available. Siri voices depend on OS exposure. See [localization and speech requirements](docs/LOCALIZATION.md).

Device backup and account-free transfers are available in Settings → General → Data transfer. See [portable data and transfer details](docs/DATA_TRANSFER.md) for consent, stable-ID merging, server configuration and device-testing limits. General also replays the welcome tour and opens the concise release changelog.

### Group riding (1.0.8)

Share the same route and rider locations with up to eight participants. Optional audio-only calls include microphone and incoming-audio mute controls; recording groups save only your own path. Voice remains off until enabled, and the system End Call action disables the saved voice preference. Native calls require a new build and physical-device validation. See [Group riding and validation](docs/GROUP-RIDING.md).

Group routes are selected automatically on joining. Version 1.0.9 uses native WebRTC for mobile peer connections. Optional map-pin video is available under Settings → Profile & Group Riding and requires mutual opt-in; capture targets 96×96 at 6 fps. Physical-device video rendering and native recovery still need validation.

### Exploration and trusted devices

Daily discovery goals, nearby-area challenges and additional achievements unlock cosmetic accent themes; navigation features stay available to everyone. Frequent rides appear near their usual starting location after at least three qualifying trips. Map pickers open around your current location without interrupting a map gesture.

Group leaders can lock invitations or approve new participants. Existing members can reconnect while a group is locked. Optional native local notifications and Live Activity request indicators help you notice regroup and admission requests.

Private device pairing supports up to five devices. Paired devices introduce each other, synchronize original edit dates and deletions, and deliver offline unpair requests when the other device reconnects. See [2.4.0 implementation and validation](docs/UPDATE_2.4.0.md) for migration, testing and native-build requirements.

## License and project documentation

Original Velunivo code is [AGPL-3.0-only](LICENSE). Third-party components retain their licenses; see [licensing and attribution](docs/LICENSING.md). Start with the [documentation index](docs/INDEX.md) for architecture, development, privacy and release procedures.
