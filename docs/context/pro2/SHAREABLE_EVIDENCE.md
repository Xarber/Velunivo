# Pro 2 evidence available in the collaborator branch

This page identifies evidence that can be shared with a collaborator without exposing raw scooter settings or authentication traffic.

## Included

- `docs/reports/PRO2_2026-12-20.md`: redacted findings and test history for the December physical survey.
- `docs/PRO2_TELEMETRY_REQUIREMENTS.md`: requirement-by-requirement assessment of the owner-pasted, unverified Gemini notes.
- `docs/reports/PRO2_PASTED_SPEC_2026-12-20.md`: the supplied generic protocol text, clearly marked unverified.
- `scripts/m365-inspection/`: independently written fixed reads, experimental one-shot SHFW UART read/write path, simulator and SSH simulation gateway.
- `src/bluetooth/plugins/pro2Diagnostics.ts` and related production read-only protocol/authentication code.
- `docs/context/pro2/README.md`, `START_HERE.md` and `SSH_SETUP.md`: session decisions, handoff order, and safety boundaries.

## Deliberately excluded

Raw inspection JSON exports, raw encrypted BLE traffic, serial/device identifiers, saved pairing tokens and other owner-specific configuration are not in Git. Ask the owner for a specific redacted artifact if needed. Never reconstruct or request their pairing secret through the SSH channel.

## Evidence limits

The December report records physical write/readback checks on the local probe as well as Utility UI observations. Direct settings writes were tested and restored for normal/locked shutdown, the Always on headlight flag in Profiles 1–3, and active profile selection. Write replies timed out; the evidence is independent full readback. Mode writes and other performance/global fields remain untested. Ordinary `0x7D`/`0xB2` reads did not distinguish physical light states. The pairing token is stored unencrypted in the owner's browser localStorage by explicit authorization and must not be copied into collaborator artifacts.

The one-second light pulse and ordinary `0x7D` write meaning remain unverified. The task is now full mode, per-profile and global read/write coverage; see [PRO2_SETTINGS_COVERAGE.md](../../PRO2_SETTINGS_COVERAGE.md). Further writes must use a supported mapping and safe test value, then be validated with baseline, independent readback and rollback on the scooter. Firmware flashing remains out of scope.
