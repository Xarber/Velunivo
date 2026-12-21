# Independent M365 inspection tool

This local developer instrument uses existing Velunivo code to authenticate a Xiaomi FE95 session and read raw candidate SHFW blocks. It is separate from the installed application, excluded from its routes and release bundles, and does not enable any new production capability. It is not a restorable backup tool or an installable web product.

## Run and use

Run `node scripts/inspect-m365.mjs` from the repository, then open `http://127.0.0.1:9347/` in Chrome/Edge with Web Bluetooth. The server uses the installed esbuild 0.28.2; it installs no dependencies, compiles in memory and binds only to loopback. Stop it with Ctrl-C. The browser requires a real user action and its own device chooser. Safari, Firefox and iOS Simulator are not supported by this instrument.

Keep the physical scooter stationary and disconnect Utility and other scooter clients. Acknowledge the pairing notice before connecting. A new Xiaomi registration can replace another app's pairing; that app may require pairing again. Authentication uses the existing `authenticateMi` implementation, not Utility code. The browser may ask for a physical headlight-button approval. No credential, token, key or serial is included in the saved diagnostic snapshot. Following explicit owner authorization, Xiaomi pairing tokens are stored unencrypted in origin-scoped localStorage and can be removed with **Forget saved pairing**. Anyone able to use or inspect this browser profile can use the token. The scooter's registration itself is persistent and is not undone when the token is forgotten.

If physical approval fails, the probe disconnects. Toggle the headlight once while disconnected, then immediately use Connect scooter and select the same scooter again. Unlike the production bridge, this research tool does not automatically reconnect. Its error text explicitly distinguishes that manual flow from the shared authenticator's production retry guidance.

Read inspection verifies authenticated controller telemetry (`0x01`, `0xB4`, 16 bytes), requires speed 0–0.15 m/s and battery 0–100%, reads raw firmware bytes (`0x01`, `0x1A`, 2 bytes), then sends each candidate configuration read once. Individual configuration timeouts are recorded by block name; cancellation/disconnection stops subsequent requests. All request matching includes sender, command namespace, register and exact length. Authentication checks and replay rejection are supplied by the existing `MiUART`; fragments are handled by the existing `PacketStream` and requests by `VehicleRequestChannel`.

Save diagnostic snapshot downloads only the last completed result to the user's browser. Snapshot bytes may contain private configuration. Keep them outside Git. The server receives no snapshots, has no upload endpoint, permits only GET requests with its exact loopback Host header, and serves only two fixed paths. CSP prohibits external network connections, forms and embedding; responses are not cached. The page has a separate, explicitly acknowledged experimental one-shot SHFW UART box accepting manually supplied `0x31` read or `0x32` settings-write bytes; it has no retry and is not part of the production app. It can address unverified registers, so each request requires an independently supported mapping, pre/post full reads and rollback plan. No firmware transfer, generic BLE/GATT, profile editor or lock control is exposed. Known physical write checks and current limitations are recorded in the [December report](reports/PRO2_2026-12-20.md).

## Candidate reads and evidence

`scripts/m365-inspection/protocol.ts` contains the immutable inspection-read allowlist. These requests use Xiaomi body `20 31 <register> <length-low> 00` inside the existing authenticated `55 AB` transport. Replies must have `23 31 <register>` and exactly the requested data length. The explicitly experimental raw box is separate and accepts bounded user-entered SHFW `0x31`/`0x32` frames. `0x31` SHFW reads are distinct from ordinary `0x01` register reads; `0xB2` in one namespace must not be decoded using the other's semantics.

| Block | Register | Bytes | Status |
| --- | ---: | ---: | --- |
| activeProfile | 178 / `0xB2` | 2 | Published candidate; physical responses observed, see report |
| profile1Start / profile1Later | 1 / 17 | 32 each | Published candidates; physical responses observed |
| profile2Start / profile2Later | 60 / 76 | 32 each | Published candidates; physical responses observed |
| profile3Start / profile3Later | 119 / 135 | 32 each | Published candidates; physical responses observed |
| globalStart / globalLater / globalEnd | 178 / 194 / 210 | 32 each | Exploratory continuation reads; no setting decoder or write mapping established |

The original seven-read build was exercised by the user on a physical scooter. The [controlled follow-up](reports/M365_INDEPENDENT_PROTOCOL_2026-11-05.md) subsequently obtained all ten blocks before, during and after a reversible Profile 1 light-setting change. This establishes response evidence for the continuation reads, but still no production write capability. The [evening controlled mapping survey](reports/M365_READ_MAPPING_2026-11-05.md) subsequently identified the original-scope read fields, including both timeouts, and verified exact baseline restoration across all 26 blocks. Snapshot `provenance` is set by this instrument and is not a cryptographic signature on an imported JSON file. Firmware bytes can be spoofed by SHFW; they are not sufficient version/model gating. A complete raw block is not proof of a field's meaning or restorability.

