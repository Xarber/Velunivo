# Xiaomi scooter controls

## Where to find them

In Vehicles, select the paired scooter. The only live signal meter sits below Bluetooth Connection on that vehicle’s settings page. It shows a measured dBm reading and five bars only while a valid reading from this connection is available. Scanner diagnostics and historical connection quality remain separate.

Choose **Vehicles → your saved scooter → Bluetooth Connection → Scooter controls** below the telemetry dashboard. If the vehicle has no pairing yet, select **Add Bluetooth Pairing** first. After pairing, you can also use the sliders icon next to lock and unlock.

| Control | Where to look |
| --- | --- |
| Unlock at ride start or lock at ride end | At the top of Scooter controls |
| Adjust when to allow lock and unlock | **Scooter controls → Stationary limits**. Select zero to require a complete stop. |
| Access scooter credentials while the phone is locked | On iOS, **Settings → Bluetooth → Connection & recording** and **Settings → Recording & battery** share one device-only switch. Read the warning before enabling. File exports made while enabled contain unencrypted scooter keys. |
| Automatic proximity locking and unlocking | **Airlock · Experimental**. Connect the paired scooter to enable either action. Adjust that action’s slider or tap Reset to return to level 3. |
| Exempt a saved location | **Trusted places → Add trusted place**. Choose the radius. **Also skip proximity locking** extends the ride-end exemption to proximity locking. |
| Profile names, icons and speed caps | In **SHFW profiles**, choose one of the three profiles to edit. Use **Name and icon** or open a riding mode under **Speed limits**. Editing a profile leaves the active profile alone. |
| Automatic lights | **Headlight and taillight → Turn on after sunset** |
| Diameter, speed threshold and calibration | **Wheel diameter**. **Use in editor** fills the field. Only **Save wheel diameter** writes the setting to the scooter and checks the result. |
| Activate a profile or request both lights | Expand **Ride controls** during navigation or **Recording controls** while recording a trip. |
| Recording or prompting on motion | **Settings → Recording & battery → Automatic Bluetooth recording**. Enable **Notify instead of recording** to choose a prompt. |
| Optional vehicle tracking and account sync | **Settings → X-Center ID → Manage account & data → App data**. See [account sync and permissions](features/ACCOUNT_SYNC.md). |

The profile, light and wheel editors appear after confirming a compatible Pro 2 on SHFW 3.12.4. Other scooters can still use the controls supported by their connection. Proximity, automatic locking and sunset lights start off. Manual lock controls remain available from the connected vehicle and ride screens. Lights never appear in Live Activities.

## Lock policy and trust

