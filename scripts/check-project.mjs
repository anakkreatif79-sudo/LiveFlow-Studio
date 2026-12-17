import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Copy the MIT-licensed NoSleep.js runtime into the offline PWA shell.
const noSleepSource = path.join(root, 'node_modules', 'nosleep.js', 'dist', 'NoSleep.min.js');
const noSleepTarget = path.join(root, 'public', 'vendor', 'NoSleep.min.js');
await fs.mkdir(path.dirname(noSleepTarget), { recursive: true });
try { await fs.copyFile(noSleepSource, noSleepTarget); }
catch (error) { throw new Error(`NoSleep.js dependency is missing. Run npm install before build. ${error.message}`); }
const required = [
  'public/index.html', 'public/app.js', 'public/vendor/NoSleep.min.js', 'public/overlay.html', 'public/overlay.js', 'public/manifest.webmanifest', 'public/service-worker.js', 'public/icons/icon-192.png', 'public/icons/icon-512.png',
  'netlify/server/index.mjs', 'netlify/database/migrations/20261217000100_create_liveflow_accounts.sql',
  'netlify/database/migrations/20261217000200_enable_comment_tts_and_audio_routing.sql', 'netlify/database/migrations/20261217000400_create_web_push_subscriptions.sql', 'scripts/generate-vapid-keys.mjs', 'WEB-PUSH-SETUP.md'
];
for (const file of required) {
  await fs.access(path.join(root, file));
}
const appJs = await fs.readFile(path.join(root, 'public/app.js'), 'utf8');
if (!appJs.includes('function readToken()') || !appJs.includes('localStorage.getItem(TOKEN_KEY)')) throw new Error('Persistent login storage is missing.');
if (!appJs.includes('voiceLanguageLabel') || !appJs.includes('renderVoiceOptions')) throw new Error('Device voice language picker is missing.');
if (!appJs.includes('form.elements.ttsText.value')) throw new Error('Custom spoken reply editor is missing.');
if (!appJs.includes('/api/auth/register')) throw new Error('Auth registration UI is missing.');
const server = await fs.readFile(path.join(root, 'netlify/server/index.mjs'), 'utf8');
if (!server.includes("app.listen(process.env.PORT || 3000)")) throw new Error('Netlify Server listener is missing.');
if (!server.includes("audioOutput: 'dashboard'")) throw new Error('Dashboard audio output default is missing.');
if (!server.includes('function extractTikTokHlsUrl(roomInfo)') || !server.includes('startStreamRefresh(userId, connection, session)')) throw new Error('Direct TikTok LIVE HLS source extraction or URL refresh is missing.');
if (!server.includes('function defaultEventAlert(event)')) throw new Error('Built-in audio alerts for unmatched LIVE events are missing.');
if (!server.includes('return firedActions;')) throw new Error('Action cooldown fallback for built-in alerts is missing.');
if (!appJs.includes("socket.on('live:speak', payload =>")) throw new Error('Dashboard speech event handler is missing.');
if (!appJs.includes('function enqueueAudioItems(items)') || !appJs.includes('audioPriority')) throw new Error('Sequential audio queue and priority controls are missing.');
if (!appJs.includes('function speakFromUserGesture(text, settings = state.settings)')) throw new Error('Direct user-gesture speech start is missing.');
if (!appJs.includes("const speechFirst = settings.audioPriority === 'speech-first' || (isIOSBrowser() && Boolean(speechItem))")) throw new Error('iOS speech-first audio routing is missing.');
if (!appJs.includes('function enableKeepAwake()') || !appJs.includes('new window.NoSleep()')) throw new Error('NoSleep screen-awake control is missing.');
if (!appJs.includes('function attachLivePlayer(url)') || !appJs.includes('window.Hls.isSupported()')) throw new Error('Direct LIVE HLS player is missing.');
if (!appJs.includes("navigate('dashboard')")) throw new Error('Dashboard Ringkasan default navigation is missing.');
if (appJs.includes("payload.audioOutput === 'overlay'")) throw new Error('Legacy overlay-only dashboard audio gate remains.');
if (!server.includes('speechLanguage: String(body.speechLanguage')) throw new Error('Android TTS language persistence is missing.');
if (!server.includes('data?.comment ?? data?.content ?? data?.text')) throw new Error('TikTok chat content fallback is missing.');
if (!server.includes("audioPriority: body.audioPriority === 'speech-first' ? 'speech-first' : 'sound-first'")) throw new Error('Audio priority setting is not persisted.');
if (!server.includes('defaultSpeechForEvent')) throw new Error('Default TTS was not grouped with event alert.');
if (!server.includes("[WebcastEvent.SOCIAL, 'social']")) throw new Error('TikTok social event listener is missing.');
if (!server.includes('streamUrl, streamAvailable: Boolean(streamUrl)')) throw new Error('LIVE playback URL is not exposed to Workspace.');
const html = await fs.readFile(path.join(root, 'public/index.html'), 'utf8');
for (const id of ['studio-live-video', 'studio-player-audio-enabled', 'myinstants-query', 'myinstants-search-button', 'myinstants-file-upload', 'myinstants-rights-check', 'myinstants-import-status', 'workspace-sound-library']) {
  if (!html.includes(`id="${id}"`)) throw new Error(`MyInstants Workspace control is missing: ${id}`);
}
if (!appJs.includes('https://www.myinstants.com/en/search/?name=')) throw new Error('MyInstants external search action is missing.');
if (!appJs.includes("$('#myinstants-file-upload')?.addEventListener('change'")) throw new Error('MyInstants local audio import handler is missing.');
if (!appJs.includes("$('#myinstants-rights-check')?.checked")) throw new Error('MyInstants rights confirmation is missing.');
if (appJs.includes('fetch(\`https://www.myinstants.com') || appJs.includes('myinstants.com/media/sounds')) throw new Error('Direct MyInstants scraping or hotlinking must not be used.');
if (!html.includes('web-push-enable') || !html.includes('web-push-save') || !html.includes('web-push-test')) throw new Error('Universal Web Push settings UI is missing.');
if (!server.includes('sendWebPushForEvent') || !server.includes("app.post('/api/web-push/subscribe'") || !server.includes('WEB_PUSH_VAPID_PRIVATE_KEY')) throw new Error('Universal Web Push backend is missing.');
if (!server.includes("import { setVapidDetails, sendNotification } from 'web-push'")) throw new Error('web-push v4 ESM named imports are missing.');
if (server.includes("import webpush from 'web-push'") || server.includes("require('web-push')")) throw new Error('Legacy web-push default/CommonJS import remains.');
const vapidGenerator = await fs.readFile(path.join(root, 'scripts/generate-vapid-keys.mjs'), 'utf8');
if (!vapidGenerator.includes("import { generateVAPIDKeys } from 'web-push'")) throw new Error('VAPID generator must use web-push v4 ESM named export.');
const vapidWorkflow = await fs.readFile(path.join(root, '.github/workflows/generate-web-push-keys.yml'), 'utf8');
if (!vapidWorkflow.includes('node --input-type=module') || !vapidWorkflow.includes("import { generateVAPIDKeys } from 'web-push'")) throw new Error('VAPID GitHub Actions workflow must use ESM named import.');
if (server.includes("import webpush from 'web-push'")) throw new Error('Invalid web-push default import remains.');
const worker = await fs.readFile(path.join(root, 'public/service-worker.js'), 'utf8');
if (!worker.includes("addEventListener('push'") || !worker.includes('showNotification')) throw new Error('Service Worker push notification handler is missing.');
console.log('LiveFlow Studio v2.2.4 universal Web Push + iOS Safari TTS project checks passed.');
