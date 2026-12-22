# Pro 2: priority implementation handoff

The owner wants another agent to implement **per-profile speed limits, profile switching, and turning the front and rear lights on**. Other SHFW features may wait. This is a prioritized handoff, not a claim that those features are production-ready. Research is limited to the owner's Xiaomi Pro 2 with SHFW 3.12.4. Use an independently written implementation and the existing Velunivo transport; do not copy SHUT implementation or flash firmware. Recheck capability, firmware and current scooter state before any write.

## Evidence and safety boundaries

The latest completed restoration survey, private `velunivo-pro2-inspection-1797932275871.json`, matched all 256 configuration-word entries of the 22 December baseline `velunivo-pro2-inspection-1797929548310.json`: 26/26 configuration blocks and 5/5 battery responses, one retry, no failures. The probe read Profile 3 and Sports; physical dashboard and riding behavior were not checked in that final survey. The user's deliberately enabled **Disable charging mode** was preserved. These are historical observations, not current state. Capture a fresh baseline before further device writes. Do not edit the existing private baseline files. Raw captures and credentials are not committed.

The owner prohibits changing Hall-sensor settings and setting motor start speed below 2 km/h. Preserve all unrelated packed bits and bytes. Use fresh reads, validate device identity and supported version, serialize operations, verify response opcode/address/length, and read back every write. Writes repeatedly timed out waiting for acknowledgements even when independent reads confirmed the requested value; timeouts or stale UI output are not proof of success. Handle disconnects, cancellation, concurrent edits and recovery explicitly. Do not offer unsupported devices an unverified write path. Real-world validation requires the owner's stationary scooter and, when needed, physical observation.

## 1. Speed limits for each profile

The observed SHFW profile base word addresses for Profiles 1, 2 and 3 are 1, 60 and 119. Relative word offsets 16, 17 and 18 correspond to Sports, Drive and Eco respectively. The **low byte** holds the observed speed limit in km/h; the high byte is a separate smoothing setting and must be preserved through a fresh read-modify-write. Absolute addresses:

| Profile | Sports | Drive | Eco |
| --- | ---: | ---: | ---: |
| 1 | 17 / `0x11` | 18 / `0x12` | 19 / `0x13` |
| 2 | 76 / `0x4c` | 77 / `0x4d` | 78 / `0x4e` |
| 3 | 135 / `0x87` | 136 / `0x88` | 137 / `0x89` |

The research ledger reports individual low-byte trials across all nine profile/mode combinations and restoration readbacks for all nine, including recovery of an interrupted Profile 3 Eco trial; see [active queue](../../ACTIVE_TASKS.md) and [mapping ledger](../../PRO2_MAPPING_LEDGER.json). Earlier SHUT editor comparisons also correlated the displayed values. This establishes selected stored values on this firmware, not the complete allowed range, persistence after reboot, or a measured speed cap under riding conditions. Validate inputs against verified firmware-specific limits; do not manufacture a range or assume changing the inactive profile changes the current riding mode. Check actual display/readback on supported targets and preserve the high byte.

## 2. Profile selection

SHFW word 178 (`0xb2`) was observed as the selected profile, with values 1, 2 and 3. The independent probe wrote/read/restored 3→2→3. Physical owner-observed trigger sequences and separate profile reads corroborated selection. Switching profiles can change the dashboard riding mode according to the **destination profile's entry-mode setting**; don't silently change that setting or claim selecting a profile preserves the current mode. UI must present actual readback and handle disconnection or unexpected state.

Direct ordinary controller register `0x75` reads changed when written but **the owner observed no dashboard mode change during a five-second test**. Don't advertise that write as a working riding-mode switch. A profile-entry workaround was physically observed in specific experiments, but temporarily modifies other settings and does not have verified interruption recovery. It is not a suitable substitute for a direct mode control without further work.

## 3. Turn on both lights

The observed SHFW per-profile **Always on headlight** flag is bit 2 (`0x0004`) at profile-relative word 21: absolute words 22 (`0x16`), 81 (`0x51`) and 140 (`0x8c`). Each profile's flag was written/read/restored; when the active Profile 3 flag was enabled, the owner observed both front and rear lights turn on. Clearing it returned the stored option to off, but **did not turn the lights off**. The owner turned them off with the scooter's power button. Bluetooth lamp illumination state and independent front/rear control are not established.

