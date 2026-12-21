# Pro 2 SHFW 3.12.4 configuration research, 21 December 2026

This research applies to the owner's Xiaomi Pro 2 running SHFW 3.12.4. It is not a production implementation or evidence for other versions. The local probe used the existing authenticated connection. It sent independent SHFW word writes and separate reads. Write acknowledgements timed out, so outcomes below rely on reads. A setting's stored value changing is not proof of its physical behavior, the validity of every possible value, persistence across reboot, or compatibility with another scooter.

## Address conventions

Profile base word addresses for profiles 1, 2 and 3 are respectively 1, 60 and 119. Add the relative offset in the table to the selected base. A word is two bytes in little-endian order. `lo` is the lower byte, `hi` the upper byte, and `bit n` is bit n of the 16-bit word. Preserve other fields when modifying a shared word. Curves contain four consecutive unsigned words scaled by 0.01 A per unit. Field names and locations were observed against the SHUT editor and the independent reads; behavioral claims remain qualified below.

| Relative offset | Storage | Candidate field |
| --- | --- | --- |
| 0–3, 4–7, 8–11 | four words each | Eco, Drive and Sports throttle curves |
| 12–15 | four words | Brake curve |
| 16, 17, 18 | lo / hi | Sports, Drive, Eco speed limit / smoothing |
| 19 | lo / hi | Motor start speed / brake boost |
| 20 | lo / hi | Brake-light driving / braking frequency, encoded with inverted 125 offset |
| 21 | bits 0,1,2 | Button swap, no power beep, always-on headlight |
| 21 | bits 5,6,7 | Eco, Drive, Sports speed-based mode |
| 21 | bits 8,9,10 | Cruise speed-based, variable speed, throttle position |
| 21 | bits 11,12,13 | Field weakening for Sports, Drive, Eco |
| 22 | lo / hi | Idle dashboard data / speed dashboard data |
| 23 | lo / hi | Alternating dashboard data / battery-bar data |
| 24 | lo / hi | Cruise mode / activation sound |
| 25 | lo / hi | Cruise delay / deactivation sound |
| 26 | lo / hi | Mode on profile entry / entry sound |
| 27 | lo / hi | Brake minimum speed / overshoot current |
| 28 | lo / hi | Cruise speed change time / automatic braking |
| 29 | lo / hi | Field-weakening start speed / start current |
| 30 | lo / hi | Field-weakening variable current, scaled by 10 / brake-light smoothing |
| 31 | lo / hi | Maximum field current / maximum torque current |
| 32 | lo / hi | Field-weakening torque compensation / Sports acceleration boost |
| 33 | bits 0–8 | Negative start; Sports, Drive, Eco modulation; automatic field weakening; inverted DPC smoothing; disable Eco, Drive, Sports |
| 34 | lo / hi | Brake-light driving / braking mode |
| 35 | lo / hi | Brake-light driving / braking mode with headlight on |
| 36 | lo / hi | Continuous positive battery-current limit / automatic field-current rise limit |
| 37 | lo / hi | Power-button single / double action |
| 38 | lo / hi | Power-button triple / quadruple action |
| 39 | lo / hi | Eco / Drive acceleration boost |

## Global words

| Address | Candidate field |
| --- | --- |
| 178–185 | Active, boot and physical-trigger profile selections |
| 186–197 | Three custom profile trigger records, four words each |
| 233–235 | BLE, DRV and BMS version override words |
| 236 | Cruise speed, write attempts did not persist |
| 237 | Error-selection flags, bits 0–7 |
| 238–240 | SHFW version metadata, read only in this research |
| 241 | PWM frequency in low byte |
| 242 | Speed-control Kd / inverted lower limit in low / high byte |
| 243 | Speed-control Kp / Ki in low / high byte |
| 244–245 | Brake and throttle Hall endpoints. Owner prohibited writes |
| 246–249 | Tail-light brightness, normal shutdown, locked shutdown, wheel size |
| 250–253 | BMS emulation configuration, ADC voltage, capacity, cell minimum / maximum |
| 254 | Global behavior flags including charging, zero-throttle, brake light, key switch and motor option |

## Evidence and limits

The active task ledger records the tested profile words, flag masks and global fields, including interruptions. Trials used a baseline read, a small target mutation, a fresh read, restoration, and a fresh restoration read. Before a batch-helper correction, a timed-out read could leave previous response text on screen. Those early individual claims are provisional unless separately corroborated. The final authenticated survey matched all 254 profile and global words in the saved pre-test SHUT snapshot. It returned 26/26 configuration blocks and 5/5 battery blocks. A later survey did not provide an ordinary riding-mode sample, so it cannot establish a current mode. Raw snapshots stay in the owner's private context folder.

