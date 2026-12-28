# Independent M365 inspection tool

This local developer instrument uses existing Velunivo code to authenticate a Xiaomi FE95 session and read raw candidate SHFW blocks. It is separate from the installed application, excluded from its routes and release bundles, and does not enable any new production capability. It is not a restorable backup tool or an installable web product.

## Run and use

Run `node scripts/inspect-m365.mjs` from the repository, then open `http://127.0.0.1:9347/` in Chrome/Edge with Web Bluetooth. The server uses the installed esbuild 0.28.2; it installs no dependencies, compiles in memory and binds only to loopback. Stop it with Ctrl-C. The browser requires a real user action and its own device chooser. Safari, Firefox and iOS Simulator are not supported by this instrument.

Keep the physical scooter stationary and disconnect Utility and other scooter clients. Acknowledge the pairing notice before connecting. A new Xiaomi registration can replace another app's pairing; that app may require pairing again. Authentication uses the existing `authenticateMi` implementation, not Utility code. The browser may ask for a physical headlight-button approval. No credential, token, key or serial is included in the saved diagnostic snapshot. Tokens remain in the tab's memory, survive a Disconnect/Reconnect within that tab, and are lost on reload/close. The scooter's registration itself is persistent and is not undone when the tab closes.

If physical approval fails, the probe disconnects. Toggle the headlight once while disconnected, then immediately use Connect scooter and select the same scooter again. Unlike the production bridge, this research tool does not automatically reconnect. Its error text explicitly distinguishes that manual flow from the shared authenticator's production retry guidance.

Read inspection verifies authenticated controller telemetry (`0x01`, `0xB4`, 16 bytes), requires speed 0–0.15 m/s and battery 0–100%, reads raw firmware bytes (`0x01`, `0x1A`, 2 bytes), then sends each candidate configuration read once. Individual configuration timeouts are recorded by block name; cancellation/disconnection stops subsequent requests. All request matching includes sender, command namespace, register and exact length. Authentication checks and replay rejection are supplied by the existing `MiUART`; fragments are handled by the existing `PacketStream` and requests by `VehicleRequestChannel`.

Save diagnostic snapshot downloads only the last completed result to the user's browser. Snapshot bytes may contain private configuration. Keep them outside Git. The server receives no snapshots, has no upload endpoint, permits only GET requests with its exact loopback Host header, and serves only two fixed paths. CSP prohibits external network connections, forms and embedding; responses are not cached. The only device traffic before a read is selected is authentication. No configuration-write, firmware-write, profile-switch, lock or arbitrary-register control is exposed.

## Candidate reads and evidence

`scripts/m365-inspection/protocol.ts` contains the immutable allowlist. There is no caller-supplied address/length API. Requests use Xiaomi body `20 31 <register> <length-low> 00` inside the existing authenticated `55 AB` transport. Replies must have `23 31 <register>` and exactly the requested data length. `0x31` SHFW reads are distinct from ordinary `0x01` register reads; `0xB2` in one namespace must not be decoded using the other's semantics.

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

Before adding a production write: establish the exact field on this model/firmware using controlled differences and restored snapshots, preserve neighboring bits, check acknowledgments and actual read-back, handle interrupted operations and reconnect, then test the independent implementation on the physical scooter. No report or source snippet from another app replaces those checks.

Revision `readonly-shfw-4` also snapshots the raw little-endian word from ordinary register `0x75`, which the existing Velunivo plugin uses for riding-mode telemetry. The observation has its own timestamp and is null if the read fails. Compare it with the displayed riding mode while separately recording the active SHFW profile. This diagnostic addition has synthetic test coverage and awaits a new physical comparison.

## Revision 5 single-session Pro 2 survey

One Read inspection runs up to 34 sequential requests. Three controller reads check stationary telemetry, firmware bytes and the raw mode word. The 26 SHFW reads cover 256 words including overlapping ranges. Five independent [BMS reads](https://github.com/etransport/ninebot-docs/wiki/M365BMS) cover charging status, pack, cells, specification and usage. Each battery group has its own timestamp. Check batteryFailures and failures even after a successful export. This is a snapshot, never a live indicator. Preserve previous exports separately. A failed group must not be interpreted as zero.

The Pro 2 decoder in src/bluetooth/plugins/pro2Diagnostics.ts rejects incomplete word coverage, overlap disagreement, unknown markers and implausible selector or timeout values. Three 59-word slices and the remaining global area are research groupings. The three light flags, active profile and timeout interpretations come from controlled 3.12.2 measurements. Zero minutes means disabled. Version words 238–240 are tentative. No field grants write permission. Only compare with the current owner-approved baseline. Never restore November values onto a newer configuration.

Run `node scripts/m365-inspection/updates.mjs 4.3.1 80` with the observed Utility version and build. This separate process checks public Utility web metadata only. The diagnostic page remains network-isolated. SHFW availability stays unknown without a verified Pro 2 release source. No firmware package handling.

## Revision 6 timeout handling and offline interpretation

Revision 6 retains the 34 logical reads. A reply timeout after successful transport delivery permits one freshly authenticated retry of that read, capped at four extra requests per survey (38 total). Transport errors, cancellation and disconnect do not trigger retries. The retry list records the request header. A failed refresh retains the previous export with its original timestamps and a stale label. A partial response is never silently filled from an older survey.

For the 3.12.4 candidate layout only, editorCandidates and globalCandidates expose hypotheses from the [December comparison](reports/PRO2_2026-12-20.md). Never encode settings from these fields. Version detection itself still requires confirmation. Raw readings are retained independently.

## Local controls investigation, revision 7

The new diagnostic build adds ordinary controller words 0x7D (older tail preference) and 0xB2 (controller status). Record these alongside mode, observed lamps and SHFW configuration during physical button transitions. Ordinary status and SHFW profile selection use separate opcodes. Each optional word may be null. Neither word is proof of actual light output. The batch now has 36 logical reads plus at most four retries. An open revision 5 page retains its original code and token until closed. Reloading to use the new build requires pairing again.

The isolated controlLab.ts module compares hypothetical single-field changes and restoration against complete configuration surveys. It supports mode, active profile, two shutdown values, per-profile always-on flags and an experimental legacy tail preference. It has no BLE dependency or write method. A successful comparison does not imply the device accepts a command. Never use a persistent light preference to infer physical light state.

Run node scripts/m365-inspection/updates.mjs 4.3.1 80 3.12.4 to check Utility metadata and the recent public announcements for explicit SHFW 3 releases. Versions are compared locally. Recent announcements are incomplete, so the checker never declares scooter compatibility or offers packages. A missing result means unknown.

Use compareLights in scripts/m365-inspection/lightComparison.ts for three time-ordered stationary snapshots with confirmed physical states (off, on, off). It separately reports configuration and mode equality, controller bits that changed and returned, and differences remaining after restoration. Missing controller words or incomplete configuration coverage invalidate the comparison. The function cannot verify physical lights or distinguish two lamps toggled together.

## Comparison exports

Current revision 7 downloads add a random captureSession per successful connection and an increasing captureOrder. Ordinary local inspection still works with no comparison service. Only new exports from one session can be selected in the optional [Mac comparison runner](features/SCOOTER_BENCH.md). Keep exports private. No SSH, pairing or remote writes are enabled by this feature.
