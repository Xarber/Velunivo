# Xiaomi Pro 2 telemetry requirements and source review

Source: owner-pasted “Xiaomi Pro 2 (M365 Protocol / SHFW) BLE Telemetry & Control Spec”, preserved at `docs/reports/PRO2_PASTED_SPEC_2026-12-20.md`. This is a requirements lead, not a normative protocol definition. It combines incompatible packet-length descriptions, contradictory response lengths, guessed registers and ready-to-send controls. Do not copy its frames into the scooter plugin without independently verified compatibility, authentication, acknowledgment and read-back.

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
| Battery cell groups | Implemented in private read-only diagnostic revision 7 | Ten `uint16` groups at BMS `0x40`, 20 bytes, physically observed. Not yet surfaced by production plugin. |
| BMS remaining capacity | Private diagnostic parser reads BMS `0x31`, 10-byte pack response | A two-byte-only `0x31` interpretation conflicts with this observed protocol. Define whether and how to expose the estimate. |
| Design/full capacity, BMS version, cycles and charging sessions | Partially present in diagnostic UI or raw reads; production plugin omits them | Map exact BMS registers and response widths on supported firmware. Never expose serial identifiers. |
| Average speed, separate current/speed/uptime/temperature registers | Candidate `0xBC`, `0xBA`, `0xBB`, `0xBF`, `0xC0` | Not verified on Pro 2. Compare with current telemetry and register documentation. Avoid duplicate polling until verified. |
| ESC `0xB0` bulk block | Not implemented | Pasted offsets total only 22 of 32 bytes, speed scales are contradictory, and another source labels several registers differently. Require version-specific map and independent captures. |
| Motor temperature | Not established | Do not relabel frame/controller temperature. Find a verified sensor source. |
| Raw throttle and brake Hall values / buzzer | Not implemented | Dashboard command `0x64/0x65` observation would require passive capture or documented accessible readings. Never synthesize dashboard traffic or beep during rides. Treat Hall values as sensitive ride telemetry and keep out of ordinary logs. |
| SHFW active profile | Read-only diagnostic map observes SHFW namespace word `0xB2` | Separate namespace/opcode from ordinary controller `0xB2` lock status and ordinary controller `0x75` mode. Production UI and writes remain outstanding. |
| KERS, cruise commands, tail preference | Not supported by current plugin | Candidate ordinary registers `0x7B`–`0x7D` require target/firmware-specific validation. On this Pro 2, the pasted `0x7D` observation remained zero while the owner physically switched both lamps. Do not infer lamp state. |
| Independent light control | Not established | Owner observed both lights switch together after physical double press. Enabling SHFW Always on headlight briefly turned both on. Revision 7 sustained reads of ordinary `0x7D` and `0xB2` did not distinguish off/on/off. No separate rear or instant Bluetooth command is verified. |
| SHFW profile settings, controls and write commands | Broad read survey only | Keep local tests separate from production. Require exact firmware match, baseline guard, field-specific masked mutation, serialized exchange, read-back and verified restoration. Never write arbitrary blocks. |

## Do not implement from this source alone

The pasted framing section says `LEN = payload + 2` but describes a byte layout whose counted fields do not consistently match that equation. Response opcode/length descriptions are not reconciled with observed replies. Its BMS battery `0x31` 2-byte table conflicts with the observed 10-byte pack response. Its BMS cell request presents both 32-byte and 20-byte forms. Its ESC registers `0xB0`/`0xBA`–`0xC0` are unverified and conflict with current mappings. The physical Pro 2 reports mode on `0x75`, despite the source also claiming that value can mean an SHFW active profile. Treat ordinary and SHFW namespaces distinctly.

The pasted write frames are plain, unauthenticated examples. Current scooter communications use authenticated session framing. Reject those examples as direct write input. No arbitrary command UI, serial-number export, external capture upload, periodic fast-loop expansion or automatic writes are authorized by adding telemetry requirements.

## Implementation acceptance criteria

For each candidate field, document target, command, register, request and response lengths, endianness, scaling, valid ranges, model/firmware coverage, source and timestamp. Use independent reference material and authenticated read-only observations. Add synthetic fragmented-response, malformed-length, wrong-register, timeout, stale-sample and version-mismatch tests. Then verify on the stationary Pro 2 when usage allows. Add only validated fields to `Capabilities`, the protocol plugin and user-facing UI. Label measured, calculated, estimated and stale readings accurately. Preserve last valid readings through outages. Keep BMS diagnostics private until the owner-facing use and privacy implications are reviewed.
