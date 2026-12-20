# Pro 2 configuration coverage

Status as of 20 December 2026. This is the working acceptance matrix for VN-PRO2-12: full read and write support for every SHFW mode, per-profile setting, and global control, without firmware flashing or production integration.

## Evidence labels

- **Raw read** means the authenticated local probe returned a complete SHFW configuration block. It does not identify the field or prove write semantics.
- **Candidate read** means a field was correlated with ScooterHacking Utility values in passive comparisons on this scooter. Conditional editor modes and controls are not all covered.
- **Verified write** means an independent request changed the intended value, a complete readback confirmed it, and restoration was read back. The write request itself timed out waiting for an acknowledgement.
- **Unmapped** means no safe write or decoded read claim is allowed.

The probe currently requires a complete 256-word survey, validates a candidate SHFW version of 3.12.4, and preserves raw words. Its `globalCandidates` and `editorCandidates` are explicitly hypotheses/passive correlations; they are not a complete settings API. SHFW source and an authoritative Pro 2 register map have not been found. ScooterHacking Utility implementation must not be copied. Utility demo mode was inspected without connecting: its Config page reports SHFW not detected and only offers firmware loading/install paths, so it cannot expose the SHFW editor or supply offline field values. No firmware was loaded or installed.

`src/bluetooth/plugins/pro2ShfwLayout.ts` is the current independent mapping catalog for the observed 3.12.4 layout. It centralizes exact addresses and offsets used by the decoder and write-request builder. Each entry has explicit evidence status; candidate reads do not become write mappings. The catalog is deliberately partial and scoped to this observed firmware.

