# Launch and first use

Velunivo starts the headless background handlers from `index.js`. Interface code must not delay background ride recovery, change Bluetooth reconnect policy or request permissions when the user has only opened the public website.

## Local state

`src/services/store.tsx` requests garage, navigation preferences, places and the old single profile in one storage transaction. Map setup, the saved-route index and setting edits load concurrently. The saved route migration checks the index first and only reads the legacy route collection when needed. It shares the save/delete queue. On a failed or incomplete settings read, the planner remains available without persisting default values over existing settings. Valid restored values are compared to their original serialization once, so a migration still persists and a later deliberate change back to the original value still saves.

One completed-history subscription supplies battery learning, maintenance mileage, the sharing preset's usage, frequent ride suggestions and battery feedback prompts. Foreground, completed ride events, imports, and web storage changes refresh the source. It excludes active checkpoints. Live recorders, transfers and focused library screens still have the dedicated archive API. Avoid reading full sample blocks for a summary-only consumer. No new location or Bluetooth data is stored by this optimization.

Tests include `tests/startup-data.test.ts`, `tests/history-performance.test.ts` and the [browser probe](../TESTING.md#startup-and-first-use).

## First run and permission order

The store restores the welcome marker and seen marketing versions with the garage. It writes a pending marker before persisting a fresh default garage so a force-close during the tour won't look like an upgrade. Legacy garages still skip onboarding. Dismissal or completion acknowledges the version and the tour together. Failed acknowledgment cannot trap someone in the presentation. Unseen updates are limited to three highlights with a direct route to their full notes. An empty release is silent. The user can revisit the tour via Settings.

The stack and automatic recording worker stay mounted. On a regular home launch, the passive preview, riding suggestion and battery prompt wait until the introduction closes. On iOS that means the dismissal event, with a bounded fallback if interrupted. An inactive system permission sheet does not trigger a second request. True backgrounding stops the preview. Concurrent preview callers share the pending permission and a new preview can check again after it settles. A denied request leaves manual map selection available. A deep link into a ride bypasses the tour and ride-owned subscriptions keep their own lifecycle.

To reproduce the earlier conflict, install on an empty phone simulator, launch normally and watch for a location sheet covering the first page. With this fix the tour should be interactive first. Terminate before dismissing, relaunch, skip or complete the tour, grant or deny permission, then relaunch and verify the app opens normally. Repeat with a short landscape window, a screen reader and Reduce Motion. The simulator cannot stand in for all physical device launch or background conditions.