The requested action is to enable this flag briefly for the currently active profile, then restore its original value so the physical button can be used again. The exact pulse duration, reliability across firmware, and interruption recovery remain unverified; a one-second pulse is a requested hypothesis, not a tested guarantee. If the flag was already on, preserve that preference. Re-read the active profile and word immediately before acting, preserve neighboring bits, verify each write and protect against profile changes during the operation. Define and test recovery for disconnect between enable and restore. Clearly tell the user that Velunivo cannot verify the lamps are illuminated or turn them off via the tested BLE method. Do not equate ordinary register `0x7d` with an independently verified light control.

Future ride/time-based automation was requested but no schedule was specified and the pulse workflow is not yet verified end-to-end. Treat automatic triggering as a later item unless the owner explicitly includes it in the implementation batch.

## Other findings and deferred verification

- Full profile/global setting semantics, ranges, selectors, profile replication and reboot persistence remain incomplete. Research-only decoder and mapping ledger describe candidates, not a complete supported API.
- Profile 2 throttle curve words `0x44`–`0x47`, written as 500/1000/1500/2000, displayed in SHUT Advanced as 5.00/10.00/15.00/20.00 A. Selected raw curve values in all profiles were changed and restored. This is display/storage evidence, not proof of full range or physical throttle behavior. Eco/Drive SHUT display comparison was skipped after SHUT timed out; its temporary changes were fully restored.
- SHUT's combined DPC/Speed-based editor sequence twice left Profile 2 shared flags word `0x51` at `0x00e2` instead of `0x03e2`, clearing two neighboring candidate cruise flags. Both times the probe restored the original word and a full comparison matched baseline. The exact responsible UI transition has not been isolated. Never emulate a multi-field write without preserving neighboring values.
- Battery diagnostics were read in the probe, including charge state, pack, temperatures, ten cell groups and usage. SHUT displayed internally inconsistent summary versus individual cell voltages; do not treat its summary as battery-health evidence. Candidate battery date/health/balancing fields need independent verification.
- Direct riding-mode control, light-off and light-state feedback, other gesture and enum values, further global/BMS settings, rename/device actions, charging behavior, scheduled lighting, update metadata and interruption/reconnect behavior remain outstanding. Firmware flashing is excluded.
- The owner opens SHUT themselves. When switching between SHUT and the probe, the owner requested clearing the outgoing tool's saved pairing keys. Do not attempt to extract or share cryptographic pairing material. The last local-probe key was cleared when switching away.

## Read next

- [Full write research report](../../reports/PRO2_BLE_WRITE_RESEARCH_2026-12-21.md), [settings coverage](../../PRO2_SETTINGS_COVERAGE.md), [mapping ledger](../../PRO2_MAPPING_LEDGER.json), [active queue and chronological evidence](../../ACTIVE_TASKS.md).
- Independent research files: `scripts/m365-inspection/protocol.ts`, `settingsWrites.ts`, `observedConfig.ts`; current candidate catalog: `src/bluetooth/plugins/pro2ShfwLayout.ts`. Inspect current production source and tests before design. Research helpers and stored-value results do not prove a production feature exists.
- Owner-supplied Gemini material in [telemetry requirements](../../PRO2_TELEMETRY_REQUIREMENTS.md) is unverified and must not override physical evidence.

Implementation, actual native and web verification, safe rollback, device-specific physical tests and any authorized release/deployment must be handled by the implementing agent under the current user instructions. The research branch itself has not deployed this work.

## Later speed-limit restoration evidence

A later stationary follow-up independently read the baseline, changed and read each of the nine profile/mode speed-limit low bytes, then restored and reread each original. Profile 1 Eco needed an additional restoration write before it read back correctly. The final full survey returned 26/26 configuration blocks and 5/5 battery groups with zero retries and zero differences from the fresh 256-word baseline. The controller read Profile 3 and Drive before and after; physical dashboard and riding behavior were not observed. Private baseline and final snapshots are `velunivo-pro2-inspection-1797933308459.json` and `velunivo-pro2-inspection-1797933428969.json` in the owner’s iCloud Downloads. This strengthens selected-value write evidence only; it does not establish all valid ranges or physical speed limiting.