`scripts/m365-inspection/modeWriteCandidate.ts` builds offline standard UART frames for the public 0x75 mode-register write candidate (Drive=0, Eco=1, Sport=2). The builder has no transport or production call path. The [ScooterHacking Ninebot protocol table](https://wiki.scooterhacking.org/lib/exe/fetch.php?media=ninebot_es_scooter_protocol_918.pdf) labels 0x75 R/W, but the available reference is not SHFW-version-specific, so Pro 2 write support remains unverified until a stationary, single-value physical trial with independent mode readback and restoration.

`docs/PRO2_MAPPING_LEDGER.json` enumerates 45 visible scooter-wide controls and 51 per-profile controls (repeated for all three profiles, with mode scopes where applicable) from the 42 saved Utility snapshots. It separately records three collapsed profile-management actions, the collapsed scooter-wide Config actions menu, and the vehicle-global riding-mode runtime state. Ordinary riding mode has a verified read mapping and physical-button decoding evidence, but no independently mapped/tested BLE write. Each row distinguishes verified, candidate, raw-only and uncaptured reads, plus verified-restored, unmapped and owner-blocked writes. This is the coverage denominator for the saved visible UI only; nested dialogs and conditional controls are explicitly called out and remain additional discovery work.

## Current hardware evidence

The latest live survey at 16:01 UTC returned 26/26 configuration blocks and 5/5 battery responses with one retry and zero failures. It read Profile 3 and Sports (`0x75=2`), with speed zero. The wheel-size write trial below was restored and a full capture comparison found no configuration-word or ordinary-mode differences from the 15:58 pre-test baseline. Both raw captures are preserved in the owner's context folder, outside Git.

## Matrix

| Scope / Utility section | Controls or data to cover | Read status | Write status | Next evidence needed |
|---|---|---|---|---|
| Profile selection | Active profile; boot profile and its modifiers | Active selector raw and decoded; boot fields not mapped | Active selector verified and restored 3→2→3. Boot selection untested | Map boot selector separately; do not change until a reversible test is approved |
| Riding mode | Drive, Eco, Sports current mode; mode entry/default/last mode; three disable flags | Ordinary mode codes 0/1/2 verified from physical button changes. SHFW mode controls only partially correlated | No mode write tested | Identify exact mode write target and semantics; test one reversible mode on stationary scooter and prove rollback |
| Profile throttle | For each profile × Eco/Drive/Sports: speed cap, speed/power control, max power, smoothing, boost, PWM overmodulation, shared DPC smoothing | Passive 30-row Utility comparison for all 3×3 mode pages correlates speed limit and smoothing at profile-relative offsets 16–18, maximum power at offsets 11/7/3 (Sports/Drive/Eco; word/100 A), and Sports boost high byte at offset 32. Current scooter's raw values plus saved Utility views match on those fields. This is a read candidate map only | No performance setting tested | Resolve speed-based/DPC mode, all controls conditional on that mode, PWM overmodulation and shared smoothing; revalidate each field at current firmware/layout before presenting decoded values |
| Profile braking/start | Minimum speed, curve, overshoot, boost, autobraking, motor start speed, negative speed option | Raw blocks; exact labels/offsets incomplete | Unmapped | Map all fields and mode-specific variants; no live writes until exact effect and safe target are established |
| Profile field/current control | Per-mode enables, automatic behavior, rise limit, torque and field limits | Raw blocks; candidate offsets do not establish all field meanings | Unmapped | Discover controls in Utility and use controlled differential snapshots, including disabled/conditional settings |
| Profile cruise | Engagement method, throttle adjustment and position, DPC speed behavior, entry/exit sounds | Raw blocks; partial candidate correlations only | Unmapped | Map each setting and dependencies in all profiles |
| Profile lighting | Four brake/headlight combinations, flash speeds, smoothness, Always-on flag | Always-on flag bit 2 at words 22/81/140 mapped and read for all profiles; word 140 bit 3 now has a single controlled candidate trial | Always-on bit enabled/restored on all three profiles with 26/26 readback. On active P3 it lit both lamps; clearing the bit did not turn lamps off. A P3 word 140 bit-3 trial changed `0x00e2→0x00ea`, then exact restoration `0x00ea→0x00e2` was confirmed by full readback; owner confirmed both lamps off at completion. The rear/brake-light meaning remains a hypothesis, with no confirmed visible effect | Correlate bit 3 with the Utility editor and observe the rear lamp in a controlled trial before naming it. Preserve physical limitation: no demonstrated independent lamp off or state feedback |
| Profile interface/UI | Main/idle/alternating/bar data, profile and shutdown sounds, one through four presses | Entry beep high-byte code has a three-profile passive candidate decode (1 Simple, 2 Long, 3 Double) while preserving the raw code. Dashboard and remaining UI controls are raw or unmapped; third-party analysis reports dashboard read/write address disagreement | Entry beep write untested; all other UI writes unmapped | Confirm beep codes through a one-control change; resolve UI read/write offsets independently before writes and map each selectable item |
| Profile triggers | Active switch, three combinations, boot modifiers, brake/button, brake/throttle shortcuts | Raw blocks, not decoded exhaustively | Unmapped | Map trigger enable/value pairs and interactions; do not activate unverified combinations on hardware |
| Global shutdown | Normal and locked shutdown timers | Decoded and Utility-correlated | Verified, restored 30→29→30 and 0→10→0 | Acknowledge and restoration remain readback-based because command ACK timed out |
| Global lighting/system | Tail brightness, autobrake light, version overrides, charging mode, key, error groups, PWM frequency, ADC divider | Tail brightness candidate at word 246; remaining fields raw or unclear | Unmapped | Differentially map each control, bit field and conditional state |
| Global motor/input | Wheel size, motor idle behavior, throttle/brake endpoints | Wheel size word 249 scaled by 0.1 and throttle/brake endpoints words 244/245 are passive candidates | Wheel size independently changed 9.5→9.4 and restored 9.4→9.5; both full readbacks showed only word 249 changed during the trial, with a final zero-difference comparison against the pre-test baseline. Both requests timed out waiting for an ACK. Motor-idle and endpoint writes remain untested | Map and test the remaining fields individually |
| Global speed/current/battery configuration | PID terms, lower limit, BMS emulation selector | Candidate control gains words 242/243; remaining fields raw or unclear | Unmapped | Map all controls; keep motor-affecting values read-only until exact and safe rollback is proven |
| Device/global commands | Details, naming, region, activation, lock, automation, power, reboot/ping, custom command, config/profile menus | Utility UI inventory exists; independent command semantics are not equivalent to settings words | Rename was tested in Utility only and original returned after reconnect/reboot. Other commands not independently tested | Separately map commands, responses, side effects and authentication. Do not equate menu visibility with BLE support |
| Battery/BMS readouts | Status, pack, ten cell groups, specification/capacity, usage/cycles/sessions | Status, pack, cells and specification decoded in probe. Latest usage reply failed; earlier passes returned it. Hardware revision, nominal voltage and some estimates unresolved | No battery writes requested or allowed in this scope | Improve retry/validity evidence; keep battery configuration selector separate and read-only until mapped |
| Complete raw configuration window | Every address 0–255 | Current capture merges to all 256 little-endian words; `survey` now exposes an address-keyed `rawWordMap` in addition to profile/global slices | No blanket write path or address semantics implied | Continue mapping every Utility control to exact address/mask/scale and verify reads in each profile/mode |

## Passive cross-profile bit-correlation result

The saved Utility accessibility views and one full capture were compared offline across all three profiles. Three switches share the same observed state pattern (on in Profile 1, off in Profiles 2 and 3): **Enable PWM overmodulation**, **Field weakening in Sports mode**, and **Disable Eco mode**. The raw profile blocks contain several bits with that same pattern: relative offsets 16 bit 5, 17 bits 0 and 1, 21 bit 11, and 33 bits 1 and 6. This is an ambiguous correlation, not an address assignment. The existing views do not prove which bit belongs to which switch, whether one UI control spans multiple bits, or whether the values are coupled. None of these fields is added to the named decoder or write allowlist. Resolve only by changing one Utility control at a time while capturing complete before/after blocks with the owner present.

Added `scripts/m365-inspection/profileBitCandidates.ts` to enumerate those candidates from three complete 59-word profile blocks and a non-constant Boolean profile pattern. The function intentionally has no BLE path and emits only relative bit candidates. Its test proves that multiple matching bits remain multiple candidates; it does not prove a setting mapping.

Added `scripts/m365-inspection/scalarCandidates.ts` for offline scalar correlations across equal-sized word windows. It checks signed/unsigned words and bytes with explicit integer multipliers and returns every match. Constant Utility values are intentionally uninformative and return no candidates. Applying it to the saved December profile views and full capture reproduces the per-mode speed-limit byte candidates and Sports boost high-byte candidate; it also returns the existing Eco max-power word candidate. Applying it to the complete saved November baseline/trial captures reproduces the already verified active-profile selector at word 178 and shutdown timers at words 247 and 248. It can compare global windows when matching Utility values are available from multiple states. No new mapping was added: matching values can collide, and this passive comparison cannot show which field changed or prove command semantics. The helper is independent of BLE and has no write path.

`scripts/m365-inspection/scalarCaptureAnalysis.ts` now validates complete authenticated, stationary capture windows and matching firmware identity before calling that analyzer. Re-running the November baseline against the active-profile, normal-timer and locked-timer trials finds word 178, 247 and 248 respectively. This wrapper also has no BLE path; its validation test rejects identity mismatch, motion and incomplete windows.

## Completion gates

For every Utility control or command, add a row-level mapping with exact firmware/model scope, register/address, request and response shape, endianness, scaling, valid values, masks, conditional visibility, source, timestamp, and confidence. Distinguish a raw read from a decoded value. Distinguish configuration writes from transient commands.

Before enabling any field for writing:

1. Establish the baseline with a complete read and verify the target firmware and active profile.
2. Derive a field-specific mutation that preserves all unrelated bits. Do not send an entire configuration block.
3. Use a benign reversible value and document expected physical effects and rollback before sending.
4. Send one request, then independently read back the field and the complete configuration.
5. Restore the exact previous value and read back again. On timeout, unexpected bytes, movement, or lost connection, stop further writes and inspect the whole configuration before retrying.
6. Track transport acknowledgement separately from confirmed state change.

All three profiles and every global/command section must pass applicable read and write gates before full support can be claimed. Unknown, safety-critical, motor/brake/speed/current/region/identity or potentially irreversible fields remain unwriteable until their semantics and safe test are independently established. The owner asked for unrestricted coverage, but that does not make blind writes reliable or reversible.

## Owner-defined physical write limits

- **Never write throttle or brake Hall-effect offsets.** The owner warns that too-low throttle offsets can start the motor and too-low brake offsets can apply braking. Do not probe, calibrate, lower, or otherwise mutate these four global values.
- **Motor start speed must never be written as 0.** Any future test may use the current value `2` or a higher value only, and only while the owner is present and the exact field mapping is established.
- No physical setting writes while the owner is away. Continue with read-only captures, offline code, tests, and documentation.
- The wheel-size value was restored to its pre-test baseline before these restrictions were supplied; its verified change did not touch Hall offsets or motor-start-speed values.

## Current limits

- Physical write/readback evidence covers the two shutdown timers, three Always-on flags, active-profile selector, and one unclassified Profile 3 word-140 bit-3 mutation/restoration. That bit's visible semantics remain unknown.
- Riding-mode state is read and button-verified; a riding-mode Bluetooth write has not been tested.
- The raw request path has no accepted ACK in the live writes observed so far.
- The latest complete battery snapshot returned 5/5 groups. This does not resolve other battery metrics' semantic accuracy or firmware-specific configuration fields.
- There is no full profile-copy/reset evidence. One additional global field, wheel size, was tested as 9.5→9.4→9.5 while stationary. Both writes timed out waiting for an ACK; independent full reads confirmed the requested temporary and restored values. The final full capture matched the baseline, with no collateral word or mode changes. Private captures remain outside Git.
- One additional global write family, wheel size, was tested as 9.5→9.4→9.5 while stationary. Each request timed out waiting for an ACK; independent full reads confirmed the requested values and the final full capture matched the baseline. No other word or mode changed. Private captures remain outside Git.
- Raw read access now preserves the complete validated 256-word window by address. This is not complete semantic decoding or write support.
- Added `scripts/m365-inspection/settingsWrites.ts`, which builds one request only for previously verified mappings (active profile, shutdown timers, wheel size, and per-profile Always-on flag). It preserves unrelated bits and validates ranges. It is an offline request builder, not a BLE sender. Hall offsets and motor-start speed are absent from this allowlist. The experimental raw probe now rejects writes to global Hall words `0xf4` and `0xf5` before transmission; the owner-defined hard limits remain in force.
- This matrix is research and test tooling only; no production Velunivo integration, deployment, or firmware flashing is in scope.

## External mapping leads

- [ScooterHacking Utility V4 wiki](https://wiki.scooterhacking.org/doku.php?do=&id=utility) is official high-level product guidance. It confirms supported settings vary by model and installed firmware, but it does not publish an SHFW register map.
- [SHFW v0.2.0 guide](https://github.com/scooterhacking/wiki/blob/main/pages/shfw020guide.txt) lists profile, throttle/brake, trigger, system, wheel-size and BMS-emulation features. It predates the observed 3.12.4 candidate layout and is a feature inventory only, not wire-protocol evidence.
- [2026 community SHFW walkthrough](https://rollerplausch.com/threads/shfw-anleitung-2026-v4-scooterhacking-utility-ninebot-xiaomi-e-scooter-tuning.15102/) provides a recent UI-level walkthrough of profile and system sections. It does not establish Pro 2 register addresses, scaling, write acknowledgements or rollback semantics.
- [Independent Scootbatt write-command analysis](https://github.com/zero2005x/M365-Rokid-HUD/blob/bfa2aaa40cec758d6e530f862fe42f623d6f6e00/doc/reverse-engineering/scootbatt-reports/04-write-commands.md) statically analyzes a different third-party app and lists a limited set of commands. It reports an unreachable mode-write implementation and a mismatch between SHFW dashboard fields' read offsets and write addresses. These findings do not establish ScooterHacking Utility or firmware behavior on this scooter; the address mismatch is a reason to block those dashboard writes pending independent corroboration.
- [SHFW overview](https://joeybabcock.me/wiki/SHFW) describes SHFW as closed-source. It is secondary reference material and does not provide authoritative protocol definitions.

These references help enumerate controls and reinforce version/model scoping. None makes an unmapped BLE write safe. The physical checks at Profile 1/2/3 base+21 corroborate only the Always-on bit behavior already recorded above; they do not validate the report's other command targets or encodings.
