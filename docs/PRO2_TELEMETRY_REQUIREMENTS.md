# Xiaomi Pro 2 telemetry requirements and source review

Source: a document pasted by the owner after Gemini summarized a quick web search. The owner explicitly says its claims may be wrong. Preserve it as an unverified research lead, not an accepted protocol definition. Keep verification results and contradictions alongside each claim. No pasted register map, scale, command, cadence or frame becomes authoritative by being recorded here.

## Transport and trust boundary

The existing plugin already uses NUS `6e400001…`, TX `6e400002…`, RX `6e400003…`, fragmented packet assembly and serialized request/reply matching. Velunivo implements Xiaomi authentication for observed hardware. The pasted assumption of unencrypted UART is false for the connected owner’s Pro 2 session. Never bypass registration, invent token sources, downgrade BLE, or assume a generic 20-byte MTU. Validate checksum, authenticated framing, source, register, exact response length, units, range and freshness before publishing values. One outstanding request at a time. Timeouts must not overwrite previously good measurements.

## Field inventory

| Requirement | Existing status | Evidence and next step |
|---|---|---|
| Speed, battery percent, odometer | Implemented from controller `0xB4` | Existing plugin and decoder. Reject stale or impossible values. |
| Battery current, pack voltage, temperatures, charge state | Implemented from BMS `0x31` and `0x30` | Decoder uses 10-byte pack and 2-byte status response. Physical readings were observed. |
| Trip distance | Implemented from controller `0xB9` | Existing periodic read. |
| Controller/frame temperature | Exposed as an extension from `0xB4` | Distinguish frame temperature from motor temperature. |
| Ride mode | Implemented from controller `0x75` | Physical Pro 2 measured Sports=2, Eco=1, Drive=0. The pasted table disagrees. |
| Battery cell groups | On-demand Battery details for authenticated Pro 2, BMS 0x0126 | Ten uint16 cell groups in mV and calculated mean and spread. No continuous polling. |
| BMS remaining capacity | Estimated charge left, from the 10-byte pack reply | Does not set displayed percentage, range, or health. |
| Design/full capacity, BMS version, cycles and charging sessions | Available on the same limited inspection | Separate observation times. No serial numbers. |
| Average speed, separate current/speed/uptime/temperature registers | Candidate `0xBC`, `0xBA`, `0xBB`, `0xBF`, `0xC0` | Not verified on Pro 2. Compare with current telemetry and register documentation. Avoid duplicate polling until verified. |
| ESC `0xB0` bulk block | Not implemented | Pasted offsets total only 22 of 32 bytes, speed scales are contradictory, and another source labels several registers differently. Require version-specific map and independent captures. |
| Motor temperature | Not established | Do not relabel frame/controller temperature. Find a verified sensor source. |
| Raw throttle and brake Hall values / buzzer | Not implemented | Dashboard command `0x64/0x65` observation would require passive capture or documented accessible readings. Never synthesize dashboard traffic or beep during rides. Treat Hall values as sensitive ride telemetry and keep out of ordinary logs. |
| SHFW active profile | Authenticated controls landed in 026e9eb | Profile selector in SHFW is distinct from ordinary controller status. |
| KERS, cruise commands, tail preference | Not supported by current plugin | Candidate ordinary registers `0x7B`–`0x7D` require target/firmware-specific validation. On this Pro 2, the pasted `0x7D` observation remained zero while the owner physically switched both lamps. Do not infer lamp state. |
| Independent light control | Not established | Owner observed both lights switch together after physical double press. Enabling SHFW Always on headlight briefly turned both on. Revision 7 sustained reads of ordinary `0x7D` and `0xB2` did not distinguish off/on/off. No separate rear or instant Bluetooth command is verified. |
| SHFW profile settings, controls and write commands | See src/bluetooth/plugins/pro2Controls.ts and 026e9eb | Supported configuration and individual commands use dedicated guards. Other fields and arbitrary writes remain excluded. |

## Do not implement from this source alone

The pasted framing section says `LEN = payload + 2` but describes a byte layout whose counted fields do not consistently match that equation. Response opcode/length descriptions are not reconciled with observed replies. Its BMS battery `0x31` 2-byte table conflicts with the observed 10-byte pack response. Its BMS cell request presents both 32-byte and 20-byte forms. Its ESC registers `0xB0`/`0xBA`–`0xC0` are unverified and conflict with current mappings. The physical Pro 2 reports mode on `0x75`, despite the source also claiming that value can mean an SHFW active profile. Treat ordinary and SHFW namespaces distinctly.

The pasted write frames are plain, unauthenticated examples. Current scooter communications use authenticated session framing. Reject those examples as direct write input. No arbitrary command UI, serial-number export, external capture upload, periodic fast-loop expansion or automatic writes are authorized by adding telemetry requirements.