The motor start speed was tested only 2→3→2 km/h. The negative-start flag was not tested because the owner prohibits motor start below 2 km/h. Hall fields were never written. All controller and braking trials were stationary and do not measure riding behavior. The owner should check the scooter's normal controls and configuration before riding after experimental testing.

Raw custom-trigger storage was exercised with individual nibble changes and restoration. That does not verify each button sequence, gesture code, or full profile-copy operation. The BMS emulator selector and individual parameters were changed and restored as stored values, without testing actual battery-emulation operation. Device details, rename, additional commands, full enum semantics, actual lamp state, current control while riding, reboot persistence, transport interruptions and write acknowledgements require separate evidence. Cruise-speed word 236 remained zero after attempted values of 1 and 1000. Treat it as unverified, possibly runtime-controlled, without assuming why.

No production integration, firmware flashing, or deployment was performed. The probe's per-request notification subscription and intermittent missing responses caused several interruptions. A successful response status and matching request address must be checked before interpreting the displayed output. The research probe now has explicit Hall, minimum motor-start and negative-start guards; these do not establish that other settings are safe or suitable for production.

## Independent profile decoder

`scripts/m365-inspection/observedConfig.ts` independently decodes the observed profile and global layouts into candidate values, flags and curves. It has no write or Bluetooth path and is not connected to production. `verify-observed-config.ts` accepts a private SHUT comparison snapshot path, validates that each profile has 69 distinct observations and the global section has 51, and compares all 258 decoded values without printing the user's settings. On the 21 December restored private snapshot it returned 207 profile matches and 51 global matches, zero mismatches and complete coverage. A synthetic unit test checks byte order, masks, scaling and malformed input. This comparison checks consistency with the SHUT editor capture, not physical riding behavior, support on other firmware or all possible enum values.

## Further live write trials with the updated probe

After restarting and reloading the probe, the owner reconnected using the saved pairing. A stationary baseline showed Profile 3 and Sports. Separate target and restoration reads confirmed the normal timeout 30→31→30, the cruise delay and mode fields in all three profiles, the three cruise flags in all three profiles, both cruise-sound fields, profile-entry mode, power-beep flag, battery-bar display source and always-on-headlight flag. The active profile headlight trial physically illuminated both lamps, as reported by the owner; disabling the flag did not switch them off, and the owner switched them off with the power button. This is a one-way lamp-on behavior, not proof of remote lamp-off control.

A post-trial survey returned 26/26 configuration blocks and 5/5 battery groups with one retry. All 254 configuration words matched the earlier private baseline. The controller read Sports, active Profile 3, and timers 30/0. Snapshot `velunivo-pro2-inspection-1797882000751.json` is private and is not included in Git. These checks do not prove physical behavior of cruise control, profile-entry enums or all values. Write acknowledgements continued to time out; an occasional read also timed out. No Hall writes or motor-start changes were sent.

After that survey, Sports smoothing and idle-dashboard settings were independently written and restored in all three profiles, with separate readbacks. A stationary runtime mode trial independently read Sports (2), wrote and read Drive (0), then restored and read Sports (2). Visual dashboard confirmation remains pending. These subsequent settings have individual restoration reads; a new full survey remains due.

The rapid Sports→Drive→Sports test did not produce an observed dashboard change; the owner thought it may have been too fast. The local research trial was changed to hold a successfully read target for five seconds. Its first Drive trial read the target but the automatic restoration read timed out. A separate recovery command was then sent and independently read back Sports. Owner dashboard observation is pending. The timeout remains a transport/reliability limitation; do not treat the first automatic restoration as verified.

The owner watched the five-second trial and reported no visible dashboard mode change; it remained on S after recovery. The independent register changed, but a working dashboard mode switch is not established. Investigate separately before presenting mode switching as functional.

The owner observed a physical dashboard change to Drive during a Profile 3→2→3 trial; it remained on Drive after the independent controller mode read returned Sports. Thus the raw profile operation can coincide with a real mode change, whereas the tested controller Sports write/read did not restore the dashboard display in that trial. Manual restoration to Sports was requested and awaits confirmation. Do not equate this register's readback with verified dashboard state.

The eight global error-selection bits were independently set and restored to zero with matching reads. Fault behavior was not tested. After further profile-field trials the final survey returned 26/26 configuration blocks and 5/5 battery groups without retries, and all 254 configuration words matched the saved baseline. The owner manually restored the dashboard to Sports following the profile trial.

