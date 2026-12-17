# Third-party components

LiveFlow Studio uses the following third-party packages. Consult each package's published license and notices before redistribution or commercial use:

- `@netlify/database` — Netlify Database client.
- `bcryptjs` — password hashing.
- `express` — Node.js HTTP framework.
- `express-rate-limit` — request rate limiting.
- `helmet` — HTTP security headers.
- `jsonwebtoken` — signed session tokens.
- `multer` — multipart audio upload parsing.
- `socket.io` — real-time client/server events.
- `tiktok-live-connector` — unofficial community TikTok LIVE connector.

LiveFlow Studio is an independent community project. It is not affiliated with, endorsed by, or sponsored by TikTok or Netlify. Product names and trademarks belong to their respective owners.

The TikTok connector is unofficial and may stop working when TikTok changes its services. Do not submit a TikTok password, session cookie, or other account secret to this application.


- `nosleep.js` 0.12.0 — Rich Tibbett, MIT License. Used to request screen wake lock while LiveFlow is foregrounded. Source: https://github.com/richtr/NoSleep.js

MIT License

Copyright (c) Rich Tibbett

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


## Android Companion
- AndroidX AppCompat/Core and AndroidX Security Crypto: Apache License 2.0.
- OkHttp: Apache License 2.0.
- Socket.IO Java client: MIT License.

## MyInstants link-out (v2.0.9)
Workspace includes a link-out search to the official MyInstants website. LiveFlow does not scrape, hotlink, mirror, or automatically download sounds from MyInstants. Users may import a local audio file only after confirming they hold the necessary rights/permission for public livestream use. See MyInstants terms: https://www.myinstants.com/en/terms_of_use.html. Sound rights remain with their respective owners.


- Hls.js 1.7.5 — digunakan dari jsDelivr CDN untuk memutar HLS pada browser yang tidak mendukung HLS secara native. License: Apache-2.0.
- tiktok-live-connector — komunitas, reverse-engineered, bukan API resmi TikTok. Sumber: https://github.com/zerodytrash/TikTok-Live-Connector .


## LiveFlow iOS Companion integration

- SwiftUI, WebKit, UserNotifications, and XcodeGen are used for the native iOS companion shell. Apple platform frameworks are provided by the Apple SDK.
- APNs delivery uses Node.js built-in HTTP/2 (`node:http2`) and the existing `jsonwebtoken` dependency; no APNs private key is distributed in this repository.
- `LiveFlowAlert.wav` is an original short notification tone generated for this project.


## web-push 4.0.0

- Package: `web-push` 4.0.0
- License: Mozilla Public License 2.0 (MPL-2.0)
- Source: https://github.com/web-push-libs/web-push
- Used for VAPID-authenticated encrypted Web Push delivery from the LiveFlow server.
