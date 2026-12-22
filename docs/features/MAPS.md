# Maps sharing and display

## Import a shared place or itinerary

Share a place or directions from Apple Maps or Google Maps to Velunivo. On web, or when an installer removes extensions, paste the Maps link into a location field in **Where to**. Velunivo opens a route comparison. Confirm ambiguous addresses there before continuing. A ride in progress blocks import. Planning never starts a ride automatically.

The app reads the origin, destination, ordered stops (up to 12) and driving or cycling preference supplied by the link. An omitted origin means current location at planning time. The standard planner builds new routes using the rider's vehicle and preferences. Links generally omit the original provider's chosen road geometry, conditions and turn instructions. A visible map center is not a destination. Unsupported travel modes require confirmation. An ID with no usable name, coordinates or address may require sharing a dropped pin instead.

* `src/core/sharedMaps.ts` parses Apple [unified URLs](https://developer.apple.com/documentation/mapkit/unified-map-urls), [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) and common legacy forms. `src/app/share/maps.tsx` requests one address match at a time and uses the existing pending journey.
* `expo-sharing` 57 generates iOS and Android share targets. `plugins/withMapShare.js` installs the one-shot Swift receiver after prebuild. iOS handles web links, text and MapKit items. Android consumes text from the incoming intent. Velunivo's ordinary outbound sharing stays separate.
* X-Center ID's earlier share issues informed the removal of the Post composer and the decision to avoid depending on a provisioned App Group. A URL handoff is attempted first. The existing GitHub distribution includes Expo's launch adapter. Its behavior depends on iOS and sideload tooling. Set `VELUNIVO_IOS_DISTRIBUTION=store` to omit the SDK's responder-based launcher. If opening is refused, the extension saves a single protected, verified pending link for the next foreground in the existing application group. Without a group, explicitly copying the link puts it on the local clipboard for five minutes. Check both the widget and share extension after signing.

## Privacy and trust boundaries

Incoming text, links and App Group files are untrusted. Only recognized HTTPS map destinations are accepted. Route history gets a short-lived receipt in place of the address. The latest handoff replaces the previous one, expires after five minutes and is discarded on use or cancellation. The fallback file is removed on the next readable foreground, including when expired. The custom scheme may be registered by other apps on the device. It never carries session or scooter credentials.

Full Maps URLs are parsed locally. Shortened URLs require the first-party `POST /api/maps/resolve` service. The anonymous broker in `server/mapRedirect.ts` bounds request size, concurrency, request rate, redirect count and time. Only allowlisted shorteners are contacted, without cookies or a device location. It rejects loops, credentials, nonstandard ports, cross-provider redirects and arbitrary targets. The final page is never fetched. Responses are private and non-cacheable. No route database is created. As with ordinary planning, geocoding and routing may send place names and coordinates to the configured providers.

Regression coverage lives in `tests/shared-maps.test.ts` and `tests/map-share-target.test.mjs`. Physical checks include sharing a dropped pin, a short link, and a multi-stop link to a cold and warm app, checking the chosen route type and testing fallback after re-signing.
