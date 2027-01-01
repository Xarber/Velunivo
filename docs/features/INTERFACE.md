# Everyday interaction patterns

Velunivo retains the system tab bar, native map controls and existing accent rewards. Shared presentation lives in `src/components/ui.tsx`, `PressMotion`, `MotionView`, `GlassSurface` and `WebMotion`. Keep geometry on the parent and animate content or press feedback. Never key a map, focused field or scroll container by a clock value, focus transition or sensor reading.

- Taps commit on release. Native press styles resolve before entering Reanimated, including the primary button fill. Labels can wrap and icon controls have a 44-point minimum target. Determinate progress updates only the fill and accessible value. Indeterminate loading suspends its sweep outside the foreground.
- Reduced Motion and Reduce Transparency share one native observer per preference while in use. Late reads cannot undo newer events. Reduced motion keeps direct highlighting and removes scale, sweep and entry displacement. Native glass uses regular material where available and opaque surfaces for reduced transparency. Web has focus-visible outlines, pointer-specific hover, reduced motion and solid fallbacks under increased contrast or reduced transparency.
- Automatic language resolution reads the device once per language change or foreground notification. Explicit choices avoid the native locale reader. Labels stay readable in the selected system or app language.
- Web rows with secondary text use both visible lines as the accessible name. This keeps names in sync with translations. Decorative symbols stay out of speech. Native rows keep the title and hint separate.
- The [map guide](MAPS.md) covers rendering costs, viewport hints and ETA updates. For validation, exercise narrow screens, large text, light and dark themes, keyboard-only navigation, changed accessibility settings, and returning from a backgrounded ride. Browser checks do not replace UIKit, MapKit or Android verification.

## Explore

The small sheet gives both planning and recording a visible text label when no route is selected. The planner keeps its title and close action above the scrollable form. The information button reveals optional help inside that form, leaving safety messages and the route choices visible. Departure scheduling and map or address selection share the same stop list. Keyboard insets belong to the form on iPhone, never the tab navigator.

The drag area uses `src/core/sheetGesture.ts` on native and web. Direct manipulation moves the header by at most 16 points with progressive resistance. A significant vertical release commits once, while a tap, cancellation or predominantly horizontal movement leaves the panel alone. Reordering works with a drag or the keyboard. Reduced Motion suppresses displacement and retains the same actions.

## Settings directory

X-Center ID is the first entry. The search field filters the directory in place and shows a labeled destination for individual settings. Search indexing runs on the first non-empty query per language or plugin visibility change, retaining the existing aliases and adding section titles. Hidden plugins stay out of both the index and navigation. The directory never owns account or recording state.

The General page presents units and language as single-selection rows. Deep links carry the same section and optional anchor identifiers. Initial positioning respects Reduce Motion and does not scroll again each time a setting changes size. The version entry and its Developer Options gesture remain separate from search.

## Vehicles and menus

Garage cards and the in-ride picker share one icon and summary. The selected garage entry has a checkmark. The picker shows the current vehicle once in its header. Its list contains only alternatives, with the first one reachable by Tab. With no alternatives, the header stays visible without a disclosure arrow. Vehicle photos, the two stock transport symbols, and custom icons have the same bounded footprint. The two speed limits wrap with their units.

`src/bluetooth/batteryDisplay.ts` selects rounded percentage, charging and simulation state from fresh dashboard readings. The UI can reuse the same result for unrelated packets. Private vehicles fall back to their own dated reading and an explicitly separate manual estimate. The rental and hidden telemetry preferences are respected. This does not change logging, pairing, the sensor stream, or charge estimation.

Vehicle creation and sharing use the same bottom action list with safe-area padding, a scrolling body and a separate Cancel action. Check the short landscape layout with large text as well as keyboard and screen-reader access.

## Library

The main Library keeps its section order even when empty. An empty row opens the place editor, route list and GPX importer, recordings, memories or offline options. A section header always opens its collection. Only collections with more than three entries show “Show All” and the fourth action card. Card width uses measured content space (including the current safe area) and font scaling. Whole cards act as buttons.

