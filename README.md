# LiveFlow Studio v2.2.1 — Universal Web Push

LiveFlow is a single responsive PWA for Android, iPhone/iPad Home Screen web apps (iOS/iPadOS 16.4+), and desktop browsers.

## Background notifications

The website uses the standard Web Push API. When TikTok LIVE events reach the always-on LiveFlow server while a user's PWA/browser is hidden or disconnected, the server sends an OS notification to each subscribed device. The Service Worker displays a visible notification with `silent: false`, allowing the OS to use its normal notification sound settings.

Important limits:
- This produces the device's **system notification sound**, not custom background MP3 or dynamic TTS.
- Custom MP3 and TTS play in the foreground dashboard while the page is active.
- On iOS/iPadOS 16.4+, users must add the PWA to the Home Screen and grant notification permission from the installed app.
- macOS notifications may be silent by default; users must enable notification sounds in macOS Settings. Android sound follows the notification channel/system settings.
- Push delivery depends on the browser's push service, network, user permission, OS Focus/Do Not Disturb, and device battery/power conditions. It is not a guaranteed real-time audio stream.
- If a dashboard socket is visible, local audio is used and push is suppressed to reduce duplicate alerts. When the page is hidden, the server uses Web Push.

## Deploy

1. Upload the contents of this project to the repository root.
2. Connect the repository to Netlify with Base directory empty.
3. Build command: `npm run build`; publish directory: `public`; Node: `24`.
4. Configure `LIVEFLOW_JWT_SECRET`.
5. Generate VAPID keys locally after `npm install` using `npm run vapid:generate`, or run `node -e "const w=require('web-push');console.log(w.generateVAPIDKeys())"`.
6. Add these Netlify environment variables: `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_PRIVATE_KEY`, and `WEB_PUSH_SUBJECT` (for example `mailto:your-real-contact-email`). The private key is secret; never commit it to GitHub.
7. Deploy. Netlify Database migrations create the subscription table.
8. Login to LiveFlow → Settings → Notifikasi latar lintas perangkat → enable this device, then enable the event types and save.
9. Test notification on each device.

## iPhone setup

Open the deployed website in Safari → Share → Add to Home Screen. Open the LiveFlow Home Screen icon. Sign in, press **Aktifkan notifikasi perangkat ini**, allow notifications, then enable Web Push event types and save.

## Supported experience

One website works on Android, iPhone, laptop, and desktop. Background mode is provided by OS Web Push notifications, not by keeping a browser tab alive. This avoids relying on hidden-tab JavaScript or an always-running native companion.
