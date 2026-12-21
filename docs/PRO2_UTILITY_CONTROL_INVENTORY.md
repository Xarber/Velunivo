# Pro 2 Utility control inventory

> **21 December update:** Later physical write and restoration results are recorded in [the research report](reports/PRO2_BLE_WRITE_RESEARCH_2026-12-21.md) and [active tasks](ACTIVE_TASKS.md). Earlier status entries below may be stale. The newer results establish stored-value behavior on this scooter, not complete semantic or riding verification.

This is the UI-level checklist extracted from the owner's December ScooterHacking Utility 4.3.1 session. It records labels and scopes only, not saved setting values or raw configuration. Utility implementation code was not inspected or copied. The inventory says what must be covered; it does not prove that the local probe can read, decode, or write each control.

Evidence state is tracked in the [field coverage matrix](PRO2_SETTINGS_COVERAGE.md). “Candidate read” means a passive value comparison only. No UI item becomes writeable from this inventory alone.

For row-level machine-readable status of each visible field, use the [Pro 2 mapping ledger](PRO2_MAPPING_LEDGER.json). It records 45 scooter-wide and 51 per-profile controls, four collapsed profile/config actions, and the verified-read/unmapped-write status of the vehicle-global riding mode.

## Scooter-wide pages

| Utility page | Visible controls and choices to account for | Mapping status |
| --- | --- | --- |
| Profile triggers | Active profile; three custom profile combinations; boot profile; boot with brake; boot with throttle; boot with brake and throttle; brake plus button; brake plus double button; hold brake plus throttle | Active profile selector has a live write/read/restore trial. Other triggers remain raw or conditional; custom-combination subdialogs need separate enumeration. |
| System settings | Normal and locked auto-shutdown; tail-light brightness; version spoofing for BLE, DRV and BMS; other system toggles; error suppression selections; PWM frequency; precise ADC resistor divider voltage and reset | Shutdown values are write/read/restore tested. Tail brightness, version overrides, other toggles, error bits, PWM and ADC are not fully mapped. |
| Motor settings | Wheel size; other motor settings | Wheel size is a passive candidate read. Other motor toggle and write semantics are unknown. |
| Hall sensor settings | Minimum/maximum throttle values; minimum/maximum brake values | Candidate raw words only. **Owner constraint: never write any throttle or brake Hall-effect offset** because low values can start the motor or apply braking. |
| Speed control settings | Constant Kp, Ki and Kd; lower limit | Candidate gain correlations exist; lower-limit and exact field semantics remain unresolved. |
| BMS emulation | Battery configuration, with additional conditional values to enumerate | Battery configuration selector is unmapped. Do not write it. Battery telemetry readouts are documented separately. |

## Profile pages, repeated for Profiles 1–3

| Profile page | Visible controls and conditional choices | Mapping status |
| --- | --- | --- |
| Throttle | Sports, Drive and Eco subpages; speed limit; speed-based versus power-based/DPC; maximum power; current smoothness; acceleration boost; all-modes/shared controls; additional switches | Speed limit, smoothing, maximum power and Sports boost have passive candidate correlations across all nine profile/mode pages. Speed-versus-power selection and conditional/shared fields remain unmapped. |
| Brake | Minimum speed; Auto/Advanced curve; curve builder; brake overshoot current; brake boost; autobraking | Minimum speed and overshoot have paired candidate bytes at relative word 27, matching the saved values across all profiles. Other fields remain raw; curve builder and advanced points need separate enumeration. No writes. |
| Motor start speed | Start-speed value and an additional toggle | Raw only; toggle label/semantics and units need further evidence. **Owner constraint: never write 0; any future test may use only the existing value 2 or higher, with owner present.** |
| Field weakening | Enable by mode; mode-specific switches; current rise limit | Raw only; this setting may affect hardware stress. No writes until semantics and recovery are independently established. |
| Cruise control | Off, Time, Single tap, Double tap; three switches; engaging and disengaging beep choices | Raw only; exact toggle labels, state encodings and dependencies need mapping. |
| Modes | Eco, Drive, Sports or Last on profile entry; three mode-related switches | Ordinary controller riding mode is read/button-verified separately. These profile-entry and disable settings are unmapped; no mode write. |
| Lights | Brake light mode while not braking, while braking, and both cases with headlight on; four choices per condition (Off/On/Flashing/Full brightness); flash speeds; smoothness; Always-on headlight | Always-on flag bit 2 is independently read/write/restored on all profiles. One other bit trial on Profile 3 is unclassified. Other choices and fields remain raw/unmapped. |
| User interface | Main, idle and alternating dash data; battery bar data; entry beep; power-button actions; single, double, triple and quadruple press mappings | Entry beep choices have a three-profile passive candidate decode with raw code retained. Main/idle/alternating dash reads have narrow code candidates matching the saved UI state. Battery bar and other UI fields remain raw only. All writes remain unverified. |
| Current limits | Maximum torque current (Iq); maximum field current (Id) | Both values match candidate high/low bytes at relative word 31 across all profiles, from one static configuration. High consequence; no writes. |

The December session contains 42 accessibility snapshots: 27 profile-section views, nine profile-mode throttle views, and six scooter-wide global views. It does not show every possible hidden dialog, curve editor, dropdown value, or disabled conditional panel. Those are explicit remaining discovery work, not assumed absent.

For saved numeric values, `scripts/m365-inspection/scalarCandidates.ts` compares same-sized raw windows without Bluetooth access, including signed word/byte encodings for global controls. It returns every word/byte and scale candidate, suppresses constant-value observations, and deliberately does not resolve collisions. Use it to prioritize a future one-control Utility before/after comparison; never promote its output directly into write support.

For complete authenticated captures, use `scripts/m365-inspection/scalarCaptureAnalysis.ts`; it checks stationary status, firmware identity, overlapping replies and full requested-window coverage before comparing candidate values. It has no BLE path and only processes supplied capture objects.

## Separate command and telemetry surface

Device details, rename, region, activation, locking, automation, power/reboot/ping and custom commands need their own request/response and side-effect map. A Utility menu entry does not prove an independent command path. Battery status, pack, cell groups, specification and usage are readout groups in the [coverage matrix](PRO2_SETTINGS_COVERAGE.md); battery emulation/configuration controls remain a separate write scope.

## Acceptance rule

For each visible control and each applicable profile/mode, record the exact firmware/model scope, conditional visibility, raw field/address, encoding, units, range, labels, source captures, confidence, and independent read/write evidence. Configuration writes require a one-field mutation, full baseline and restoration readback. Unnamed or conditionally hidden controls stay explicitly unresolved. Never use a saved profile copy or whole-block write as a shortcut.
