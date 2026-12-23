# Ride weather

In Explore, the Velunivo logo and weather symbol share one glass surface. Tap the symbol or, on native platforms, anywhere on this control. The surface grows in place from the top left and folds back into the logo. The wordmark on web still opens the landing page. The first tap offers a device-specific choice. Turn forecasts on or off later in **Settings → Privacy & data → Ride weather**. The map and trip planner remain mounted underneath the glass panel. Dismiss it with Close, an outside tap, Escape or the system Back action.

## Reading the forecast

The icon combines a forecast symbol with a riding outlook for the next three hours. A check indicates favorable conditions, a dash indicates mixed conditions, an exclamation mark indicates poor conditions and a clock marks stale or insufficient data. These are estimated comfort indicators. They do not predict safe riding conditions, traffic or road surfaces.

The top section covers every hourly interval overlapping the next three elapsed hours. This includes part of a fourth hour when a departure falls between hours. Wind, gusts, chance of precipitation and precipitation amount are **peaks for one interval**, never sums or cumulative probabilities. The temperature range spans the source air temperatures. The rating includes apparent temperature when available. The weather row shows rain probability or, when one provider expects significant precipitation despite a low or missing probability, the amount instead. It shows gusts in place of wind when gusts drive the rating.

The date control steps through today and the next four calendar days in the device time zone. The three-hour rating stays anchored to now. Swipe to earlier or later hours, or use the hour arrows on web. Only the initial layout centers the current hour. Tapping or deselecting a time, refreshing data and changing days preserve the horizontal position. A day without any forecast ends the available range. Hours overlapping the next morning are added for late departures and marked +1. Tap an hour to reveal its details and again to hide them. The information button reveals source comparison, receipt time and license information. Past forecast values are estimates, not readings. The day range excludes the post-midnight preview. A single source or disagreement is marked on the hour detail. Open-Meteo includes one extra UTC day on either side to cover all time zones and intervals. MET Norway can drop to six-hour intervals. No interpolation or substitution of six-hour totals is performed. Missing history in a single-provider response remains blank. The app follows the distance unit setting for wind, temperature and precipitation units.

## Data flow and privacy

- `src/components/RideWeather.tsx` hosts the control and local opt-in. `WeatherOverview.tsx` renders the comparison, accessible hourly buttons and attribution. The in-place panel measures the compact trigger and the forecast independently. The 250 ms expansion and 200 ms return change the single background while the content crossfades. The iOS layer uses the [SDK 57 GlassView](https://docs.expo.dev/versions/v57.0.0/sdk/glass-effect/) where available, with a blur fallback. Only foreground layers fade. Android 12+ uses the existing map as its [blur target](https://docs.expo.dev/versions/v57.0.0/sdk/blur-view/). Web clips a live backdrop and traps dialog focus. Reduced motion uses a short crossfade without travel. Keyboard commands are immediate. Reduced transparency, increased contrast on web and unsupported platforms use an opaque fallback.
- `src/services/useRideWeather.ts` gates activity on opt-in, focus and foreground state. The web landing screen pauses forecast requests even though Explore stays mounted. It reuses Explore's GPS fix. There is no new background task, location watch or permission prompt. A missing fix, a fix older than ten minutes or an accuracy worse than 2 km suppresses requests. No default city or destination is substituted.
- `ride-weather-opt-in-v1` is a local boolean outside backups, peer transfers and account sync. Turning it off aborts requests and clears the in-memory cache. Provider data is never saved as ride history. Sample mode uses isolated deterministic forecasts without contacting the services.
- Each provider receives the same rounded coordinate pair, on a 0.05° grid (about 5.6 km north to south), and the client's IP address. This is still approximate location data. Permissions are separate from recording and account consent. The client does not log the request URL or response. The web service worker ignores these third-party requests.
- `src/services/weatherClient.ts` fetches providers concurrently over HTTPS, publishes partial results as they arrive, times out after seven seconds and checks response sizes. An in-memory cache holds up to four areas for at least 30 minutes per service, respecting exposed expiry headers and adding up to one minute of jitter. Failed refreshes fall back to a labeled result for at most two hours from receipt. A fresh provider takes precedence over an expired one. Unavailable sources back off for five minutes and rate-limited or forbidden responses for an hour. No account, API key, paid service or server change is required.

## Source and rating rules

`src/core/weatherForecast.ts` validates units and ranges and aligns hourly slots by UTC timestamp. Open-Meteo reports hourly precipitation, probability and peak gusts for the preceding period. MET Norway reports forthcoming precipitation in `next_1_hours` and wind in m/s. The adapters preserve missing fields and convert m/s to km/h. The client does not interpret six-hour accumulations as hourly rain.

`src/core/rideWeather.ts` chooses the worst rating from overlapping hourly conditions. These product thresholds are heuristic and can change with feedback. Any individual threshold can lower the rating.

| Input | Mixed | Poor |
| --- | --- | --- |
| Scooter wind / gust, km/h | 19 / 32 | 30 / 47 |
| Bike wind / gust, km/h | 23 / 38 | 35 / 54 |
| Temperature or apparent temperature | ≤7°C or ≥30°C | ≤0°C or ≥36°C |
| Hourly precipitation or probability | ≥0.1 mm or ≥30% | ≥1.5 mm or ≥70% |
| Conditions | Rain, fog | Thunder, snow, sleet, freezing rain |

Insufficient temperature, wind or precipitation coverage prevents a favorable label. An adverse forecast still shows its warning. Differences of at least 5°C, 12 km/h, 1 mm or a wet/dry disagreement are flagged. The time in Weather details is the earliest receipt of contributing forecasts. The rating never starts, prevents or modifies a ride.

Forecasts are adapted from [Open-Meteo](https://open-meteo.com/en/docs) and [MET Norway](https://api.met.no/weatherapi/locationforecast/2.0/documentation) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use of the free Open-Meteo endpoint is limited to [non-commercial use within its quotas](https://open-meteo.com/en/terms). Reassess terms and capacity before commercial use or a large rollout. The native client identifies Velunivo and its project URL. Web uses its browser-supplied Origin under [MET Norway's terms](https://api.met.no/doc/TermsOfService).
