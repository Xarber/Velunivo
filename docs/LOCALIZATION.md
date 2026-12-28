# Languages and speech

Settings → General → App language offers **System** (default), **English**, **Italian**, **Spanish**, **French**, **German** and **Portuguese**. System resolves these device/browser language prefixes; unsupported languages fall back to English. The choice is stored in `ui-language-v1`, independently of existing ride/vehicle/settings archives. Language changes apply immediately; foreground/browser language-change notifications refresh System resolution. iOS declares all six bundle localizations.

`src/i18n/core.ts` is the small dependency-free message engine, with English source messages as keys and a handwritten Italian catalog in `src/i18n/it.ts`. `LocalizedText` translates UI text, and `t` handles button/input/accessibility labels. Named placeholders preserve inserted values; unknown text has an English/pass-through fallback. Do not translate stored addresses, vehicle identities, ride samples or names before saving. Use `translate={false}` for explicitly user-authored Text content. Brand/provider names, units and manufacturer extension fields retain their original spelling. Service/firmware errors outside the catalog may remain in their original language.

New route requests send the selected language to Valhalla or GraphHopper, including requests through the supplied server. Existing saved routes retain their original instruction text; changing language does not mutate or silently replan them. Imported GPX files do not gain fabricated turn instructions. Navigation/Live Activity fallback messages are localized.

## Speech voices

Settings → Navigation & audio → Speech voice lists installed voices for the resolved app language. Automatic leaves voice selection to the system unless an installed matching voice is explicitly marked Premium or Enhanced. On iOS an automatic upgrade must also exceed the system default voice’s reported quality. It never selects the first regular/unknown-quality voice in the list. An explicitly selected voice wins only when it matches the language. Its identifier is an optional addition to existing persisted navigation preferences; older preferences migrate unchanged.

The iOS native audio module now enumerates AVSpeechSynthesisVoice voices and picks by quality, preserving the existing per-utterance ducking-session cleanup. This requires a fresh native build. It does not download voices or bypass Apple APIs. Siri/Apple Intelligence speech is **not guaranteed available to third-party synthesis**: only voices actually exposed by the OS are selectable. Installed enhanced/premium voices can improve quality; users manage downloads through iPhone Accessibility speech settings. No physical audio/voice-quality verification was performed for this change.

Android and web use Expo Speech and the platform/browser voice list. The Web Speech API supports synthesis, but voice availability, user activation and background playback depend on the browser. Test voice is a user-initiated control. Native hardware audio, background browser playback and all installed-language combinations still require device testing.

References: [Expo SDK 57 Speech](https://docs.expo.dev/versions/v57.0.0/sdk/speech/), [Apple speech voices](https://developer.apple.com/documentation/avfaudio/avspeechsynthesisvoice), [Web SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis).

Native System language is read synchronously through Expo SDK 57 `expo-localization.getLocales()`. The pure core checks every locale source, ignores incomplete React Native navigator shims, and safely falls back through Intl to English. Missing locale values cannot crash initial Layout rendering. The new module requires a fresh native build. [Expo Localization](https://docs.expo.dev/versions/v57.0.0/sdk/localization/)

0.1.31 adds natural Italian strings for the welcome tour, release highlights, portable backups, symmetric device-transfer consent/status, voice-list expansion and inline tests. Dynamic voice names and XXXX-XXXX codes remain unchanged; counts use the existing parameterized translation convention.

1.0.0 adds complete Spanish/French/German/Portuguese JSON catalogs. Initial translations were machine-assisted; all keys and placeholders are covered by tests, but native-speaker copy review remains desirable. No online translation service runs in the app.

At startup the app keeps the locale-specific dictionaries synchronous and offline. The Italian factory and the four JSON resources are evaluated on first use of that language. The shared catalog applies feature-specific overrides in the original order, then prepares one set of message templates. Each template tests its fixed prefix before using a regular expression. A key such as a vehicle named “constructor” is never inherited from an object prototype. No user-authored text is stored in this cache.