The ten-block tool stamps `probeRevision: readonly-shfw-2`; the original seven-block snapshots have no revision field. The mapping survey revision stamps `readonly-shfw-3` and adds sixteen fixed 32-byte reads at registers 0, 16, …, 240. They cover the 8-bit word-address window without crossing its end, for 26 total reads including the earlier overlapping blocks. This is a survey of the existing read namespace, not proof that all current SHFW settings are exposed there. Unsupported reads remain failures, never fabricated zero blocks. Reads are sequential with per-block timestamps, not an atomic configuration snapshot. Exported `capturedAt` marks the start of the block series.

Protocol research references (facts only; no third-party implementation was copied):

- [Primary Scootbatt research report, revision bfa2aaa](https://github.com/zero2005x/M365-Rokid-HUD/blob/bfa2aaa40cec758d6e530f862fe42f623d6f6e00/doc/reverse-engineering/scootbatt-reports/04-write-commands.md): candidate SHFW read namespace, addresses and sizes. This report is static analysis of another app, not physical validation. It contains conflicting light-bit interpretations and discusses addressing uncertainty. Its proposed write addresses are not an authorization or sufficient basis to write a scooter.
- [Xiaomi framing and register addressing](https://github.com/etransport/ninebot-docs/wiki/protocol): generic request/reply envelopes and word-based register offsets. The controlled survey cross-checks overlapping reads against word-offset slices; derived single-word field reads and independent writes still require verification. Do not confuse a byte offset within a returned block with a register address.
- [Official legacy SHFW feature guide](https://github.com/scooterhacking/wiki/blob/main/pages/shfw020guide.txt): describes available features; does not establish a current wire layout.
- [Web Bluetooth documentation](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API) and [esbuild API](https://esbuild.github.io/api/): developer-tool browser and bundle constraints.

## Validation

`tests/m365-inspection.test.ts` tests read allowlisting, immutable descriptors, strict reply matching, ordinary-vs-SHFW `0xB2` separation, authenticated fragmented synthetic responses, no secret fields in exports, movement rejection and cancellation before/during reads. Late connection/authentication results cannot replace a newer session, and cancelled reads cannot publish over a newer result. These are software safeguards, not evidence of native or physical write behavior. The [physical inspection report](reports/M365_PHYSICAL_INSPECTION_2026-11-04.md) separates actual observed hardware evidence from them.

The December 2026 report records independent physical writes/readbacks for the mapped shutdown timers, per-profile Always on headlight bits, and active profile selector. Each write timed out waiting for an accepted acknowledgment, while the subsequent full readback matched the intended temporary or restored value. These tests do not establish acknowledgement handling, interruption recovery, mode writes, or performance/global editor mappings. The November read-mapping report remains a historical record of UI-observed correlations; its statements that no writes had been tested applied at that time. Before any production write, add supported field definitions, reliable ack/readback handling, interruption recovery, UI intent checks, and field-specific regression coverage. No source snippet from another app replaces physical validation.

Revision `readonly-shfw-4` also snapshots the raw little-endian word from ordinary register `0x75`, which the existing Velunivo plugin uses for riding-mode telemetry. The observation has its own timestamp and is null if the read fails. Compare it with the displayed riding mode while separately recording the active SHFW profile. This diagnostic addition has synthetic test coverage and awaits a new physical comparison.

## Revision 5 single-session Pro 2 survey

One Read inspection runs up to 34 sequential requests. Three controller reads check stationary telemetry, firmware bytes and the raw mode word. The 26 SHFW reads cover 256 words including overlapping ranges. Five independent [BMS reads](https://github.com/etransport/ninebot-docs/wiki/M365BMS) cover charging status, pack, cells, specification and usage. Each battery group has its own timestamp. Check batteryFailures and failures even after a successful export. This is a snapshot, never a live indicator. Preserve previous exports separately. A failed group must not be interpreted as zero.

The Pro 2 decoder in src/bluetooth/plugins/pro2Diagnostics.ts rejects incomplete word coverage, overlap disagreement, unknown markers and implausible selector or timeout values. Three 59-word slices and the remaining global area are research groupings. The three light flags, active profile and timeout interpretations come from controlled 3.12.2 measurements. Zero minutes means disabled. Version words 238–240 are tentative. No field grants write permission. Only compare with the current owner-approved baseline. Never restore November values onto a newer configuration.

Run `node scripts/m365-inspection/updates.mjs 4.3.1 80` with the observed Utility version and build. This separate process checks public Utility web metadata only. The diagnostic page remains network-isolated. SHFW availability stays unknown without a verified Pro 2 release source. No firmware package handling.

## Revision 6 timeout handling and offline interpretation

Revision 6 retains the 34 logical reads. A reply timeout after successful transport delivery permits one freshly authenticated retry of that read, capped at four extra requests per survey (38 total). Transport errors, cancellation and disconnect do not trigger retries. The retry list records the request header. A failed refresh retains the previous export with its original timestamps and a stale label. A partial response is never silently filled from an older survey.

For the 3.12.4 candidate layout only, editorCandidates and globalCandidates expose hypotheses from the [December comparison](reports/PRO2_2026-12-20.md). Never encode settings from these fields. Version detection itself still requires confirmation. Raw readings are retained independently.

## Capture differ

`scripts/m365-inspection/compare-captures.mjs BEFORE.json AFTER.json` compares two local, authenticated, complete stationary probe exports. It checks full 256-word coverage, overlap consistency, SHFW identity and stationary speed, then reports only changed word addresses, profile-relative offsets, XOR masks and changed bits, plus ordinary-mode change. It has no BLE, filesystem write, settings-name inference or Utility dependency. Use it with owner-controlled captures stored locally; do not commit private raw exports. A zero-difference result means only that the captured bytes match. It does not identify which Utility control maps to a word.

The December Utility survey includes 42 visible accessibility captures. The 30 selected profile × mode throttle comparisons correlate profile-relative offsets 16–18 with speed limit and smoothing; offsets 11/7/3 with maximum power in Sports/Drive/Eco; and the high byte at offset 32 with Sports acceleration boost. These remain passive, candidate read mappings. Conditional states and other sections need differential captures, while writes still need exact semantic and restoration evidence. `captureDiff.ts` validates the capture pair before diffing and reports no named-setting guesses.

See the [complete Utility control inventory](PRO2_UTILITY_CONTROL_INVENTORY.md) for all recorded global pages, profile pages, repeated mode pages, conditional dialogs, and remaining discovery gaps.

## Local controls investigation, revision 7

The new diagnostic build adds ordinary controller words 0x7D (older tail preference) and 0xB2 (controller status). Record these alongside mode, observed lamps and SHFW configuration during physical button transitions. Ordinary status and SHFW profile selection use separate opcodes. Each optional word may be null. Neither word is proof of actual light output. The batch now has 36 logical reads plus at most four retries. An open older page retains its original code until closed. The owner authorized plaintext localStorage persistence for the pairing token. A reloaded page can reuse that saved token if the browser permission remains available and the scooter appears in the picker; saved token presence alone does not establish a live connection. On 20 December, a reopened page showed the saved-pairing workflow, but the chooser closed without a device and no new physical approval was attempted.

The isolated controlLab.ts module compares hypothetical single-field changes and restoration against complete configuration surveys. It supports mode, active profile, two shutdown values, per-profile always-on flags and an experimental legacy tail preference. It has no BLE dependency or write method. A successful comparison does not imply the device accepts a command. Never use a persistent light preference to infer physical light state.

Run node scripts/m365-inspection/updates.mjs 4.3.1 80 3.12.4 to check Utility metadata and the recent public announcements for explicit SHFW 3 releases. Versions are compared locally. Recent announcements are incomplete, so the checker never declares scooter compatibility or offers packages. A missing result means unknown.

Use compareLights in scripts/m365-inspection/lightComparison.ts for three time-ordered stationary snapshots with confirmed physical states (off, on, off). It separately reports configuration and mode equality, controller bits that changed and returned, and differences remaining after restoration. Missing controller words or incomplete configuration coverage invalidate the comparison. The function cannot verify physical lights or distinguish two lamps toggled together.

### 21 December research guard update

The raw SHFW path rejects writes that touch either Hall endpoint word, wrap beyond the eight-bit address space, set a profile's motor-start byte below 2 km/h, or enable its negative-start flag. These checks cover writes spanning multiple words. A new raw request clears the previous output before transmission, so a failed read cannot leave a previous response looking current. The focused raw parser suite and TypeScript check passed. The server compiles the bundle once at startup. Restart the probe server, then reload the browser tab and reconnect to use these updates. A page refresh alone will continue to receive the old server bundle. Readback and recovery are still required because writes can time out without an acknowledgement.

The local research page now wraps the vehicle data notifications in a connection-lifetime subscription. Sequential research requests attach and detach local listeners without repeatedly starting and stopping the underlying browser notifications. Disconnect closes the subscription, and an underlying error is surfaced to active and later listeners. This is a probe-only change. Focused simulated tests cover sequential listeners, cleanup and error propagation. It has not yet been verified against the physical scooter; a server restart and page reload are needed to load it.


### Research-only battery date candidate

The local survey additionally reads BMS register `0x20` as a tentative packed production-date word, based on the older community [M365 register map](https://github.com/CamiAlfa/M365-BLE-PROTOCOL/blob/master/m365_register_map.h). The raw word and timestamp are kept with the candidate interpretation, separate from the five existing battery groups. A plausible calendar date alone does not establish that it is the real manufacturing date. On 21 December the physical scooter returned a candidate of 2020-08-24; independent confirmation against the battery label or SHUT remains outstanding. This is diagnostic research, not a production feature.
