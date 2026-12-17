# Setup Web Push LiveFlow v2.2.7

## Environment variables Netlify

- `LIVEFLOW_JWT_SECRET`: existing JWT secret (keep it).
- `WEB_PUSH_VAPID_PUBLIC_KEY`: generated VAPID public key.
- `WEB_PUSH_VAPID_PRIVATE_KEY`: generated VAPID private key (secret).
- `WEB_PUSH_SUBJECT`: `mailto:` contact email or HTTPS contact URL.

Generate once using GitHub Actions without installing Node on your computer: open Actions → Generate LiveFlow Web Push VAPID Keys → Run workflow. Download the artifact `liveflow-vapid-keys-PRIVATE` from the completed run. It expires after one day. Alternatively, run `npm install` then `npm run vapid:generate` locally.

Keep the same VAPID pair after deployment. If keys change, every device should unsubscribe and subscribe again.

## User setup

1. Open LiveFlow and sign in.
2. Open Settings.
3. Click **Aktifkan notifikasi perangkat ini** and allow notifications.
4. On iOS/iPadOS 16.4+, first use Safari Share → Add to Home Screen, then open the installed Home Screen app before enabling push.
5. Enable `Aktifkan notifikasi saat di latar`, select Gift/Follow/Share/Comment preferences, and save.
6. Send a test notification.

## Audio behavior

A push notification is displayed by the operating system; the OS chooses the notification sound according to device and app settings. LiveFlow does not get permission to play arbitrary MP3/TTS from a terminated web page. Foreground dashboard audio remains TTS/MP3 and uses the sequential audio queue.

## Troubleshooting

- `Web Push belum dikonfigurasi`: verify all three environment variables and redeploy.
- No prompt on iPhone: install the website to Home Screen first and open that icon.
- Notification arrives silently: check device notification sound, Focus/Do Not Disturb, and macOS notification settings.
- Test returns no devices: enable notifications separately on each browser/device.


### Using Background Alert Mode
After VAPID is configured and the site is deployed, open the **Suara & TTS** page and press **Aktifkan audio latar & notifikasi**. Then go to **Pengaturan → Notifikasi latar lintas perangkat** to choose which event types create system notifications. LiveFlow v2.2.7 first tries to relay a pushed event to an open dashboard tab. If that page is still running and has been unlocked, it can play its TTS/MP3 queue. If the page does not acknowledge the event (for example, the browser has suspended the page), the Service Worker shows a normal operating-system notification. The operating system controls notification sound, volume, Focus/Do Not Disturb, and delivery. A Service Worker cannot synthesize arbitrary TTS or play the user's uploaded MP3 on its own.
