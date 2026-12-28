# Launch and first use

Velunivo starts the headless background handlers from `index.js`. Interface code must not delay background ride recovery, change Bluetooth reconnect policy or request permissions when the user has only opened the public website.

## Local state

`src/services/store.tsx` requests garage, navigation preferences, places and the old single profile in one storage transaction. Map setup, the saved-route index and setting edits load concurrently. The saved route migration checks the index first and only reads the legacy route collection when needed. It shares the save/delete queue. On a failed or incomplete settings read, the planner remains available without persisting default values over existing settings. Valid restored values are compared to their original serialization once, so a migration still persists and a later deliberate change back to the original value still saves.

One completed-history subscription supplies battery learning, maintenance mileage, the sharing preset's usage, frequent ride suggestions and battery feedback prompts. Foreground, completed ride events, imports, and web storage changes refresh the source. It excludes active checkpoints. Live recorders, transfers and focused library screens still have the dedicated archive API. Avoid reading full sample blocks for a summary-only consumer. No new location or Bluetooth data is stored by this optimization.

Tests include `tests/startup-data.test.ts`, `tests/history-performance.test.ts` and the [browser probe](../TESTING.md#startup-and-first-use).