An older community [M365 register map](https://github.com/CamiAlfa/M365-BLE-PROTOCOL/blob/master/m365_register_map.h) labels controller register `0x75` as read-only for Eco. It predates this Pro 2 SHFW firmware and is not authoritative for its mode implementation, but it reinforces the need to keep the direct mode write experimental after the observed dashboard discrepancy. Do not copy this source into Velunivo or infer a dashboard mode-write command from it.

A later SHUT comparison showed Profile 2's brake curve editor returning to Auto when the card was reopened after selecting Advanced. In the same session, Sports throttle was switched to DPC to inspect its Auto/Advanced editor, then returned to Speed-based. A subsequent independent full survey found only Profile 2 word `0x51` differed (`0x03e2` baseline, `0x00e2` after SHUT); this cleared two candidate cruise flags. Because the editor operations were not isolated from each other by intermediate surveys, their individual cause is unknown. A raw write restored `0x03e2`, its independent read matched, and a complete final survey matched all 254 baseline words. This is evidence against assuming SHUT preserves unrelated packed fields; it does not prove which interaction caused the change or that editor selection is wholly local.
SHUT 4.3.1 build 80's battery page simultaneously displayed individual cells near 3.9 V and summary readings near 4.9 V with a purported 8.8 V spread. The screen was observed after refresh. These values are internally inconsistent; no hardware fault can be inferred from them.

Each nibble of the controller version-override word `0xea` was individually changed, read, and restored; the separate ordinary firmware response tracked all four changed values. The last full configuration survey matched all 254 baseline words. SHUT component labels, the enable toggle and full range remain unverified.

All four nibbles of the Bluetooth and battery version-override words were separately changed and restored, with independent stored-word reads. During one battery override trial the BMS's own firmware response remained `0x0126`, so those must not be conflated. The final survey matched all 254 baseline words. Neither enable/disable semantics nor UI component labels were established by these tests.

SHUT's three version-override switches were turned off together, and the independent probe read each corresponding word as zero. The probe restored the original words, then independently tested zero→original for each override with matching reads. The full survey matched all 254 baseline words. This establishes the tested off/original-on cases, not all version encodings.

The observed SHUT ADC reset displayed 28.36 V; a probe read found the corresponding global word `0xfb` at 2836. SHUT displayed the manually re-entered 56.52 V but the next independent read still returned 2836. The probe restored the saved 5652, then separately tested 2836→5652 with independent reads. The final survey matched all 254 baseline words. This tests the stored value on this scooter, not reset side effects or defaults for other devices.

With the owner's dashboard observation, entering Profile 2 produced Drive with entry code 0, Eco with code 1, and Sports with code 2 in separate trials. The owner confirmed Profile 3's code 3 was configured Last used; returning to Profile 3 preserved both Eco and Sports in those trials. The temporarily changed Profile 2 word and active Profile 3 were restored, and all 254 configuration words matched baseline. This is a tested profile-entry pathway, not verification of an independent direct mode command or of safe production use.

A profile-based mode round trip was also physically observed by the owner: Profile 3/Sports→Profile 2/Drive→Profile 3/Sports. The probe temporarily set Profile 3's entry byte to Sports before re-entry, then restored Last used and verified the original profile and entry word. The final survey matched all 254 baseline words. This is a multi-step workaround with temporary profile changes, not a direct mode-write command; interruption handling and production safety remain unverified.

The owner physically selected Profile 1 with brake–throttle–throttle and Profile 2 with brake–brake–throttle; separate active-profile reads confirmed both. The unchanged candidate custom records were `[0x2101, 2, 0, 0]` and `[0x1102, 2, 0, 0]`, respectively. Four dashboard-button presses then selected Profile 3 from Profile 2, whose quadruple-action byte was 6. These observations support only those particular gestures and records. Following a profile-based restoration to Sports, the owner confirmed Sports and both lights off. All 254 configuration words matched baseline; one of the five battery groups did not return in the final survey.

For a controlled trigger follow-up, Profile 1's trigger word `0xbb` was temporarily changed from 2 to 1 and read. The owner performed brake–throttle–brake; the probe read Profile 1. The original trigger word and Profile 3 were restored and read, and the owner confirmed Sports and lights off. The final survey matched all 254 baseline words. This tests that specific third-action substitution only.

Further stationary trigger trials changed the first record's target from 1 to 3, making brake–throttle–throttle select Profile 3, and separately changed its first two action nibbles so throttle–brake–throttle selected Profile 1. Both original words and Profile 3 were restored; the owner confirmed Sports and lights off. The final survey matched all 254 baseline words. These observations support the tested target and action positions only; they do not prove every possible action or combination.

A SHUT-only comparison in originally empty custom slot 3 used target Profile 3 and the inputs single button, double button, brake. The probe read `[0x4303, 1, 0, 0]`, reproduced the two nonzero words by independent writes, and restored all four words to zero. SHUT's two-input submission had not closed; the owner explained that at least three inputs and a trigger profile are required. No physical button-action gesture was tested. Final survey matched all 254 baseline words. SHUT displayed an existing three-action trigger as Off with two actions, so its rendering of that saved record must not be treated as authoritative.

Subsequently, the owner physically performed single dashboard press, double press, brake with slot 3 set to `[0x4301, 1, 0, 0]` targeting Profile 1. They observed a profile switch; the probe read Profile 1. The button presses also switched mode and turned on both lamps. The slot was restored to four zero words and Profile 3 selected; the owner restored both lamps off and confirmed Sports. A final survey returned 26/26 configuration blocks and 5/5 battery blocks with one retry, and all 256 entries in its configuration word map matched the saved baseline. The Profile 3 variant remains a SHUT comparison, not a separate physical test.

The owner then performed brake, throttle, single dashboard press with slot 3 temporarily set to `[0x2101, 3, 0, 0]` targeting Profile 1; an independent read showed Profile 1. The slot was cleared, Profile 3 selected, and the owner confirmed Sports and both lamps off. A 26/26 configuration and 5/5 battery survey with one retry matched all 256 baseline word-map entries. The write acknowledgements timed out, so the separate reads are the evidence of the resulting values.

SHUT's Profile 2 brake-curve builder displayed a linear curve with a maximum of 20 A. Applying it while Profile 3 remained active changed only `0x48`–`0x4b`, from 1000/2000/3000/4000 to 244/488/732/976. Four independent probe writes restored the baseline values, each verified by a separate read; the complete final survey matched all 256 baseline word-map entries. This isolated comparison associates the four words with the builder output but does not prove a general current conversion, all curve shapes, runtime braking, or editor-mode semantics. Write acknowledgements timed out.

In a separate follow-up, the probe independently wrote each of the four SHUT-observed values, verified it, then restored and verified its original before moving to the next word. All four succeeded. A final complete survey matched all 256 baseline entries with zero retries. This verifies storage and restoration of the specific observed points, not physical braking behavior.

For Profile 2 Sports throttle, SHUT was switched to DPC, a displayed linear 22 A curve applied, and speed-based mode reselected. SHUT then showed 12 A max power rather than the original 30 A. The initial full probe survey timed out; a targeted read returned `0x44`–`0x47` as 294/588/882/1176 against baseline 0/0/0/3000. Each original was independently restored and read. A full survey revealed `0x51` had changed from `0x03e2` to `0x00e2`; that word was restored and read, and a subsequent full survey matched baseline. The probe then independently wrote and read each observed point, restoring and rereading each original; another complete survey matched all 256 baseline entries. The combined SHUT actions do not isolate the cause of the shared-flag change, establish general scaling, or verify physical throttle behavior.

In SHUT's Profile 2 brake Advanced editor, the first point initially displayed 10.00 A. After entry of 11, it unexpectedly displayed 5.88 A and the graph changed. A complete independent survey showed four changed words `0x48`–`0x4b`: 588/976/1464/1952 versus baseline 1000/2000/3000/4000; no other word-map differences. Each baseline word was restored and separately read. The final complete survey matched all 256 baseline entries, with two retries. The observation does not establish whether the typed value was accepted or why the remaining points changed.

For a separate display correlation, the probe wrote `0x48` = 1100 and read it; SHUT's Profile 2 brake Advanced editor showed the first point as 11.00 A. Its baseline raw value 1000 had displayed as 10.00 A. The probe restored 1000, independently read it and obtained a complete final survey matching all 256 baseline entries with zero retries. The two observed points do not establish the full value range, other point scaling, or physical braking behavior.

In a subsequent comparison, probe-written Profile 2 brake words `0x49`–`0x4b` = 2100/3100/4100 displayed as 21.00/31.00/41.00 A at points 2–4 in SHUT. The probe restored and read the baseline 2000/3000/4000, with one timed-out first read retried successfully. A final complete survey matched all 256 baseline word-map entries, with three survey retries. This supports those specific display correlations, not the full range or physical braking behavior.