- The separate manual lock and unlock limits default to 2 km/h. The normal controls cover 0–5 km/h. Developer Options can extend this range through 10 km/h after a warning. Extended selections are temporary and revert when disabled or restarted. Automatic actions always use the stricter of the selected limit and 2 km/h. The speed cap and wheel editors have independent thresholds. Lights and profile selection have no speed gate.
- A measured zero from the current controller keeps the controls available for 15 s. A rolling measurement remains eligible for 3 s. Right before writing, the serialized controller operation accepts a recent reading within 3 s at or below the selected limit. Older readings trigger an on-demand read. A new measurement need not be exactly zero unless that limit is zero. The plugin verifies lock state afterward and rejects a different vehicle, simulated data or a changed session.
- This is an application threshold, independent of motor-start speed. No motor-start or Hall setting is written. Check the scooter before leaving. [Xiaomi’s Pro 2 FAQ](https://www.mi.com/global/support/faq/details/KA-84951/) describes the wheel lock. Stop safely before using it.
- Automatic unlock at ride start may reconnect a saved association. A late start does not unlock after the ride ends. Ride-end locks are never queued for reconnection. During another active ride, a finishing ride cannot request a lock. Existing ride options stay in `m365-ride-controls-v1:<vehicle ID>`.
- Lock when far away and Unlock when very close are separate, explicitly confirmed native-only options. They require a paired authenticated session and remain suspended during rides. Web Bluetooth does not provide connected RSSI here. Neither scanning nor an additional GPS watcher is started. Background operation depends on the OS running the app and delivering valid samples.
- At the default settings the proximity detector requires an approach or departure followed by three distinct signal samples spanning at least 2.2 s. Far is at most −88 dBm after seeing at least −74. Near is at least −55 dBm after seeing at most −65. A gap over 5 s or reconnection resets the transition. A sustained extreme signal does not repeatedly override manual control. Never infer success from a disconnect.
- At level 3, with recent walking evidence, three distinct readings falling by at least 2 dB each and 10 dB overall over 0.7–6 s can trigger a lock at −66 dBm or weaker. A step count arriving within 1.8 s of that last reading can complete this single decision. With no walking evidence, the early path requires two drops of at least 4 dB each, at least 18 dB overall in 0.9–6 s, from −68 dBm or stronger to −77 dBm or weaker. A rising trend of at least 12 dB over 1.2–6 s with walking can expedite a close unlock. On a new connection, walking with three sustained very close readings can also qualify. A manual lock in the same zone takes precedence. An unexpected loss after departure with no confirmation produces an in-app warning or, with local notifications authorized, a background alert. A known trusted parking position suppresses the warning. No command is saved for reconnection.
- Existing, accurate GPS walking speeds can support these transitions. **Walking detection** also lets the user grant step permission explicitly. [Expo Pedometer](https://docs.expo.dev/versions/v57.0.0/sdk/pedometer/) provides step updates on Android when available and a short recent-step query on iOS during an OS-approved execution window. Samples are discarded and never backed up or sent. Movement alone cannot authorize an action.
- [Bluetooth SIG on range](https://www.bluetooth.com/learn-about-bluetooth/key-attributes/range/) explains why walls, phone position and interference affect signal. RSSI is neither authentication nor a precise distance sensor. A paired phone in another room can still trigger an unlock. Always check the lock and use a physical lock.
- A trusted place references an existing saved place ID. The default 50 m radius can be adjusted. Ride-end locking is exempt there. Each place can also exempt proximity locking. Neither option unlocks the vehicle. At ride end the app checks the latest real position from the ride, or the OS cache on a cold start. A point from before reconnect or older than 5 s can only protect an inside stop, for up to 30 s. Proximity can use the last close position within 30 s. When needed, a bounded 6.5 s check listens for fixes from existing watchers and requests high accuracy with existing permission. It retries an invalid or ambiguous result once within that deadline. A newer reliable fix takes precedence. A fix with accuracy worse than 50 m, a simulated position or an accuracy circle crossing the boundary cannot establish that the scooter is outside. If the measured centre is in the trusted radius and the accuracy overlaps its edge, the app skips quietly. If it cannot establish a trusted stop or a clear outside position, the app skips and warns the rider. Removing the saved place removes its exception. Parking-only fixes are never sent to account tracking.

### Background AirLock

### Airlock sensitivity

The phone keeps two independent settings per paired scooter. Existing installations and invalid slider values use level 3. Raising **Lock sensitivity** lets the phone lock sooner on departure. Raising **Unlock sensitivity** lets it unlock on approach with a weaker signal, which might happen before the rider reaches the scooter. Use the lowest level that responds reliably. A wall, a bag or a hand can change the signal. Levels do not measure distance.

| Level | Sustained lock | Falling with steps | Steep fall without steps | Unlock |
| --- | ---: | ---: | ---: | ---: |
| 1 | −96 | −70 | −81 | −51 |
| 2 | −92 | −68 | −79 | −53 |
| 3 | −88 | −66 | −77 | −55 |
| 4 | −84 | −64 | −75 | −57 |
| 5 | −80 | −62 | −73 | −59 |

Values are dBm. The first three columns use the lock slider and the last uses the unlock slider. Locking requires a reading at or below its threshold and unlocking requires one at or above its threshold. The ordinary lock path must first see a signal at least 14 dB stronger than its threshold. The ordinary unlock path must first see one at least 10 dB weaker than its threshold. Adjustments leave motion evidence, timing, authentication, scooter speed guards, ride suspension and trusted places intact. A change discards pending observations and invalidates queued commands. The diagnostic meter keeps its independent scale. No value is written to the scooter.

### Background parking checks

The service attaches `proximityMonitor.ts` directly to a verified Bluetooth session before any screen has to open. On iOS, `proximityWake.ts` can retain a connection to the selected saved vehicle on a location or Bluetooth relaunch when auto-reconnect and a local proximity action are enabled. The ordinary provider takes over the same connection. This does not grant location permission, arm a second wake source or relax keychain protection. With a locked keychain, wait for the user to unlock. The optional after-first-unlock setting has separate security implications.

The normal controller cycle requests the connected peripheral’s RSSI about every 1.2 s when enabled. Immediately after stopping or on the first marked drop, an unlocked, eligible scooter can sample as often as every 450 ms for eight seconds. Sampling shares the existing serialized controller cycle and does not change the approach thresholds or request more data when locked. An unanswered RSSI request is canceled after 1.4 s so telemetry can resume. On Android the Bluetooth library uses its existing connected-device foreground service. Use the event `airlock/background-signal-received` in enabled diagnostics to distinguish a fresh background reading from a previously cached value. Only a verified lock-state read produces the confirmed event.

Entering the background, a restored central and an accepted background location fix can request a signal sample directly. The first telemetry callback after suspension and a cold authenticated reconnect also check for missing RSSI. All use the session’s same rate limit and one in-flight request. Closing the session or disabling proximity invalidates pending replies. A fresh signal with expired control evidence requests the controller's speed and lock state before any decision.

On iOS, an eligible parking check can request a [short time extension](https://developer.apple.com/documentation/uikit/uiapplication/beginbackgroundtask%28expirationhandler%3A%29) through `ParkingCheck.swift`. The process can hold one for at most eight seconds, at most once in 30 seconds. It ends early on completion, cancellation, foreground return or iOS expiration. The diagnostic events `parking-window-granted` and `parking-window-unavailable` describe the request only. An extension cannot start or guarantee a background session.

[Core Bluetooth background events](https://developer.apple.com/library/archive/documentation/NetworkingInternetWeb/Conceptual/CoreBluetooth_concepts/CoreBluetoothBackgroundProcessingForIOSApps/PerformingTasksWhileYourAppIsInTheBackground.html) can deliver work during an OS-approved window. Neither the app nor a connection guarantees a wake after a force quit. See [Apple TN3115](https://developer.apple.com/documentation/technotes/tn3115-bluetooth-state-restoration-app-relaunch-rules) and [Android BLE background guidance](https://developer.android.com/develop/connectivity/bluetooth/ble/background). On a relaunch the signal must cross the thresholds again. No actions are replayed after a gap.

## Supported SHFW operations

The independent handoff from the research branch at `14ac737` supplies measured mappings, separate from the historical [November read mapping](reports/M365_READ_MAPPING_2026-11-05.md). No Utility code, credentials or private captures are included. The supported production path requires an authenticated Mi session, a saved matching vehicle/device and serial, a verified [Pro 2 identity](https://wiki.scooterhacking.org/doku.php?id=mi365), SHFW signature and version 3.12.4. Other vehicles continue to use compatible telemetry and lock operations.

`XiaomiM365Plugin` owns the serialized UART. `pro2ShfwLayout.ts` defines the narrow mapping. `pro2Controls.ts` rechecks identity, version and charge state, reads the current value before editing and confirms with an independent read. A timeout does not repeat a write. Uncertain results disable editing until refresh.

- Profile 1–3 selection writes SHFW word 178 only. Switching while moving is allowed. A profile may change riding mode. Selecting a profile to edit in settings never activates it. Local names and a choice of 24 outline icons do not alter firmware.
- The three mode caps for each profile update only the low byte. Offered values come from the handoff or a value on that controller within the observed bounds. Editing caps requires a speed at or below the selected limit (zero by default) and no charging. Planning limits remain independent.
- Wheel diameter is global in tenths of an inch. The local adjustment slider defaults to 2 km/h, and requires a speed strictly below the selected limit, or zero speed at zero. Calibration uses a bounded window of steady, matched GPS and controller samples and multiplies current diameter by the median GPS-to-dashboard speed ratio. A stable suggestion requires at least 24 usable pairs. It can only fill the editor. Saving is always explicit.
- Both lights use bit 2 of the active profile’s lighting word. If already enabled, keep it. Otherwise journal the original state before enabling it, wait about 1.5 s, then restore only that bit on the original profile. Recovery after interruption is time- and state-checked. A conflict or long interruption requires review. Bluetooth confirms the setting, not light output. Verify the lamps and use the physical button to turn them off.
- The optional sunset trigger calculates solar elevation locally using the [NOAA solar equations](https://www.gml.noaa.gov/grad/solcalc/solareqns.PDF) and a real recent ride fix. It also handles a ride begun after dark and late connections. No weather service or added location permission. A manual activation prevents a second pulse that night.
- The app keeps profile appearance, wheel evidence, light restoration and proximity preferences local under `m365-shfw-v1` keys scoped to a digest of the scooter serial. File, account and peer backups exclude them. Clear all data removes them. Settings for power-off timers and full-profile restore are outside this release.

## Idle, motion and pairing

The idle activity uses the vehicle name, icon, recent battery, estimated remaining distance when a range source exists, and a lock action for compatible hardware. An actual motion detection may instead show **Are you riding?** or begin recording according to preferences. A confirmed credential rejection has its own warning and Retry now action. The physical headlight approval remains necessary. An automatic attempt uses the known device only, shares a single approval window with manual requests and does not discard the old credentials before a verified replacement is saved.

A foreground-started iOS vehicle activity can transition to the riding prompt and recording. [ActivityKit](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities) limits starting new activities while backgrounded. A Bluetooth event cannot guarantee a new local banner. The app can use permitted local notifications when the activity is unavailable. Android uses its ongoing notification and private action receiver. Developer previews cannot send vehicle commands.
On iOS 17 and later a vehicle intent requires authentication and an active matching activity. A tap can wait in memory up to five seconds for the app to claim it once. The intent stays alive for at most nine seconds for the controller response. The app checks the controller speed and lock state and refreshes expired readings after suspension. No pending action is saved for reconnection. These limits cannot force iOS to execute background work.


In **Developer Options → Live Activity tests**, select Connected vehicle and turn on Pairing required to replace the battery, range and lock controls with the repair message. Are you riding? has only the vehicle icon and optional lock. Shared trip shows viewer distance and time remaining. Regroup and join requests apply only to navigation and recording. Test targets are isolated from real operations.

## Verification boundary

Use a parked, attended scooter with no competing Bluetooth client. Read and save original settings externally. Exercise one setting at a time, independently check the displayed value and restore it. Check the actual front and rear lamps, button control, lock readback, disconnect recovery and authenticated lock-screen actions. Exercise simulated motion and threshold boundaries using fixtures. Do not test wheel lock by riding. Protocol fixtures and historical research reports do not certify new app writes or native background behavior.

### Starting profile and activity shortcut

The optional **Ride start profile** in the vehicle’s SHFW controls stores two distinct slots with that controller’s local preferences. A real navigation session or manual or automatic recording offers one opportunity in its first 20 seconds to select the starting slot. Already active, disabled, manual selection, charging, recovery or a failed switch consume that opportunity. Late connections and later reconnects cannot override a rider’s selection. The opportunity ends at ride teardown. During that brief window the hook subscribes to the controller’s initial inspection so it can apply the default before another GPS or Bluetooth event.

When enabled, private connected-vehicle, ride-prompt, navigation and recording activities offer the start slot, or the alternate slot when the start slot is active. The other two active slots, including the third slot, always lead back to the start slot. The shortcut is independent of the existing three-way in-app control. The native action identifies the expected session, vehicle and both slots. It must still match when the command runs. A stale tap cannot blindly toggle a changed profile. No operation is accepted from a URL, a shared viewer or a test preview. Readback is required. Test real background delivery on iOS and Android separately.

### Locked-phone protection

Vehicles → select a paired scooter → Bluetooth → Airlock → **Require Velunivo open to unlock**. The switch is stored on this device for that controller. Enabling automatic proximity controls warns that someone carrying a locked phone near the scooter could unlock it. With protection on, new close-range samples have to arrive with Velunivo active. The app checks again at the actual write. Airlock locking, trusted places and other ride features stay independent. The switch is off on existing installations.

A protected iOS Live Activity unlock requires device authentication, opens Velunivo and goes through the same short-lived, verified intent as other lock actions. On Android the private notification action opens the app and submits the request only to an existing listener. A public URL never sends an unlock command. A missing or saving preference requires foreground access. Check both foreground and locked-phone behavior with a paired controller before relying on proximity controls.

### Short connection interruptions

An unexpected radio loss on a paired vehicle retains its existing idle status for six seconds if automatic reconnect is on. Both foreground and background use the same deadline. Android uses notification timeout. On iOS, the native update requests a bounded expiring task and dismisses only a matching, still-reconnecting Activity. Reconnection or promotion cancels it. This is best effort if iOS kills the process before delivering the disconnect. The timer starts at the loss and includes connection and authentication retries. While reconnecting, the phone shows the vehicle name and a connection message without readings, profile or lock actions. Recovery updates the same Live Activity with current data, avoiding a new start from the background. Temporary motion prompts can give that instance back. A recording that already took over the instance keeps it. Manual disconnect, disabled status, unpairing, vehicle changes and a full timeout end the idle status. Rejected credentials take priority. After a longer gap iOS may need the app back in the foreground to start a new Live Activity. Active navigation and recording have their own lifetime.

Use **Developer Options → Live Activity tests → Connected vehicle → Reconnecting to Bluetooth** to preview the noninteractive state. The preview has no real control targets.
