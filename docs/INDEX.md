# Velunivo documentation index

Start with [AGENTS.md](../AGENTS.md) and the [universal standards](standards/UNIVERSAL_APPLICATION_STANDARDS.md). The [adoption report](reports/STANDARDS_ADOPTION.md) records gaps and verification limits.

- [Everyday controls, motion, and accessibility](features/INTERFACE.md).
- [Ride weather](features/RIDE_WEATHER.md) covers the optional Explore forecast, provider terms and local consent.
- Architecture: [system overview](ARCHITECTURE.md), [telemetry](TELEMETRY_EXPANSION.md), [plugins](PLUGINS.md).
- Data and privacy: [transfer](DATA_TRANSFER.md), [pairing/backups](PAIRING-AND-BACKUPS.md), [group riding](GROUP-RIDING.md), [debug logs](RUNTIME_LOGS_2.7.2.md).
- Development: [setup](SETUP.md), [contributing](../CONTRIBUTING.md), [verification](VERIFICATION.md), [simulator evidence](SIMULATOR_TESTING_2.7.4.md).
- Releases: [build/distribution](RELEASES.md), [existing branches](WORKFLOW_BRANCHES.md), [hosted web deployment](WEB_DEPLOYMENT_2.1.1.md), [Android distribution](ANDROID-DISTRIBUTION.md), [history](CHANGELOG_HISTORY.md).
- Governance: [licensing](LICENSING.md), [security policy](../SECURITY.md), [conduct](../CODE_OF_CONDUCT.md).

Some older documents describe historical snapshots, not current guarantees. The architecture overview is explicitly marked historical where applicable; consult current feature documents and source before implementation.

- [Map links, route import and map presentation](features/MAPS.md).
- Current automatic recording: [Bluetooth detection and iOS wake behavior](features-automatic-bluetooth-recording.md), [2.7.5 validation scope](reports/VALIDATION_2.7.5.md).

- Scooter controls: [M365 controls and physical validation plan](features-m365-controls.md), [validation scope](reports/VALIDATION_SCOOTER_CONTROLS.md).

- Physical scooter inspection: [4 November evidence and unresolved protocol mappings](reports/M365_PHYSICAL_INSPECTION_2026-11-04.md).
- Independent scooter research: [local read-only diagnostic tool and candidate-register evidence](M365_INSPECTION.md), [owner-approved comparison runner](features/SCOOTER_BENCH.md).
- Independent SHFW responses: [5 November read-only investigation and validation scope](reports/M365_INDEPENDENT_PROTOCOL_2026-11-05.md).

- Developer feedback: [Ideas architecture and export/agent workflow](features/DEVELOPER_IDEAS.md), [repository collection](IDEAS.json).
- Controlled SHFW mappings: [all three light flags, shutdown timers, profile selection and independent restoration](reports/M365_READ_MAPPING_2026-11-05.md).

- Current UADS adoption: [section 36 scope, implementation and validation](reports/UADS_36_2026-11-07.md).
- Web home: [first visit, remembered app entry and web-only logo shortcut](features/WEB_ENTRY.md).
- Automatic ride UI and release controls: [2.8.6 causes, behavior, boundaries and evidence](reports/RIDE_RECOVERY_2.8.6.md).

- [Compact riding prompt 2.8.7 validation](reports/RIDING_PROMPT_2.8.7.md)

- [Riding prompt alignment 2.8.8 validation](reports/RIDING_PROMPT_2.8.8.md)

- [X-Center ID summary sync](features/ACCOUNT_SYNC.md) and [active development queue](ACTIVE_TASKS.md).
- [December Pro 2 inventory and diagnostic coverage](reports/PRO2_2026-12-20.md), [structural checks](UADS_REQUIREMENTS.md), [testing](TESTING.md), [device security](SECURITY.md).

- [Pro 2 local testing handoff and checkpoint](context/pro2/README.md)
- [Owner-supplied Pro 2 telemetry/control requirements and verified gap analysis](PRO2_TELEMETRY_REQUIREMENTS.md).

### Recording camera

In a real ride recording without an exploration route, `useRideHeading` and `CameraTracker.recording` respond directly to the live compass. Small position and heading dead zones reject jitter. Position follow and heading follow have independent anchors, so a turn need not wait for another GPS sample. GPS course still handles a missing or persistently misaligned compass. Interactive map browsing pauses automatic follow. Web asks for orientation access on the start gesture when necessary. Navigation and exploration keep their route-specific camera rules. See `tests/camera.test.ts` and `tests/free-heading.test.ts` for fixture coverage.

- [Large ride histories and launch measurements](reports/compliance/2.11.5.md), [GPS fallback and replay](reports/compliance/2.11.6.md) and [destination selection and ride summaries](reports/compliance/2.11.7.md) cover the December development builds and their verification limits.
- [2.10.1 validation](reports/compliance/2.10.1.md) covers protected unlocking, reconnect expiry, partial transfer receipts, local cleanup and shared multi-stop directions.
- [Maps sharing and satellite views](features/MAPS.md) covers the iOS share extension, Android share target, Maps URL parsing, and imagery providers. [2.10.0 candidate checks](reports/compliance/2.10.0.md) also covers reconnection, SHFW and ride upload recovery.
- [2.9.2 test candidate](reports/compliance/2.9.2.md) covers Airlock sensitivity, parking, vehicle status, speed and ride transfers. [2.9.1 verification](reports/compliance/2.9.1.md) records the previous builds and server recovery.
- [2.9.0 development and validation](reports/compliance/2.9.0.md) covers SHFW ride controls, proximity locking, vehicle status, recording direction, account merges, optional vehicle tracking and landing downloads. Refer to [the device safeguards](SECURITY.md) before testing real hardware.

### Displayed speed

In Settings, **Displayed speed** appears first in Bluetooth, Navigation and Recording & battery. Choose GPS or Dashboard, then turn on **Show both speeds side by side** to keep the selected source on the left. Missing readings show a dash in their own column. GPS alone never switches to Dashboard. The default single Dashboard view can fall back to labeled GPS. Expanded telemetry has its own switch. The dual layout also works offline, with a rental and in simulation. The dashboard column stays empty without an eligible reading. Explicitly hiding Speed in Telemetry visibility disables the dual switch. Presentation uses `src/core/rideSpeed.ts` in navigation, recording, recorded replay and recording updates. Estimates stay labeled on the map. Raw trip samples, wheel calibration and Bluetooth control checks do not use the display preference.

- [Launch, local state and first use](features/STARTUP.md) and [repeatable guest measurements](TESTING.md#startup-and-first-use).
