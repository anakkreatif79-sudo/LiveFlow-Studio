# LiveFlow Studio v2.0.5 — Mobile, Voice, Reply & Session Update

## What changed

- Responsive dashboard adjustments for phones/tablets and safe-area insets.
- PWA manifest, icons and service worker for install-to-home-screen and offline app-shell caching. Live events and server API still require an internet connection.
- Persistent login option (checked by default). Tokens are stored in localStorage for this browser/device; JWT validity is 30 days. Users can log out from Settings. Do not enable this on a shared device.
- Voice language filter and device voice list. It only shows voices actually supplied by the browser/operating system. Indonesian/Javanese and other languages appear only when that device has matching voice packs. `SpeechSynthesis.getVoices()` does not download or generate new languages.
- Configurable test sentence for TTS preview.
- Comment action now lets the creator set a custom spoken response, for example `Halo {user}, terima kasih sudah komentar: {comment}`. It is spoken locally in the dashboard; it does NOT post a reply into TikTok chat.
- Existing uploaded MP3/WAV files can be assigned as alert sounds to actions. They play as recorded audio; this does not clone a speaker's voice to synthesize arbitrary text.
- Fixed audio library delete to target the file ID.

## Background audio limitation (important)

This is a website/PWA. A browser page can be throttled, suspended, or stopped when it is backgrounded, the browser is closed, or the operating system needs memory/battery. A service worker does not keep a live WebSocket or continuous speech engine running. This is particularly restrictive on iOS. Therefore this release does NOT promise continuous LIVE TTS/MP3 audio after switching into TikTok or locking the phone.

For reliable background alerts while using TikTok, a separate native companion application is required. Android can use a user-visible foreground service with persistent notification where permitted. iOS requires Apple-approved background capabilities; the system generally suspends apps in the background and the audio background mode is for genuine media playback, not arbitrary hidden execution. A web-only update cannot provide this reliably.

## Voice cloning limitation

Uploading an MP3 lets an action play that recording as-is. Cloning a voice so it can speak any new comment requires a voice-cloning model/service, adequate compute and permission from the voice owner. It is not included in this no-paid-provider build. Do not upload or clone someone else's voice without consent.

## Deploy update

Upload the contents of this ZIP to the same project root/base directory in GitHub, replacing the previous files, then commit. Keep the existing Netlify Base directory, `LIVEFLOW_JWT_SECRET`, and database. Netlify should trigger a deployment from the Git commit.

No database schema migration is required for this update; custom spoken reply text uses the existing JSONB action `effects.ttsText` field.

## Existing platform requirements

- Node.js 24+ / Netlify Server Early Access.
- `LIVEFLOW_JWT_SECRET` at least 32 random characters.
- Netlify Database provisioned and migrations applied.
- TikTok connection uses an unofficial community connector. Do not enter TikTok password/session cookie.
- Netlify Server/Database usage is metered and can exhaust account credits.