## Implementation acceptance criteria

For each candidate field, document target, command, register, request and response lengths, endianness, scaling, valid ranges, model/firmware coverage, source and timestamp. Use independent reference material and authenticated read-only observations. Add synthetic fragmented-response, malformed-length, wrong-register, timeout, stale-sample and version-mismatch tests. Then verify on the stationary Pro 2 when usage allows. Add only validated fields to `Capabilities`, the protocol plugin and user-facing UI. Label measured, calculated, estimated and stale readings accurately. Preserve last valid readings through outages. Keep BMS diagnostics private until the owner-facing use and privacy implications are reviewed.

## Owner-provided lighting hypothesis to verify

The owner reports Gemini's claim that ordinary ESC register `0x7D` controls only an always-on headlight preference. The owner further proposes a short pulse on SHFW's per-profile `Always on headlight` setting: enable it for about one second to turn the headlight and taillight on, then restore its previous value so the physical power button can turn both lights off. These details are **unverified user recollection of third-party research**, not measured protocol facts. This is separate from the pasted document's contradictory claim that ordinary `0x7D` directly toggles a light or taillight.

Physical evidence so far shows both lamps can turn on together after briefly enabling the SHFW setting. Sustained ordinary `0x7D` reads stayed zero during one owner-observed off/on/off cycle. That does not rule out transient notifications. No independently authored Bluetooth settings write has been physically tested. Before implementing even a prototype pulse, test on the exact scooter/firmware, compare before/after profile state, verify repeated enable behavior, and ensure the previous per-profile setting is restored exactly. Observe the owner-operated power-button off behavior. Never pulse a profile whose setting was already on without preserving that state.

If a future Velunivo feature uses this technique, describe it accurately as briefly enabling SHFW Always on headlight to request both lamps on. Explain that Velunivo cannot independently verify either lamp, turn them off via this path, or guarantee a physical result. The user must turn the lights off using the scooter power button. This limitation must be visible before enabling and in the control's accessible help. Keep this as a future product requirement, not implemented behavior.

## Battery details, December 28

Vehicles → a paired Pro 2 → Vehicle controls → Battery details. This is a foreground, on-demand inspection. A saved, verified, non-simulated connection, authenticated Xiaomi UART and a Pro 2 identity must all agree. The first six-byte read must match the observed 0x0126 battery controller. This conservative match does not assert universal model support.

The [independent M365 register table](https://github.com/etransport/ninebot-docs/wiki/M365BMS) (also available as a [readable mirror](https://github-wiki-see.page/m/etransport/ninebot-docs/wiki/M365BMS)) describes the fields below. The private revision 7 surveys provided the tested lengths and examples. No code or credentials from other apps are used. Target 0x22, opcode 1, sender 0x25 and matching register, three bytes of response header followed by exactly the requested bytes. Multi-byte words are little endian.

| Start | Bytes | Interpretation and checks |
| --- | ---: | --- |
| 0x17 | 6 | Firmware word followed by design and controller-reported full capacity in mAh. Reject zero and sentinel capacities. |
| 0x31 | 10 | Estimated remaining mAh with valid pack percentage and voltage. At 100% permit up to 1% nominal overshoot, as seen in the archived packets. Do not clamp or infer battery health. |
| 0x40 | 20 | Ten cell-group mV readings. Reject the entire vector for a missing group or a value outside 1,000–5,500 mV. These are parser bounds, not safety thresholds. The mean is the sum divided by ten. Spread is maximum minus minimum. |
| 0x1B | 4 | Cumulative full cycles and charging sessions, rejecting unavailable words and preserving a real zero. |

Checksums matched for all 112 private evidence files. Reconstructing the fields consumed by this feature from three archived decoded snapshots reproduced all cell statistics and returned all four groups. This checks parser compatibility only. The new production screen still needs a physical test. Last-value rules, retention and threat boundary are in [Bluetooth](BLUETOOTH.md#on-demand-battery-inspection).

### Lighting limits

The older offline hypothesis above is distinct from the existing 026e9eb implementation. The last three archived revision 7 observations agree on all configuration words and mode. Neither ordinary 0x7D nor 0xB2 had a returning or residual difference. Unchanging observations cannot prove a particular register controls a lamp. Neither is used as proof of illumination. For supported profiles the existing action temporarily requests Always on, normally for 1.5 s, and checks restoration of the preference. It preserves an already-set flag. Restoration does not mean either light changed. Riders must check both lamps and use the physical power button to switch them off. The UI now explains this explicitly. No new scooter writes, commands or firmware operations were introduced.
