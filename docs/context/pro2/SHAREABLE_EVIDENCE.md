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

The December report records a real read-only inspection and Utility UI observations. It does not contain evidence of an independently authored SHFW BLE settings write. Profile and mode cycling and lamp changes were observed from physical button use; ordinary 0x7D/0xB2 reads did not distinguish the light states. An experimental local authenticated UART writer now exists, but no physical write has been verified. In the current session Utility connected after an initial registration failure; Profile 3 Always on headlight was seen off. The local inspection server was stopped at that point. Do not claim a physical write succeeded.

The proposed SHFW write command and light pulse remain unverified. Future BLE writes must be derived from captured, owner-authorized live commands or independently authoritative protocol evidence, then validated with baseline, read-back and rollback on the scooter. Firmware flashing remains out of scope.
