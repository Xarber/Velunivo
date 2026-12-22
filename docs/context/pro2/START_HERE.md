# Start here for Pro 2 work

You are helping with Velunivo's Xiaomi Mi Electric Scooter Pro 2 / SHFW investigation. **The owner now prioritizes speed limits per profile, profile switching, and turning both lights on for implementation by another agent. Start with [the priority implementation handoff](PRIORITY_IMPLEMENTATION_HANDOFF.md).** Other features may wait. Read, in order:

1. Repository `AGENTS.md` and `docs/INDEX.md`.
2. `docs/ACTIVE_TASKS.md`, especially VN-PRO2-05 and VN-PRO2-07 through VN-PRO2-12.
3. `docs/context/pro2/README.md` for owner decisions, current state, evidence map and planned safeguards.
4. `docs/PRO2_TELEMETRY_REQUIREMENTS.md` before using the pasted web research.
5. `docs/reports/PRO2_2026-12-20.md`, then linked physical and controlled mapping reports for their scoped results.

## Collaboration route

The owner may share this branch to support work from another computer. Code, static research, offline simulators, parser tests and safe design work can proceed without the scooter. Actual BLE tests require a computer close to the scooter with Bluetooth and permissions. The local inspection page now has an experimental authenticated SHFW UART request path for single reads and settings writes. Independent settings writes and readbacks have been physically exercised; see the priority handoff for their scope and limitations. The separate restricted SSH gateway remains simulation-only and cannot relay to that page yet; see [SSH_SETUP.md](SSH_SETUP.md). Do not share the owner's Mac login.

## Important constraints

- The pasted protocol text is a Gemini quick-search summary and the owner explicitly doubts its accuracy. Treat every claim as unverified. Keep conflicting evidence visible.
- The owner's recent scooter configuration is permanent and overrides earlier captures. Always take a live baseline before physical testing.
- Do not flash or download firmware, deploy without the applicable release authorization, or share authentication material. The owner has asked another agent to implement the three priority features; research-only controls are not production-ready as-is. The owner explicitly requests raw authenticated BLE reads/settings writes through an SSH tunnel, limited to scooter BLE and paired through owner approval. That tunnel is not complete.
- The owner authorized full read/write support work for every mode, per-profile setting and global control, including field-specific physical trials. Some settings have confirmed write/readback and restoration; most fields do not yet have exact mappings or a safe test value. Follow the [coverage matrix](../../PRO2_SETTINGS_COVERAGE.md). Authorization does not establish that an unknown write is correctly framed, safe or reversible.
- The owner reports a proposed light technique that briefly enables the SHFW per-profile Always on headlight option to turn both lamps on, then restores its prior value. The owner says ordinary 0x7D may only be a persistent headlight preference. The light-control claims originated from Gemini and must remain qualified. Physical evidence shows both lights change together through a physical button and when the setting was enabled through ScooterHacking Utility. Read-only sustained ordinary 0x7D did not distinguish off from on. Direct independently framed BLE settings writes have now been physically tested for timers, each profile's Always-on flag, active-profile selection and one unclassified Profile 3 bit; see the December report. Do not infer other field mappings from those trials.
- If a future feature uses the pulse, say Bluetooth cannot verify lamp illumination or switch either lamp off. The owner must use the scooter's power button to switch the lamps off. Preserve any pre-existing setting exactly and never pulse a flag that was already on without a proven restoration plan.
- The requested future behavior is lighting when the scooter is connected during a selected time window and a ride is detected. Design and simulate first. No time window has been selected, and automatic production behavior is not implemented.
- Remote notification proposal: AppleScript notifications plus a safe owner reply channel. Restrict responses to fixed, correlated actions with timeout and cancel. Treat free text as data. Do not execute it.
- Preserve the existing repository workflow. Use descriptive unsigned Conventional Commits. Do not promote or deploy this branch.

## Private evidence

Raw owner-only observations, including the two original supplied JSON files, live in the owner's local folder `~/Documents/ChatGPT/Velunivo/context/Pro2-2026-12-20/evidence/`. That private evidence is intentionally absent from this shareable branch because it includes raw scooter configuration and encrypted BLE traffic. Ask the owner for a specific redacted artifact if an analysis requires it. Do not search for pairing tokens, reconstruct secrets, upload raw captures or commit owner-specific settings.

Historical context only: the live local-probe survey on 20 December at 14:23 UTC returned 26/26 configuration blocks and 5/5 battery responses. It read Eco, active Profile 3, 30-minute normal shutdown, locked shutdown disabled and all Always-on flags off. The owner confirmed both lamps off after the last write/restore trial. This is a point-in-time baseline; re-read before a later write. Chrome later restarted. Its local probe page reopened with a saved-pairing workflow, but the Bluetooth chooser closed without finding a device. No setting write is pending restoration; no new physical approval was attempted.

The later 22 December restoration supersedes that historical state; see [priority handoff](PRIORITY_IMPLEMENTATION_HANDOFF.md) and the last recovery entry in [active tasks](../../ACTIVE_TASKS.md).