Ride, memory and download changes refresh independent readers. Multiple events during a read invalidate that result and request just one fresh read. Blur unsubscribes and ignores late completions. A failure keeps other collections and the previous visible data usable. Sample memories never borrow a real trip at the same time. Preview cards reserve their final dimensions. Native lists observe the visible rows and horizontal rails. Web cards use an intersection observer. Both use a simplified version of the saved track while waiting for imagery. See [Library map previews](MAPS.md#library-map-previews).

### Local display data

The last map center and remembered battery samples remain device-local presentation data. Explicitly clearing the app from the existing confirmation flow now clears both their stored and in-memory values after disconnect. A stale asynchronous map read cannot restore the cleared coordinates. Normal navigation, upgrades and switching tabs never invoke this reset.

## Narrow browsers and keyboard navigation

On the browser's portrait Explore map, `browserToolbar` uses the sheet's measured height to fit all the map tools above it. A full-height column turns into a horizontal row if necessary. With very little space, the row sits immediately under the header and replaces the passive pre-ride labels. Closing the sheet restores the usual placement. This does not move the iOS system accessory, active navigation controls or the landscape toolbar.

`choiceInput` adds browser radio semantics to grouped selections. Tab reaches the current choice. The arrow keys move and select within the group, Home and End reach its limits, and Space activates a choice. Picking a ride vehicle returns web focus to the chooser. Native controls continue to expose their selection through `accessibilityState`.

## Library details

`LibrarySection` windows saved places and trips. `LibraryTrip` keeps the preview, distance, duration and primary actions visible. The title’s ellipsis reveals endpoints, fixes and secondary actions inline, with the original delete confirmation. The GPX action for saved routes requires Developer Mode. Missing battery data stays absent and simulated telemetry remains labeled.

`useCollection` refreshes a list only when its screen has focus and coalesces bursts per source. List errors and a successful empty result have distinct states. Memories use the same path and overlapping rider photos as the Library overview. Sample entries never borrow a real track. Opening a memory is still full replay, and backing out no longer reopens a link on the next recorder update. The recording setup keeps the Overpass location disclosure visible.

### Reading ride history

Concurrent readers of the same archive revision reuse a pending summary scan. Each gets its own array and the existing shared immutable records. Any queued write or exclusive edit, live-session change or external ride revision invalidates that in-flight read for later callers. The storage reader shares only concurrent work. Screens may also reuse a complete and current [presentation snapshot](STARTUP.md) until an edit, external storage event or foreground check invalidates it. Sync and live-history subscribers still receive every checkpoint. Result-only consumers such as maintenance, battery curves and pace estimates wake for completed rides and edits.

The store waits for the selected vehicle and ETA preference before reading samples. In archive order it skips other vehicles and incompatible caps before opening tracks. It stops at 20 qualifying results, using the same speed tolerance as `learnedPace`. A weak cache keyed by the summary object keeps unchanged results while allowing a replacement with the same sample count. Missing or partial sample reads are skipped without being cached. No new fields, telemetry, retention or transfer behavior are required.

## Statistics and charts

The profile statistics and Library insights screens share a compact selection strip and distance summary. Periods use the local calendar. Statistics include saved non-recording rides with usable distances. A distance without a valid matching elapsed time counts toward distance but cannot raise average speed. Vehicle bars express shares of the selected distance. The all-time scratch count never changes scope with the period.

Insights use completed rides with at least two fixes, positive distance and valid duration. The Library entry needs three qualifying rides. Each trend view needs two, and each vehicle pace row needs three. Pace includes stops. The active vehicle filter is local to this screen.

`core/telemetryPlot.ts` prepares the line used by insights, vehicle trends and per-ride analysis. It keeps first, last, lowest and highest samples per pixel without changing the saved data. Invalid observations and gaps larger than the chart’s continuity window break the stroke. Taps resolve to the closest actual reading and move the cursor in all charts. A missing measurement at the selected time remains missing. Arrow keys, Home and End on web and native adjustable actions select readings. Changing the cursor does not regenerate the line or recompute the trip totals.

## Profile, challenges and the garage

The profile keeps the rider name and photo together. Photo actions sit below them. The ride statistics and exploration controls lead to their own pages. Group preferences and memory permissions keep their settings search anchors. The vehicle summary shows the existing charge and its source above the relevant controls. Only vehicle detail mounts the Bluetooth signal indicator, which observes the selected vehicle's signal and expires stale readings.

The achievements page separates previously earned milestones from goals in progress. Progress uses actual values and a labeled progress bar. Already earned weekly goals stay in the earned group when a new week starts. The daily destination stops requesting a location when it is available or the page loses focus. No new location permission is requested. An unchanged award set does not cause a write or a second notification. A failed read cannot silently reset awards.

Rewards share one group layout across the user's rewards and developer preview, with prices, locks, preview artwork and checkmarks. The selection rule for three badges and the two automatic milestones is unchanged. Preview mode never grants themes or avatars. The best day is computed only once the insight is unlocked and ignores approximate visits. A single date is formatted for display after the comparison in local calendar time.

## Contextual help

The native information panel accounts for safe areas and Reduce Motion. When closed it has no modal, animation subscription or window listener. Both clients use the same scrollable text and named close button. Web still opens a preview after a one-second hover. A press pins it until the reader closes it, presses Escape, clicks or focuses outside, or scrolls the trigger out of view. A scroll immediately following a keyboard focus change repositions the panel instead of closing it. Repositioning is coalesced once per frame and leaves keyboard focus alone. The placement helper uses the side with room and falls back to a viewport inset in short landscape windows. Scrolls within the panel no longer count as page scrolling.

## Telemetry and battery load

Ride analytics loads the active track once for measurement analysis and the sensor audit. A single ride can show diagnostics even when older rides are unreadable. The automatic peer comparison opens at most ten other saved rides on the same vehicle and skips the scan when the minimum conditions cannot be met. Manual selection stays available. A ride's temperature and charge medians are computed once within each matching pass. These comparisons describe associations under similar conditions, not causes.

Line and scatter charts share keyboard and assistive increments. The two axes, translated units and time of a selected pair stay linked to the original sample, including repeated positions. A single round-capped path paints distinct two-point cells, suppressing overdraw. This is a scatter plot, not a density chart. Data gaps remain gaps. Vehicle curves have labeled bars and comparison details that wrap independently. Historical trends keep only small per-ride points for pagination. The WeakMap keys use the immutable summary references supplied by the archive. Reloading, switching vehicles, changing analysis settings or importing data starts a new reader.

The navigation battery estimate uses remembered charge only for eligible disconnected vehicles. Invalid readings, assumed charge and expired measurements never train an estimate. A confidence check on the latest 30 Bluetooth summaries precedes raw track reads. Matching consumers share one curve. Changing vehicle or importing data invalidates the displayed curve immediately, and abandoned work stops between track reads. Locking thresholds, scooter commands and live sensor polling are unchanged.

On the web, a preview groups the route picture with its compact, interactive provider attribution. Library tiles place the map above the touch area with pointer events enabled only for the credits. Opening attribution should leave the tile in place. The surrounding tile still opens its route or memory. Filter hover uses a contrasting neutral background and reward labels preserve the visible name and cost for voice control. Native tiles continue using the original touch and accessibility structure.

## Playback in Library

The route map fills the viewport behind the iOS tab bar. `ReplayDock` places the sheet in `NativeTabSafeOverlay`, just like Explore. The overlay ends above the native tabs and any attached map toolbar. The same inset reduces the maximum sheet height and adjusts the camera. Only the full-height background extends underneath the bars. A tab bar that already consumes layout space needs no extra gap.

Recorded rides and Memories share `ReplayDock`, which uses the same `ExploreSheet`, `SheetGrip`, and `useRideSheetStops` as Explore. The measured player is the minimum height. The Memory header reserves space for the separate 3D and satellite buttons, allowing a second line for the source label on narrow phones. The middle position shows both the route and the first details. Dragging farther fills a portrait phone while leaving Back above the controls. At 700 points and wider, or in landscape, the full panel stays in a floating left column. Short displays merge the upper two positions when they are too close. The map uses the measured tab and camera insets. The panel refits the map at rest and hides covered map actions from keyboard and assistive navigation.

The shared gesture uses upward travel to raise the panel before scrolling bookmarks, telemetry or riders. Scrolling back reaches the beginning of that list before lowering the sheet. The grip and chevron also work without dragging. `ReplayTimeline` keeps speed, seek and playback controls above the list. On short landscape windows it puts the timestamps next to the slider and moves the name beside Back when necessary. A horizontal or diagonal seek on the browser slider stays on the slider. If the display rotates mid-expansion, the new layout honors the button command. Rotating back from a two-position landscape panel restores the map and the middle position. The native slider commits on release. The web range control also supports arrows (5 seconds), Page Up and Page Down (30 seconds), Home and End.

When there is room, one Memory clip stays alongside the player in landscape and below it in portrait. It keeps playing when the panel folds. Multiple clips and clips that cannot fit on a short screen use the scrolling region. Where the map actions fit alongside Back they remain there. Smaller screens put them in the list. The playback clock stays independent of sheet geometry.

`useReplayClock` uses monotonic deltas at a maximum of five updates per second. It pauses on blur, background and completion. Returning to the screen does not resume media automatically. Recorded positions and telemetry remain historical. The replay has no mapped road restriction data, so it leaves out the permanently unknown speed-limit sign. Live guidance is unchanged.

`prepareReplay` in `src/core/rideReplay.ts` yields every 256 samples and shares static capability descriptions across frames. The optional scratch overlay can finish independently. A missing scratch archive does not prevent playback. `readMemoryPoints` reads only the selected memory in batches of 32 location chunks. It ignores locations outside the recorded roster and invalid coordinates, reports missing points, and preserves the archive. Media and positions use the same local track clock. On web the player releases its media URL even if a pending read completes after a seek or screen change. No new location or Bluetooth permissions, storage formats or sharing options are involved.

### Recent rides in the Library

Recorded ride previews include a localized date to distinguish repeated trips. Both recent cards and full history use `libraryBattery` for the percentage used. Explicit manual reports from older archives remain readable even when the feedback flag is missing. Skipped, pending, simulated vehicle and out-of-range readings are left out. Hidden Bluetooth percentages stay hidden in both lists. This is a presentation rule and does not change stored rides.

### Scrolling choices and analytics

A scrolling set of options offers an extra paging control only if the labels exceed the available width. It exposes the first partially hidden option and returns to the beginning at the end. Moving the view never selects a different time range or series. Selecting a label reveals only the part that was off screen. Keyboard arrows, Home and End select options, and Reduce Motion disables animated scrolling. The analytics overview and insight screens use shared icon and value rows. Report values keep their original precision and use the selected language’s number formatting.

### Settings search

Settings keeps X-Center ID at the top when browsing. A non-empty search moves results up to the field, temporarily hiding the overview, installation, update and version surfaces without unmounting them. Clearing restores those surfaces and the grouped list. Search supports the X-Center ID details page and remembered charge in Recording & battery. A single result opens with the keyboard Search / Enter key. `scripts/test-interface.mjs` checks the field, hiding and restoring unrelated content and the two return paths.

### Short windows and native input

The planner and download selector measure the map above the tabs and use the keyboard frame to limit the sheet. Ordinary Android forms use `FormViewport` in `KeyboardPage.tsx` inside the page safe area. It measures the part still covered by the keyboard so a window already resized by the system loses no extra height. Android inputs stay in place instead of switching to the system full-screen editor. Ordinary iOS scroll views own their keyboard insets. The download selector instead fits the keyboard frame once, with Back pinned outside the scroll view while editing. If text size or available height leaves too little room for a header, Back sits beside the field. The map crop stays put. Keep native tabs outside both mechanisms. On short screens Settings scrolls to the search field again when the account header collapses. Planner fields reserve room for the first suggestion when possible.

Landscape onboarding uses the space beside the preview for the first explanation. Text comes first when the display or font scale makes a split impractical. In shared trip invitations, `sharedTripLayout` fits the map to the right of a single scrollable column on short phones and wide displays. A spectator still has to choose to connect. The Scratch map, memory replay and ride return action use both side insets. The weather surface stops above the measured tab strip.

When there is no position yet at the beginning of a recording, the replay map fits the recorded route into the area clear of the controls. On Android, the initial MapLibre camera and subsequent bounds updates share the same panel insets. Following begins with the first fix. An explicit pan keeps its camera. If the measured landscape panel is shorter than 206 points, the ride or Memory title shares the source chip above the panel. The clock moves onto the playback speed row so the full-width scrubber and all playback buttons fit before the scrollable details.

Settings search keeps typing in the native field while the account header collapses and results move up. The search index listens for text changes. Clearing resets both the native text and the filter. Web uses a controlled input.

The shared iOS replay timeline accepts a tap anywhere on the track as well as a drag. A tap uses the same native sliding callbacks for recorded rides and memories. It pauses and seeks without changing playback rate. Check that portrait and landscape selection still keep Back and the timeline available and the expanded sheet scrolls to the final metric.

### Scooter settings search

On phones and tablets, searching Settings for Airlock, lock, unlock, walking or proximity opens the same controls used by Vehicles → Scooter controls. Searching for Trusted places opens the saved-place exceptions. Web exposes the places section only. The destination shows the active scooter or lets the rider pick among saved, compatible pairings. Without one it points to Vehicles, disabled during a ride. A choice is local to this screen and never changes the ride vehicle. Pairing removal clears the selection. Simulations and incomplete or mismatched identities are excluded. Search receives no pairing credentials, requests no permissions and never connects or sends a command. The existing controls retain the warning, permission prompts and authenticated session checks.

### Recording clocks and distance

Recorded rides show elapsed time as m:ss or h:mm:ss in recent cards, saved details and the analytics overview. The start and end timestamps take precedence over a last fix or, in older reports, the observed sample duration. Missing and nonpositive intervals have no elapsed label. Route estimates still round up to minutes and moving time still excludes stops. Use the same one-decimal distance before localized report formatting to avoid a different reading at a half step on Hermes.

When two destination results have the same provider label, Velunivo keeps the original order and marks each with an approximate straight-line distance from the already available fresh fix. Ties, very close results and searches without a current position use the destination coordinates instead. Exact duplicates collapse. Saving one entrance leaves separate points available. No additional device location, request or stored field is needed. A short landscape panel limits ordinary result text to one line per field, keeps the full accessible label and restores the pre-keyboard scroll position on dismissal. Android may pan the field before the keyboard event. In development after 182, a two-point Android planner resets to the top once layout settles and a blurred compact field starts at the beginning of the label. Longer lists retain the prior offset. Retest the rotation case on a new Android client.

### Route selection
In Explore, the time and distance tabs sit above the ride details. The right-aligned travel time and its minimum appear alongside usage, optional return usage and arrival charge when the selected vehicle has enough range data. Warnings and departure details follow. The turn-by-turn list starts collapsed and closes on a route change. Tracks with no turns omit this row. Next come the vehicle selector, any connected vehicle controls and Group riding. The back arrow clears the preview and reopens planning. Start ride, Share and Exploration remain together outside the scroll view, including when the sheet is collapsed. Retry appears only on an exploration route. A single available route or GPX track uses one full-width tab.

### Explore map sheet

Scroll up through the details to expand the sheet. Until it reaches its full height, the list stays still. Continue the same stroke to read further. In reverse, the list returns to its first row before the panel lowers. The list and sheet share one vertical distance in `scrollSheetBy`. A stroke crossing either boundary delivers only its unused distance to the next part. Reversing immediately works even at the last row. A released flick in the list can coast to the top without closing the panel. Dragging the handle directly still controls the panel itself. Keyboard editing, reordering stops, horizontal gestures and the pinned actions stay independent.

On the web a wheel or trackpad works over the handle, header, compact summary or scrolling details. Visible movement has the same direction as a normal sidebar, with the system's scroll preference applied once. The browser adapter tracks fractional deltas across the stroke even when the grip moves away. After 125 ms of inactivity it snaps an unfinished resize to a stop. A short stroke can move one position. A longer one can cross two. Browser zoom shortcuts and map gestures outside the panel pass through.

The native appearance module receives pointer scrolling across the panel before the nested list. UIKit forwards only vertical indirect pans and Android supplies density-adjusted wheel movement. Touch drags and pointer deltas use the same split on the UI thread. Reanimated drives the actual scroll offset so the focus, keyboard and accessibility systems still see an ordinary scroll view. Earlier native modules retain their grip-only pointer support.

Explore and Record a trip share the stops in `useRideSheet`, the title and summary in `RideSheetParts`, and the native and web implementations of `ExploreSheet`. Pull the grabber, title or compact summary to change height. Tap the grabber to expand or step down. The chevron opens and closes the details. Short windows merge the middle and full stops when there is too little space for two useful heights. The portrait phone panel can reach every edge, with the contents inside the system bars. It hides the map from the accessibility tree only after settling. The brand stays mounted during a drag.

Landscape panels and desktop browser windows at least 700 points wide keep the map interactive alongside a floating column. `ridePanelLayout` in `src/core/adaptiveChrome.ts` measures the unobstructed area. In shorter landscape windows map actions move to the bottom right if they fit. The expanded controls can cover the next turn in that column. The speed and road sign sit side by side on the map. In taller windows keep space above the panel for the next turn. Activity state survives rotation. The recording setup keeps Start recording available for a fresh GPS fix. During recording, the footer shows trip time, distance and a shortcut to the controls. The stop button remains in the header. On landscape web maps with a ride toolbar, MapLibre credits sit on the right between the speed display and the bottom controls. The credit list can scroll independently. The selector targets only the ride toolbar, leaving map thumbnails and standalone pickers unchanged. On the web, `webMapGesture` counts fresh drag input, wheel events and deliberate zoom starts once. The momentum frames after releasing the map cannot renew the eight-second browsing timer or undo an explicit Follow tap.

Downloaded Maps measures the whole map, including the pixels behind the side insets. Only the form, buttons and selection square use the safe width. `downloadAreaLayout` in `src/core/mapArea.ts` places the form beside the square on wide, short screens and below it on portrait phones. Both camera padding and geographic bounds derive from that square. After a pan, `createAreaAnchor` keeps the last user selection when a keyboard or rotation changes the crop. A late location fix can update the marker without moving the chosen area. The form scrolls independently. Apple map pickers use a nonanimated fit after MapKit has both loaded and laid out its view. The offline crop waits for the map size to match its padding, ignores pitch changes and reads the new corners after fitting. Saved Places presents its safe header before mounting the Apple map in the dialog.

The name fields in Saved Places and Downloaded Maps use `useLibraryName`. On iOS an edit updates the draft, leaving the keyboard in charge of the displayed text and caret. A suggestion or an explicit form reset can seed a fresh value. A delayed address lookup cannot replace the field while it has focus. Android and web continue to use controlled text. In a short iPhone landscape window the account card collapses on search focus, before the first letter changes the results.

Long confirmation dialogs use `DialogBody` with their own safe area and scroll view. Android text fields disable full-screen extract mode so in-app results can stay visible.

Home planning, recording, route selection and the active trip summary have their own measured footer beneath the scrolling details. Space above the buttons separates them from the scrolling list. Active details show the vehicle, its speed cap, range and heading in one summary, then a segmented directions volume control. With larger text or a very short viewport, allow the summary itself to scroll. Standard Android tabs already include the system navigation inset. Floating or hidden tabs apply the inset inside the map once.

Native layout sets the panel height and bottom position after a tab change. The Gesture Handler and Reanimated version moves the background and clipped content on the UI thread, keeping the footer anchored. The browser uses pointer capture and a spring that can be interrupted. Both adapters share the bounds and velocity rules in `src/core/sheetGesture.ts` and preserve direct manipulation under Reduce Motion. The planner shares the same scroll behavior until the keyboard or a reorder gesture takes priority. The direction-card swipe remains independent.

The native sheet uses layout for the resting position of the material, grip and pinned controls. Animation supplies just the distance moved during a drag or snap. A system prompt can interrupt a ride start without leaving the grip at the old tab bar height. On very short navigation screens the panel keeps the handle and the Ride controls action and drops the duplicate Trip heading. If large text leaves too little room for the turn, the three values retain their labels for assistive technology while the visual row shows just the values.

All map panels have a grip, so a zero header measurement is transient. `useRideSheet` ignores that sample when the new footer uses the entire previous frame. It still accepts smaller positive measurements for short landscape and larger ones for wrapped titles.

### Narrow Android forms

Android may scroll the previous form to reveal a field just before the new keyboard layout takes effect. `useAndroidNameViewport` in `KeyboardPage.tsx` brings the map name to the top of its scroll area when a new keyboard frame starts. Saved Places keeps the system focus pan while editing. When the keyboard closes, both forms restore their headings unless the user deliberately scrolled away. The compact vehicle selector permits a line break between a speed label and its value, keeping the complete number and unit on one line.

### Compass and replays

When following position on the home map, compass mode uses the same fast sensor response and small dead zone as free recording. Android can suppress repeated readings when the phone stays still. If there is no usable travel direction either, the camera keeps its angle. This does not refresh the sensor timestamp or create a measurement. Fresh GPS travel, a new compass bearing (including true north) and disabling the compass take precedence. Manual panning remains independent. Active navigation still waits for movement to confirm a turn. In supported browsers, device orientation permission follows an explicit tap.

`src/core/replayPath.ts` builds separate lines at GPS interruptions. New navigation samples can include a short optional `replayGuide` between observed fixes. Old rides and the owner's track in a Memory can also use compatible saved road routes and downloaded street segments. Matching is local, bounded and conservative. Reject ambiguous directions, detours and distant projections. Without a reliable match, keep the observations with light jitter filtering. Street alignment is an estimate for display only. Recorded coordinates, times, distance, battery, achievements and other riders' data stay intact.
