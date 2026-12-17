const API_ORIGIN = location.origin;
const TOKEN_KEY = 'liveflow_session_token';
const apiUrl = path => new URL(path, API_ORIGIN).toString();
let authMode = 'login';
const assetUrl = path => /^https?:\/\//i.test(String(path || '')) ? path : apiUrl(path || '/');
let socket = null;
let appStarted = false;
let audioContext = null;
let audioUnlocked = false;
const audioQueue = [];
let audioQueueRunning = false;
let activeAudioElement = null;
let keepAwakeRequested = false;
let noSleepInstance = null;
let nativeWakeLock = null;
let availableVoices = [];
let installPromptEvent = null;
let pwaInstallAvailable = false;
const state = {
  profile: { username: '' }, settings: {}, goals: {}, actions: [], counters: {},
  connection: { connected: false, connecting: false, username: '', error: '' },
  events: [], sounds: [], overlayKey: '', eventFilter: 'all', editingActionId: null, nativeCompanionConnected: false, mirrorConnected: false, mirrorEnabled: true, workspaceFrame: null, workspaceVideoVisible: true, workspaceAudioEnabled: true, workspaceOrientation: 'auto'
};
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const fmt = value => Number(value || 0).toLocaleString('id-ID');

// Migrate old tab-only sessions to persistent device storage where possible.
function readToken() {
  try {
    const saved = localStorage.getItem(TOKEN_KEY);
    if (saved) return saved;
    const legacy = sessionStorage.getItem(TOKEN_KEY);
    const temporary = sessionStorage.getItem('liveflow_temporary_session') === '1';
    if (legacy && !temporary) { localStorage.setItem(TOKEN_KEY, legacy); sessionStorage.removeItem(TOKEN_KEY); return legacy; }
    if (legacy) return legacy;
  } catch { /* private browsing may restrict persistent storage */ }
  try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
function storeAuth(token, username, remember = true) {
  try {
    localStorage.removeItem(TOKEN_KEY); localStorage.removeItem('liveflow_username');
    sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem('liveflow_username');
    const storage = remember ? localStorage : sessionStorage;
    storage.setItem(TOKEN_KEY, token);
    storage.setItem('liveflow_username', username || '');
    if (!remember) sessionStorage.setItem('liveflow_temporary_session', '1');
  } catch {
    try { sessionStorage.setItem(TOKEN_KEY, token); sessionStorage.setItem('liveflow_username', username || ''); }
    catch { throw new Error('Browser tidak mengizinkan penyimpanan sesi. Periksa pengaturan privasi browser.'); }
  }
}
function clearAuth() {
  try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem('liveflow_username'); } catch { /* storage may be blocked */ }
  try { sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem('liveflow_username'); sessionStorage.removeItem('liveflow_temporary_session'); } catch { /* storage may be blocked */ }
}

async function api(url, options = {}) {
  const token = readToken();
  const response = await fetch(apiUrl(url), {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { clearAuth(); showLoginGate(); throw new Error(data.error || 'Sesi berakhir. Silakan masuk kembali.'); }
  if (!response.ok || data.ok === false) throw new Error(data.error || `Permintaan gagal (${response.status})`);
  return data;
}

function toast(message) {
  const el = $('#toast'); el.textContent = message; el.classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2600);
}

function pageName(page) {
  const map = { dashboard: 'Ringkasan', studio: 'Workspace LIVE', activity: 'Aktivitas LIVE', actions: 'Aksi & Event', voice: 'Suara & TTS', goals: 'Target LIVE', overlays: 'Overlay', settings: 'Pengaturan' };
  return map[page] || 'Ringkasan';
}

function navigate(page) {
  $$('.page').forEach(section => section.classList.toggle('active', section.id === `page-${page}`));
  $$('.nav-item[data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === page));
  $('#page-title').textContent = pageName(page);
  $('#sidebar').classList.remove('open');
  history.replaceState(null, '', `#${page}`);
  if (page === 'voice') loadVoices();
  if (page === 'studio') renderStudioWorkspace();
}

function renderStudioWorkspace() {
  const connected = Boolean(state.connection.connected);
  const livePill = $('#studio-live-pill');
  if (!$('#studio-live-pill')) return;
  livePill.classList.toggle('online', connected);
  livePill.innerHTML = `<i class="status-dot ${connected ? 'online' : ''}"></i> ${connected ? 'LIVE AKTIF' : 'OFFLINE'}`;
  $('#studio-username').textContent = connected ? `@${state.connection.username}` : 'Belum terhubung';
  $('#studio-room-id').textContent = state.connection.roomId ? `Room ID: ${state.connection.roomId}` : 'Room ID belum tersedia';
  $('#studio-live-status').textContent = connected ? 'Sedang LIVE' : 'Belum terhubung';
  $('#studio-viewers').textContent = connected && Number.isFinite(Number(state.connection.viewerCount)) ? fmt(state.connection.viewerCount) : '—';
  $('#studio-live-title').textContent = connected ? (state.connection.title || 'LIVE aktif') : 'Belum tersedia';
  $('#studio-companion-status').textContent = state.nativeCompanionConnected ? 'Aktif · audio latar' : 'Belum tersambung';
  $('#studio-mirror-status').textContent = !state.mirrorConnected ? 'Tidak aktif' : (state.mirrorEnabled ? 'Berbagi layar' : 'Dijeda · gambar tidak dikirim');
  $('#studio-screen-status').textContent = state.workspaceFrame ? `Gambar diterima · ${state.workspaceFrame.width}×${state.workspaceFrame.height} · ${timeAgo(state.workspaceFrame.timestamp)}` : 'Menunggu gambar dari Android Companion.';
  $('#studio-nav-live')?.classList.toggle('connected', connected);
  const initials = (state.connection.username || 'LF').replace(/[^a-z0-9]/ig, '').slice(0, 2).toUpperCase() || 'LF';
  const avatar = $('#studio-avatar');
  avatar.textContent = state.connection.avatarUrl ? '' : initials;
  avatar.style.backgroundImage = state.connection.avatarUrl ? `url(\"${String(state.connection.avatarUrl).replace(/[\"\\]/g, '')}\")` : 'none';
  avatar.style.backgroundSize = 'cover'; avatar.style.backgroundPosition = 'center';
  const frame = $('#studio-screen-frame');
  const empty = $('#studio-stage-empty');
  const stage = $('#studio-stage');
  const orientation = state.workspaceOrientation === 'auto'
    ? (state.workspaceFrame && state.workspaceFrame.width > state.workspaceFrame.height ? 'landscape' : 'portrait')
    : state.workspaceOrientation;
  stage.classList.toggle('landscape', orientation === 'landscape');
  stage.classList.toggle('portrait', orientation === 'portrait');
  $('#studio-frame-orientation').textContent = orientation.toUpperCase();
  $('#studio-orientation-label').textContent = state.workspaceOrientation === 'auto' ? 'AUTO ORIENTATION' : orientation.toUpperCase();
  if (state.workspaceFrame?.data && state.workspaceVideoVisible) {
    if (frame.src !== state.workspaceFrame.data) frame.src = state.workspaceFrame.data;
    frame.hidden = false; empty.hidden = true;
  } else {
    frame.hidden = true; empty.hidden = false;
    if (!state.workspaceVideoVisible) { empty.querySelector('strong').textContent = 'Gambar LIVE disembunyikan'; empty.querySelector('p').textContent = 'Aktifkan kembali Tampilkan gambar untuk melihat cerminan layar.'; }
    else { empty.querySelector('strong').textContent = connected ? 'Menunggu cerminan layar' : 'Belum ada gambar LIVE'; empty.querySelector('p').textContent = 'Hubungkan LIVE, lalu buka aplikasi LiveFlow Companion di Android dan pilih “Mulai cermin layar”.'; }
  }
  $('#studio-video-enabled').checked = state.workspaceVideoVisible;
  $('#studio-audio-enabled').checked = state.workspaceAudioEnabled;
  $('#studio-orientation').value = state.workspaceOrientation;
  $('#studio-events').innerHTML = state.events.length ? state.events.slice(0, 5).map(eventMarkup).join('') : emptyEvents();
  const openLink = $('#studio-open-tiktok');
  openLink.href = connected ? `https://www.tiktok.com/@${encodeURIComponent(state.connection.username)}/live` : 'https://www.tiktok.com/live';
}

function timeAgo(timestamp) {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 5) return 'baru saja';
  if (seconds < 60) return `${seconds} dtk lalu`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} mnt lalu`;
  return new Date(timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function eventIcon(type) {
  return ({ gift: '✧', comment: '☷', like: '♡', follow: '＋', share: '↗', join: '◉', viewer: '◌' })[type] || '•';
}
function eventDescription(event) {
  if (event.type === 'gift') return `mengirim ${event.gift || 'gift'} ×${event.count || 1} · ${fmt(event.coins)} koin`;
  if (event.type === 'comment') return event.text || 'mengirim komentar';
  if (event.type === 'like') return `memberi ${fmt(event.count)} Like`;
  if (event.type === 'follow') return 'mulai mengikuti LIVE';
  if (event.type === 'share') return 'membagikan LIVE';
  if (event.type === 'join') return 'bergabung ke LIVE';
  if (event.type === 'viewer') return `penonton: ${fmt(event.count)}`;
  return 'aktivitas baru';
}
function eventMarkup(event) {
  const demo = event.demo ? ' <small class="demo-mark">DEMO</small>' : '';
  return `<div class="event-row" data-event-type="${esc(event.type)}"><div class="event-avatar ${esc(event.type)}">${eventIcon(event.type)}</div><div class="event-main"><strong>${esc(event.user || 'Penonton')}${demo}</strong><p>${esc(eventDescription(event))}</p></div><span class="event-time">${timeAgo(event.timestamp || Date.now())}</span></div>`;
}
function renderEvents() {
  const recent = state.events.slice(0, 6);
  $('#dashboard-events').innerHTML = recent.length ? recent.map(eventMarkup).join('') : emptyEvents();
  const filtered = state.eventFilter === 'all' ? state.events : state.events.filter(event => event.type === state.eventFilter);
  $('#all-events').innerHTML = filtered.length ? filtered.map(eventMarkup).join('') : emptyEvents();
  $('#event-count').textContent = state.events.length;
}
function emptyEvents() {
  return `<div class="empty-state"><span>◷</span><strong>Belum ada aktivitas</strong><p>Event akan muncul di sini saat LIVE terhubung.</p></div>`;
}

function renderConnection() {
  const connected = Boolean(state.connection.connected);
  const connecting = Boolean(state.connection.connecting);
  const dotElements = [$('#side-status-dot'), $('.top-status .status-dot')];
  dotElements.forEach(dot => dot?.classList.toggle('online', connected));
  $('#side-status-text').textContent = connected ? 'Terhubung ke LIVE' : connecting ? 'Menghubungkan…' : 'Belum terhubung';
  $('#side-username').textContent = connected ? `@${state.connection.username}` : 'Hubungkan akun LIVE';
  $('#top-status').innerHTML = `<i class="status-dot ${connected ? 'online' : ''}"></i> ${connected ? 'Terhubung' : connecting ? 'Menghubungkan' : 'Offline'}`;
  $('#connect-button').disabled = connecting;
  $('#connect-button').innerHTML = connecting ? 'Menghubungkan…' : 'Hubungkan LIVE <span>→</span>';
  $('#disconnect-button').classList.toggle('hidden', !connected && !connecting);
  $('#username-input').value = state.connection.username || state.profile.username || '';
  $('#profile-avatar').textContent = (state.connection.username || 'LF').slice(0, 2).toUpperCase();
  $('#settings-username').textContent = state.profile.username ? `@${state.profile.username}` : 'Belum diatur';
  if (state.connection.error) {
    $('#connect-error').textContent = state.connection.error;
    $('#connect-error').classList.remove('hidden');
  } else $('#connect-error').classList.add('hidden');
  $('#connect-help').textContent = connected ? `Live @${state.connection.username} sedang tersambung. Event akan diproses otomatis.` : 'Masukkan username TikTok yang sedang melakukan siaran LIVE.';
  renderStudioWorkspace();
}

function renderStats() {
  $('#stat-likes').textContent = fmt(state.counters.likes);
  $('#stat-coins').textContent = fmt(state.counters.coins);
  $('#stat-follows').textContent = fmt(state.counters.follows);
  $('#stat-shares').textContent = fmt(state.counters.shares);
  for (const key of ['likes', 'coins', 'follows']) {
    const goal = state.goals[key] || { target: 100 };
    const current = Number(state.counters[key] || 0);
    const target = Math.max(1, Number(goal.target || 1));
    const percent = Math.min(100, current / target * 100);
    const currentEl = $(`#goal-${key}-current`);
    const barEl = $(`#goal-${key}-bar`);
    if (currentEl) currentEl.textContent = `${fmt(current)} / ${fmt(target)}`;
    if (barEl) barEl.style.width = `${percent}%`;
  }
}

function triggerLabel(trigger = {}) {
  const typeMap = { gift: 'Gift', comment: 'Komentar', like: 'Like', follow: 'Follow', share: 'Share', join: 'Penonton masuk' };
  if (trigger.type === 'gift') return `${typeMap.gift} · minimal ${fmt(trigger.minCoins || 0)} koin`;
  if (trigger.type === 'comment') return trigger.keyword ? `Komentar berisi “${trigger.keyword}”` : 'Setiap komentar';
  if (trigger.type === 'like') return `Like · minimal ${fmt(trigger.threshold || 1)}`; 
  return typeMap[trigger.type] || 'Event';
}
function renderActions() {
  const list = $('#action-list');
  if (!state.actions.length) {
    list.innerHTML = `<div class="panel"><div class="empty-state"><span>✳</span><strong>Belum ada aksi</strong><p>Buat aksi pertama untuk menghubungkan event dengan alert.</p></div></div>`;
    return;
  }
  list.innerHTML = state.actions.map(action => `
    <article class="action-card" data-action-id="${esc(action.id)}">
      <span class="action-status ${action.enabled ? '' : 'off'}"></span>
      <div class="action-info"><strong>${esc(action.name)}</strong><p>${esc(action.effects?.message || '')}</p><div class="action-tags"><span class="tag">${esc(triggerLabel(action.trigger))}</span>${action.effects?.soundUrl ? '<span class="tag">♫ Sound alert</span>' : ''}${action.effects?.speak ? '<span class="tag">TTS aktif</span>' : ''}</div></div>
      <div class="action-tools"><label class="switch"><input type="checkbox" data-action-toggle="${esc(action.id)}" ${action.enabled ? 'checked' : ''}><span></span></label><button class="icon-button" data-action-delete="${esc(action.id)}" title="Hapus aksi">×</button></div>
    </article>`).join('');
}

function renderSoundSelects() {
  const options = state.sounds.map(file => `<option value="${esc(file.url)}">${esc(file.name)}</option>`).join('');
  const select = $('#action-sound');
  const old = select.value;
  select.innerHTML = `<option value="">Tanpa suara</option>${options}`;
  if ([...select.options].some(option => option.value === old)) select.value = old;
  $('#sound-count').textContent = `${state.sounds.length} FILE`;
  $('#sound-library').innerHTML = state.sounds.length ? state.sounds.map(file => `<div class="sound-row"><span class="sound-file-icon">♫</span><span><strong>${esc(file.name)}</strong><small>${(file.size / 1024).toFixed(0)} KB</small></span><button data-play-sound="${esc(assetUrl(file.url))}" title="Putar">▶</button><button data-delete-sound="${esc(file.id)}" title="Hapus">×</button></div>`).join('') : '<div class="empty-inline">Belum ada file suara. Unggah audio pertamamu.</div>';
  const workspaceLibrary = $('#workspace-sound-library');
  if (workspaceLibrary) workspaceLibrary.innerHTML = state.sounds.length
    ? state.sounds.slice(0, 5).map(file => `<div class="workspace-sound-row"><span class="sound-file-icon">♫</span><span><strong>${esc(file.name)}</strong><small>${(file.size / 1024).toFixed(0)} KB</small></span><button class="button button-light" data-play-sound="${esc(assetUrl(file.url))}" title="Putar suara">▶ Putar</button></div>`).join('')
    : '<div class="empty-inline">Belum ada suara di Library.</div>';
}

async function loadSounds() {
  try { state.sounds = await api('/api/sounds'); renderSoundSelects(); } catch (error) { console.error(error); }
}

function renderSettings() {
  $('#tts-enabled').checked = Boolean(state.settings.ttsEnabled);
  $('#read-comments').checked = Boolean(state.settings.readComments);
  $('#read-gifts').checked = Boolean(state.settings.readGiftMessages);
  // Always play from this dashboard; OBS is optional and never required.
  $('#audio-output').value = 'dashboard';
  $('#sound-alerts-enabled').checked = state.settings.soundAlertsEnabled !== false;
  $('#audio-priority').value = state.settings.audioPriority === 'speech-first' ? 'speech-first' : 'sound-first';
  $('#speech-rate').value = state.settings.speechRate ?? 1;
  $('#speech-volume').value = state.settings.speechVolume ?? .9;
  $('#rate-value').textContent = `${Number(state.settings.speechRate ?? 1).toFixed(1)}×`;
  $('#volume-value').textContent = `${Math.round(Number(state.settings.speechVolume ?? .9) * 100)}%`;
}
function renderGoalsInputs() {
  for (const key of ['likes', 'coins', 'follows']) {
    const goal = state.goals[key] || {};
    $(`#goal-${key}-label`).value = goal.label || '';
    $(`#goal-${key}-target`).value = goal.target || 100;
    $(`#goal-${key}-enabled`).checked = Boolean(goal.enabled);
  }
}

function applyState(payload) {
  if (!payload) return;
  state.profile = payload.profile || state.profile;
  state.settings = payload.settings || state.settings;
  state.goals = payload.goals || state.goals;
  state.actions = payload.actions || state.actions;
  state.counters = payload.counters || state.counters;
  state.connection = payload.connection || state.connection;
  state.events = payload.recentEvents || state.events;
  state.overlayKey = payload.overlayKey || state.overlayKey;
  renderConnection(); renderStats(); renderEvents(); renderActions(); renderSettings(); renderGoalsInputs(); renderStudioWorkspace();
}

function showActionBuilder(action = null) {
  state.editingActionId = action?.id || null;
  const form = $('#action-form'); form.reset();
  $('#builder-title').textContent = action ? 'Edit aksi' : 'Buat aksi baru';
  if (action) {
    form.elements.name.value = action.name || '';
    form.elements.triggerType.value = action.trigger?.type || 'gift';
    form.elements.threshold.value = action.trigger?.type === 'like' ? action.trigger?.threshold : action.trigger?.minCoins || 1;
    form.elements.keyword.value = action.trigger?.keyword || '';
    form.elements.title.value = action.effects?.title || '';
    form.elements.message.value = action.effects?.message || '';
    form.elements.duration.value = action.effects?.duration || 6;
    form.elements.cooldown.value = action.cooldown || 0;
    form.elements.speak.checked = Boolean(action.effects?.speak);
    form.elements.ttsText.value = action.effects?.ttsText || '';
    form.elements.soundUrl.value = action.effects?.soundUrl || '';
  } else {
    form.elements.name.value = '';
    form.elements.triggerType.value = 'gift';
    form.elements.threshold.value = 1;
    form.elements.keyword.value = '';
    form.elements.title.value = 'Gift diterima!';
    form.elements.message.value = '{user} mengirim {gift} ×{count}';
    form.elements.ttsText.value = '{user}, terima kasih sudah berinteraksi!';
  }
  updateTriggerFields();
  $('#action-builder').classList.remove('hidden');
  $('#action-builder').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function updateTriggerFields() {
  const type = $('#action-form').elements.triggerType.value;
  $('#keyword-field').classList.toggle('hidden', type !== 'comment');
  $('#threshold-field').classList.toggle('hidden', !['gift', 'like'].includes(type));
  $('#action-form').elements.threshold.previousElementSibling.textContent = type === 'like' ? 'Minimal jumlah Like' : 'Minimal jumlah koin';
}

function setTtsStatus(message, tone = 'info') {
  const status = $('#tts-status');
  if (!status) return;
  status.textContent = message;
  status.dataset.tone = tone;
}

async function unlockBrowserAudio() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      setTtsStatus('Browser tidak menyediakan Web Audio. TTS masih dapat digunakan, tetapi bunyi alert membutuhkan Chrome atau Edge terbaru.', 'error');
      return false;
    }
    if (!audioContext || audioContext.state === 'closed') audioContext = new AudioContextClass();
    if (audioContext.state !== 'running') await audioContext.resume();
    audioUnlocked = audioContext.state === 'running';
    if ('speechSynthesis' in window) window.speechSynthesis.resume();
    if (!audioUnlocked) throw new Error(`AudioContext masih ${audioContext.state}. Klik tombol Aktifkan suara browser sekali lagi.`);
    setTtsStatus('Speaker dashboard aktif. Semua MP3 dan TTS masuk satu antrean agar tidak bertabrakan.', 'success');
    toast('Speaker browser berhasil diaktifkan.');
    return true;
  } catch (error) {
    audioUnlocked = false;
    setTtsStatus(`Speaker browser belum aktif: ${error.message || 'izin audio ditolak'}. Klik Aktifkan suara browser.`, 'error');
    return false;
  }
}

async function playDashboardToneNow() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error('Web Audio tidak tersedia di browser ini.');
  if (!audioContext || audioContext.state === 'closed') audioContext = new AudioContextClass();
  if (audioContext.state !== 'running') await audioContext.resume();
  if (audioContext.state !== 'running') throw new Error('Audio browser terkunci. Klik Aktifkan suara browser.');
  audioUnlocked = true;
  const now = audioContext.currentTime + 0.025;
  const oscillators = [880, 1175].map((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const start = now + index * 0.13;
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.15, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);
    oscillator.connect(gain); gain.connect(audioContext.destination);
    return new Promise(resolve => {
      oscillator.addEventListener('ended', resolve, { once: true });
      oscillator.start(start); oscillator.stop(start + 0.2);
    });
  });
  await Promise.all(oscillators);
}

function playMp3Now(url, volume = 0.9) {
  if (!url) return Promise.resolve();
  return new Promise(async (resolve, reject) => {
    const audio = new Audio(url);
    activeAudioElement = audio;
    audio.preload = 'auto';
    audio.volume = Math.min(1, Math.max(0, Number(volume ?? 0.9)));
    let settled = false;
    let timeout = null;
    const finish = error => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      if (activeAudioElement === audio) activeAudioElement = null;
      if (error) reject(error); else resolve();
    };
    const onEnded = () => finish();
    const onError = () => finish(new Error('File audio gagal dimuat atau formatnya tidak didukung.'));
    audio.addEventListener('ended', onEnded, { once: true });
    audio.addEventListener('error', onError, { once: true });
    audio.addEventListener('loadedmetadata', () => {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 90;
      timeout = setTimeout(() => finish(new Error('Pemutaran MP3 terlalu lama atau terhenti.')), Math.min(180000, Math.max(15000, duration * 1000 + 8000)));
    }, { once: true });
    try {
      await audio.play();
      if (!timeout) timeout = setTimeout(() => finish(new Error('MP3 tidak selesai diputar.')), 90000);
    } catch (error) { finish(error); }
  });
}

function playSpeechNow(item) {
  return new Promise((resolve, reject) => {
    const synth = window.speechSynthesis;
    if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') {
      reject(new Error('Browser ini tidak menyediakan Text-to-Speech. Gunakan Chrome, Edge, atau Safari terbaru.'));
      return;
    }
    const utterance = new SpeechSynthesisUtterance(item.text);
    const voices = synth.getVoices();
    const settings = item.settings || state.settings || {};
    const selected = settings.voiceName || $('#voice-select')?.value || '';
    const voice = voices.find(entry => entry.name === selected)
      || voices.find(entry => /^id([_-]|$)/i.test(entry.lang || ''))
      || voices.find(entry => entry.default)
      || voices[0]
      || null;
    if (voice) { utterance.voice = voice; utterance.lang = voice.lang || 'id-ID'; }
    else utterance.lang = 'id-ID';
    utterance.rate = Math.min(2, Math.max(0.5, Number(settings.speechRate || 1)));
    utterance.volume = Math.min(1, Math.max(0, Number(settings.speechVolume ?? 0.9)));
    utterance.pitch = 1;
    let finished = false;
    const finish = error => {
      if (finished) return;
      finished = true;
      clearTimeout(watchdog);
      if (error) reject(error); else resolve();
    };
    const watchdog = setTimeout(() => {
      try { synth.cancel(); } catch { /* ignore */ }
      finish(new Error('TTS tidak selesai. Browser mungkin menangguhkan pemutaran.'));
    }, Math.min(90000, Math.max(15000, item.text.length * 180)));
    utterance.onstart = () => setTtsStatus(`Sedang membacakan: ${item.text.slice(0, 90)}`, 'success');
    utterance.onend = () => finish();
    utterance.onerror = event => finish(new Error(`TTS gagal (${event.error || 'kesalahan suara'}).`));
    try {
      if (synth.paused) synth.resume();
      synth.speak(utterance);
    } catch (error) { finish(error); }
  });
}

function updateAudioQueueStatus() {
  const status = $('#audio-queue-status');
  if (!status) return;
  if (audioQueueRunning) status.textContent = `Sedang memutar audio · ${audioQueue.length} item menunggu.`;
  else if (audioQueue.length) status.textContent = `${audioQueue.length} item menunggu di antrean.`;
  else status.textContent = 'Antrean audio kosong. MP3 dan TTS tidak diputar bersamaan.';
}

function enqueueAudioItems(items) {
  const valid = items.filter(Boolean);
  if (!valid.length) return;
  audioQueue.push(...valid);
  if (audioQueue.length > 120) audioQueue.splice(0, audioQueue.length - 120);
  updateAudioQueueStatus();
  void drainAudioQueue();
}

async function drainAudioQueue() {
  if (audioQueueRunning) return;
  audioQueueRunning = true;
  updateAudioQueueStatus();
  while (audioQueue.length) {
    const item = audioQueue.shift();
    updateAudioQueueStatus();
    try {
      if (item.kind === 'speech') {
        await playSpeechNow(item);
      } else if (item.kind === 'sound') {
        if (item.url) {
          try { await playMp3Now(item.url, item.settings?.speechVolume ?? state.settings.speechVolume ?? 0.9); }
          catch (error) {
            console.warn('MP3 alert gagal; memakai bunyi bawaan.', error);
            setTtsStatus(`MP3 gagal diputar; mencoba bunyi alert bawaan. ${error.message}`, 'error');
            await playDashboardToneNow();
          }
        } else {
          await playDashboardToneNow();
        }
      }
    } catch (error) {
      console.warn('Audio queue item failed:', error);
      setTtsStatus(error.message || 'Audio gagal diputar.', 'error');
    }
    // Small gap ensures the previous item has fully released the audio engine.
    await new Promise(resolve => setTimeout(resolve, 140));
  }
  audioQueueRunning = false;
  updateAudioQueueStatus();
}

function speak(text, settings = state.settings) {
  if (!text) return;
  enqueueAudioItems([{ kind: 'speech', text: String(text), settings }]);
}

function handleDashboardSpeak(payload) {
  if (state.nativeCompanionConnected) return; // Android Companion owns audio while connected.
  if (!payload || payload.settings?.ttsEnabled === false) return;
  speak(payload.text, payload.settings || state.settings);
}

function handleDashboardAlert(payload) {
  if (!payload) return;
  if (state.nativeCompanionConnected) { const message = [payload.title, payload.message].filter(Boolean).join(' — '); if (message) toast(message); return; }
  const message = [payload.title, payload.message].filter(Boolean).join(' — ');
  if (message) toast(message);
  const settings = { ...state.settings, ...(payload.settings || {}) };
  const shouldPlaySound = settings.soundAlertsEnabled !== false;
  const shouldSpeak = Boolean(payload.speak && payload.ttsText && settings.ttsEnabled !== false);
  const soundItem = shouldPlaySound ? { kind: 'sound', url: payload.soundUrl || '', settings } : null;
  const speechItem = shouldSpeak ? { kind: 'speech', text: String(payload.ttsText), settings } : null;
  const sequence = settings.audioPriority === 'speech-first'
    ? [speechItem, soundItem]
    : [soundItem, speechItem];
  enqueueAudioItems(sequence);
}

function updateKeepAwakeUI(message = '') {
  const button = $('#keep-awake-button');
  const status = $('#keep-awake-status');
  if (button) button.textContent = keepAwakeRequested ? '☀️ Layar tetap menyala: AKTIF' : '☀️ Cegah layar tidur';
  if (status) status.textContent = message || (keepAwakeRequested
    ? 'Permintaan layar tetap menyala aktif saat LiveFlow berada di depan.'
    : 'Aktifkan agar layar tidak cepat redup saat LiveFlow digunakan.');
}

async function enableKeepAwake() {
  keepAwakeRequested = true;
  try {
    if (window.NoSleep) {
      if (!noSleepInstance) noSleepInstance = new window.NoSleep();
      await noSleepInstance.enable();
      updateKeepAwakeUI('NoSleep aktif. Layar dijaga tetap menyala selama browser mengizinkan.');
      toast('Mode layar tetap menyala diaktifkan.');
      return true;
    }
    if ('wakeLock' in navigator && navigator.wakeLock?.request) {
      nativeWakeLock = await navigator.wakeLock.request('screen');
      nativeWakeLock.addEventListener('release', () => {
        nativeWakeLock = null;
        if (keepAwakeRequested && document.visibilityState === 'visible') updateKeepAwakeUI('Wake Lock dilepas oleh sistem. Ketuk tombol lagi untuk mengaktifkan.');
      });
      updateKeepAwakeUI('Screen Wake Lock aktif selama LiveFlow berada di depan.');
      toast('Mode layar tetap menyala diaktifkan.');
      return true;
    }
    throw new Error('Browser ini belum mendukung NoSleep atau Screen Wake Lock.');
  } catch (error) {
    keepAwakeRequested = false;
    updateKeepAwakeUI(`Tidak dapat menjaga layar tetap menyala: ${error.message || 'izin ditolak'}.`);
    toast('Mode layar tetap menyala tidak didukung atau ditolak browser.');
    return false;
  }
}

async function disableKeepAwake() {
  keepAwakeRequested = false;
  try { noSleepInstance?.disable(); } catch { /* ignore */ }
  noSleepInstance = null;
  try { await nativeWakeLock?.release(); } catch { /* ignore */ }
  nativeWakeLock = null;
  updateKeepAwakeUI('Mode layar tetap menyala dimatikan.');
  toast('Mode layar tetap menyala dimatikan.');
}

async function toggleKeepAwake() {
  if (keepAwakeRequested) await disableKeepAwake();
  else await enableKeepAwake();
}

async function installLiveFlow() {
  if (installPromptEvent) {
    installPromptEvent.prompt();
    const choice = await installPromptEvent.userChoice.catch(() => null);
    installPromptEvent = null;
    pwaInstallAvailable = false;
    if (choice?.outcome === 'accepted') toast('LiveFlow sedang dipasang ke perangkat.');
    else toast('Pemasangan belum dilanjutkan.');
    return;
  }
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) && !window.navigator.standalone) {
    alert('Untuk memasang LiveFlow di iPhone:\n1. Buka website ini di Safari.\n2. Tekan tombol Bagikan.\n3. Pilih Tambahkan ke Layar Utama.');
    return;
  }
  if (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone) {
    toast('LiveFlow sudah dipasang di perangkat ini.');
    return;
  }
  toast('Buka menu browser, lalu pilih Install app atau Tambahkan ke layar utama.');
}

function voiceLanguageLabel(locale) {
  const code = String(locale || '').split(/[-_]/)[0].toLowerCase();
  const names = { id: 'Bahasa Indonesia', jv: 'Bahasa Jawa', su: 'Bahasa Sunda', en: 'Bahasa Inggris', ms: 'Bahasa Melayu', ja: 'Bahasa Jepang', ko: 'Bahasa Korea', zh: 'Bahasa Mandarin', th: 'Bahasa Thailand', vi: 'Bahasa Vietnam', es: 'Bahasa Spanyol', fr: 'Bahasa Prancis', de: 'Bahasa Jerman', pt: 'Bahasa Portugis', ar: 'Bahasa Arab', hi: 'Bahasa Hindi', it: 'Bahasa Italia', nl: 'Bahasa Belanda', ru: 'Bahasa Rusia' };
  return names[code] || String(locale || 'Bahasa tidak diketahui');
}
function renderVoiceOptions() {
  const select = $('#voice-select');
  const languageFilter = $('#voice-language-filter');
  if (!select || !languageFilter) return;
  const previousVoice = select.value || state.settings.voiceName || '';
  const previousLanguage = languageFilter.value || '';
  const languages = [...new Set(availableVoices.map(voice => voice.lang || 'und'))].sort((a, b) => a.localeCompare(b));
  languageFilter.innerHTML = '<option value="">Semua bahasa yang tersedia</option>' + languages.map(lang => `<option value="${esc(lang)}">${esc(voiceLanguageLabel(lang))} · ${esc(lang)}</option>`).join('');
  if (languages.includes(previousLanguage)) languageFilter.value = previousLanguage;
  const filter = languageFilter.value;
  const filtered = filter ? availableVoices.filter(voice => (voice.lang || 'und') === filter) : availableVoices;
  select.innerHTML = '<option value="">Suara default perangkat</option>' + filtered.map(voice => `<option value="${esc(voice.name)}">${esc(voice.name)} · ${esc(voice.lang || 'und')}</option>`).join('');
  if (filtered.some(voice => voice.name === previousVoice)) select.value = previousVoice;
  else if (!filter && availableVoices.some(voice => voice.name === previousVoice)) select.value = previousVoice;
  const hasJavanese = availableVoices.some(voice => /^jv([_-]|$)/i.test(voice.lang || ''));
  const help = $('#voice-language-help');
  if (help) help.textContent = hasJavanese
    ? 'Suara Jawa tersedia di perangkat ini. Pilih Bahasa Jawa untuk menyaring suaranya.'
    : 'Bahasa Jawa belum tersedia dari browser/perangkat ini. Pasang voice pack Jawa jika tersedia; LiveFlow tidak membuat suara bahasa yang tidak disediakan perangkat.';
  const listHelp = $('#voice-list-help');
  if (listHelp) listHelp.textContent = availableVoices.length
    ? `${availableVoices.length} suara terdeteksi di perangkat ini. Setiap perangkat bisa menampilkan daftar suara berbeda.`
    : 'Browser belum menyediakan daftar suara. Periksa text-to-speech di pengaturan sistem perangkat.';
}
function loadVoices() {
  const synth = window.speechSynthesis;
  if (!synth) {
    setTtsStatus('Browser ini tidak mendukung Text-to-Speech.', 'error');
    return;
  }
  availableVoices = synth.getVoices();
  renderVoiceOptions();
  setTtsStatus(availableVoices.length
    ? `${availableVoices.length} suara perangkat tersedia. Pilih bahasa dan suara untuk mencoba.`
    : 'Daftar suara belum tersedia. Coba lagi setelah browser memuat voice pack.', availableVoices.length ? 'success' : 'info');
}

async function saveVoiceSettings() {
  const settings = {
    ttsEnabled: $('#tts-enabled').checked,
    readComments: $('#read-comments').checked,
    readGiftMessages: $('#read-gifts').checked,
    audioOutput: 'dashboard',
    soundAlertsEnabled: $('#sound-alerts-enabled').checked,
    audioPriority: $('#audio-priority').value === 'speech-first' ? 'speech-first' : 'sound-first',
    voiceName: $('#voice-select').value,
    speechLanguage: (availableVoices.find(voice => voice.name === $('#voice-select').value)?.lang || $('#voice-language-filter').value || 'id-ID'),
    speechRate: Number($('#speech-rate').value),
    speechVolume: Number($('#speech-volume').value),
    alertDuration: state.settings.alertDuration || 6
  };
  try {
    const result = await api('/api/settings', { method: 'PUT', body: JSON.stringify(settings) });
    state.settings = result.settings; toast('Pengaturan suara disimpan.');
  } catch (error) { toast(error.message); }
}

async function connectLive(event) {
  event.preventDefault();
  await unlockBrowserAudio();
  const username = $('#username-input').value.trim().replace(/^@/, '');
  if (!username) { toast('Masukkan username TikTok terlebih dahulu.'); return; }
  state.connection = { ...state.connection, connecting: true, error: '' }; renderConnection();
  try {
    const result = await api('/api/connect', { method: 'POST', body: JSON.stringify({ username }) });
    state.connection = result.connection; renderConnection(); toast(`Terhubung ke @${username}.`);
  } catch (error) {
    state.connection = { connected: false, connecting: false, username, error: error.message };
    renderConnection(); toast('Koneksi gagal. Periksa status LIVE dan username.');
  }
}

async function testEvent(type) {
  await unlockBrowserAudio();
  const payload = { type, user: 'Penonton Demo' };
  if (type === 'gift') Object.assign(payload, { gift: 'Mawar', coins: 1, count: 1 });
  if (type === 'comment') Object.assign(payload, { text: '!halo semua' });
  if (type === 'like') Object.assign(payload, { count: 100 });
  try { await api('/api/test-event', { method: 'POST', body: JSON.stringify(payload) }); toast(`Event demo ${type} dikirim.`); }
  catch (error) { toast(error.message); }
}

function initNavigation() {
  $$('.nav-item[data-page]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.page)));
  $$('[data-goto]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.goto)));
  $('#mobile-menu').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  $('#keep-awake-button')?.addEventListener('click', toggleKeepAwake);
  $('#install-app-button')?.addEventListener('click', installLiveFlow);
  $('#install-app-settings')?.addEventListener('click', installLiveFlow);
  // Always start at the Ringkasan home after a fresh visit/reload.
  navigate('dashboard');
}

function initListeners() {
  $('#connect-form').addEventListener('submit', connectLive);
  $('#disconnect-button').addEventListener('click', async () => {
    try { const result = await api('/api/disconnect', { method: 'POST', body: '{}' }); state.connection = result.connection; renderConnection(); toast('Koneksi diputus.'); }
    catch (error) { toast(error.message); }
  });
  $$('[data-test]').forEach(button => button.addEventListener('click', () => testEvent(button.dataset.test)));
  $('#event-filters').addEventListener('click', event => {
    const button = event.target.closest('[data-filter]'); if (!button) return;
    state.eventFilter = button.dataset.filter;
    $$('.filter-tab').forEach(tab => tab.classList.toggle('active', tab === button)); renderEvents();
  });
  $('#clear-events').addEventListener('click', () => { state.events = []; renderEvents(); toast('Tampilan aktivitas dibersihkan.'); });
  $('#new-action').addEventListener('click', () => showActionBuilder());
  $('#close-builder').addEventListener('click', () => $('#action-builder').classList.add('hidden'));
  $('#cancel-action').addEventListener('click', () => $('#action-builder').classList.add('hidden'));
  $('#action-form').elements.triggerType.addEventListener('change', updateTriggerFields);
  $('#action-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const type = form.elements.triggerType.value;
    const payload = {
      name: form.elements.name.value,
      trigger: { type, threshold: Number(form.elements.threshold.value), minCoins: Number(form.elements.threshold.value), keyword: form.elements.keyword.value },
      effects: { title: form.elements.title.value, message: form.elements.message.value, duration: Number(form.elements.duration.value), soundUrl: form.elements.soundUrl.value, speak: form.elements.speak.checked, ttsText: form.elements.ttsText.value }
    };
    try {
      if (state.editingActionId) {
        const original = state.actions.find(item => item.id === state.editingActionId);
        const result = await api(`/api/actions/${state.editingActionId}`, { method: 'PUT', body: JSON.stringify({ ...original, ...payload }) });
        state.actions = state.actions.map(item => item.id === state.editingActionId ? result.action : item);
      } else {
        const result = await api('/api/actions', { method: 'POST', body: JSON.stringify(payload) });
        state.actions.unshift(result.action);
      }
      renderActions(); $('#action-builder').classList.add('hidden'); toast('Aksi berhasil disimpan.');
    } catch (error) { toast(error.message); }
  });
  $('#action-list').addEventListener('click', async event => {
    const del = event.target.closest('[data-action-delete]');
    if (del) {
      if (!confirm('Hapus aksi ini?')) return;
      try { await api(`/api/actions/${del.dataset.actionDelete}`, { method: 'DELETE' }); state.actions = state.actions.filter(a => a.id !== del.dataset.actionDelete); renderActions(); toast('Aksi dihapus.'); } catch (error) { toast(error.message); }
      return;
    }
    const toggle = event.target.closest('[data-action-toggle]');
    if (toggle) {
      const id = toggle.dataset.actionToggle; const action = state.actions.find(item => item.id === id); if (!action) return;
      action.enabled = toggle.checked;
      try { await api(`/api/actions/${id}`, { method: 'PUT', body: JSON.stringify({ enabled: toggle.checked }) }); renderActions(); }
      catch (error) { action.enabled = !toggle.checked; renderActions(); toast(error.message); }
    }
    const card = event.target.closest('.action-card');
    if (card && !event.target.closest('button, input, label')) {
      const action = state.actions.find(item => item.id === card.dataset.actionId); if (action) showActionBuilder(action);
    }
  });
  $('#save-voice').addEventListener('click', saveVoiceSettings);
  $('#voice-language-filter')?.addEventListener('change', renderVoiceOptions);
  $('#enable-audio').addEventListener('click', async () => { const ok = await unlockBrowserAudio(); if (ok) { enqueueAudioItems([{ kind: 'sound', settings: state.settings }, { kind: 'speech', text: 'Speaker LiveFlow sudah aktif. Notifikasi akan berbunyi langsung dari dashboard ini.', settings: state.settings }]); } });
  $('#test-tts').addEventListener('click', async () => { const ok = await unlockBrowserAudio(); if (ok) speak($('#tts-test-text')?.value || 'Halo! Ini adalah tes suara LiveFlow Studio.'); });
  $('#speech-rate').addEventListener('input', event => $('#rate-value').textContent = `${Number(event.target.value).toFixed(1)}×`);
  $('#speech-volume').addEventListener('input', event => $('#volume-value').textContent = `${Math.round(Number(event.target.value) * 100)}%`);
  $('#sound-upload').addEventListener('change', async event => {
    const file = event.target.files?.[0]; if (!file) return;
    const form = new FormData(); form.append('sound', file);
    try {
      const token = readToken();
      const response = await fetch(apiUrl('/api/upload'), { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form }); const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'Upload gagal.');
      await loadSounds(); toast('File suara berhasil diunggah.');
    } catch (error) { toast(error.message); }
    event.target.value = '';
  });
  const openMyInstantsSearch = (query = '') => {
    const destination = query.trim()
      ? `https://www.myinstants.com/en/search/?name=${encodeURIComponent(query.trim())}`
      : 'https://www.myinstants.com/';
    window.open(destination, '_blank', 'noopener,noreferrer');
  };
  $('#myinstants-search-button')?.addEventListener('click', () => openMyInstantsSearch($('#myinstants-query').value));
  $('#myinstants-query')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); openMyInstantsSearch($('#myinstants-query').value); }
  });
  $('#studio-soundboard')?.addEventListener('click', event => {
    const chip = event.target.closest('[data-myinstants-query]');
    if (!chip) return;
    const query = chip.dataset.myinstantsQuery || '';
    $('#myinstants-query').value = query;
    openMyInstantsSearch(query);
  });
  $('#myinstants-file-upload')?.addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!$('#myinstants-rights-check')?.checked) {
      toast('Centang konfirmasi hak/izin audio sebelum mengunggah.');
      $('#myinstants-import-status').textContent = 'Upload dibatalkan: konfirmasi hak/izin audio belum dicentang.';
      event.target.value = '';
      return;
    }
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac)$/i.test(file.name)) {
      toast('Pilih file audio MP3, WAV, OGG, M4A, atau AAC.');
      event.target.value = '';
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toast('Ukuran audio maksimal 3 MB.');
      event.target.value = '';
      return;
    }
    const status = $('#myinstants-import-status');
    status.textContent = `Mengunggah ${file.name}…`;
    const form = new FormData(); form.append('sound', file);
    try {
      const token = readToken();
      const response = await fetch(apiUrl('/api/upload'), { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || `Upload gagal (${response.status}).`);
      await loadSounds();
      status.textContent = `${file.name} berhasil ditambahkan ke Library LiveFlow. Sekarang pilih file ini di Aksi & Event untuk menetapkan pemicu LIVE.`;
      toast('Suara berhasil masuk ke Library LiveFlow.');
      $('#myinstants-rights-check').checked = false;
    } catch (error) {
      status.textContent = error.message || 'Upload audio gagal.';
      toast(status.textContent);
    } finally { event.target.value = ''; }
  });
  $('#workspace-sound-library')?.addEventListener('click', event => {
    const play = event.target.closest('[data-play-sound]');
    if (play) enqueueAudioItems([{ kind: 'sound', url: play.dataset.playSound, settings: state.settings }]);
  });
  $('#sound-library').addEventListener('click', async event => {
    const play = event.target.closest('[data-play-sound]');
    if (play) { enqueueAudioItems([{ kind: 'sound', url: play.dataset.playSound, settings: state.settings }]); }
    const del = event.target.closest('[data-delete-sound]');
    if (del) {
      if (!confirm('Hapus file suara ini?')) return;
      try { await api(`/api/sounds/${encodeURIComponent(del.dataset.deleteSound)}`, { method: 'DELETE' }); await loadSounds(); toast('File suara dihapus.'); }
      catch (error) { toast(error.message); }
    }
  });
  $('#save-goals').addEventListener('click', async () => {
    const goals = {};
    for (const key of ['likes', 'coins', 'follows']) goals[key] = {
      label: $(`#goal-${key}-label`).value,
      target: Number($(`#goal-${key}-target`).value),
      enabled: $(`#goal-${key}-enabled`).checked
    };
    try { const result = await api('/api/goals', { method: 'PUT', body: JSON.stringify(goals) }); state.goals = result.goals; renderStats(); toast('Target LIVE disimpan.'); }
    catch (error) { toast(error.message); }
  });
  $('#studio-video-enabled')?.addEventListener('change', event => {
    state.workspaceVideoVisible = event.target.checked;
    state.mirrorEnabled = state.workspaceVideoVisible;
    socket?.emit('device:mirror-control', { enabled: state.workspaceVideoVisible });
    toast(state.workspaceVideoVisible ? 'Pengiriman gambar LIVE dilanjutkan.' : 'Pengiriman gambar LIVE dijeda.');
    renderStudioWorkspace();
  });
  $('#studio-audio-enabled')?.addEventListener('change', event => {
    state.workspaceAudioEnabled = event.target.checked;
    socket?.emit('device:audio-control', { enabled: state.workspaceAudioEnabled });
    toast(state.workspaceAudioEnabled ? 'Suara notifikasi Companion diaktifkan.' : 'Suara notifikasi Companion dimatikan.');
    renderStudioWorkspace();
  });
  $('#studio-orientation')?.addEventListener('change', event => { state.workspaceOrientation = event.target.value; renderStudioWorkspace(); });
  $('#studio-connect-shortcut')?.addEventListener('click', () => { navigate('dashboard'); $('#username-input')?.focus(); });

  $('#reset-counters').addEventListener('click', async () => {
    if (!confirm('Reset semua penghitung sesi LIVE ke nol?')) return;
    try { await api('/api/reset-counters', { method: 'POST', body: '{}' }); state.counters = { likes: 0, coins: 0, follows: 0, shares: 0, comments: 0 }; renderStats(); toast('Penghitung berhasil direset.'); }
    catch (error) { toast(error.message); }
  });
  $('#edit-username').addEventListener('click', () => { navigate('dashboard'); $('#username-input').focus(); });
  document.body.addEventListener('click', event => {
    const copy = event.target.closest('[data-copy]');
    if (copy) {
      const mode = copy.dataset.copy; const url = overlayUrl(mode);
      navigator.clipboard?.writeText(url).then(() => toast('URL overlay disalin.')).catch(() => toast(url));
    }
    const open = event.target.closest('[data-open-overlay]');
    if (open) window.open(overlayUrl(open.dataset.openOverlay), '_blank', 'noopener');
  });
}

function overlayUrl(mode) {
  const base = apiUrl(`/overlay/${encodeURIComponent(mode)}`);
  return state.overlayKey ? `${base}?key=${encodeURIComponent(state.overlayKey)}` : base;
}

function showLoginGate(message = '') {
  const gate = $('#login-gate');
  if (!gate) return;
  gate.classList.remove('hidden');
  if (message) { $('#login-error').textContent = message; $('#login-error').classList.remove('hidden'); }
  setTimeout(() => $('#login-username')?.focus(), 30);
}

function hideLoginGate() {
  $('#login-gate')?.classList.add('hidden');
  $('#login-error')?.classList.add('hidden');
}

async function authenticate(username, password, mode = 'login') {
  const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
  const response = await fetch(apiUrl(endpoint), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.token) throw new Error(data.error || 'Autentikasi gagal.');
  storeAuth(data.token, data.user?.username || username, $('#remember-me')?.checked !== false);
}

function setAuthMode(mode) {
  authMode = mode;
  const register = mode === 'register';
  $('#login-title').textContent = register ? 'Buat akun LiveFlow' : 'Masuk ke LiveFlow';
  $('#login-description').textContent = register ? 'Buat workspace pribadi untuk mengelola LIVE kamu.' : 'Masuk untuk membuka dashboard LIVE milikmu.';
  $('#login-button').textContent = register ? 'Buat akun dan lanjut →' : 'Masuk ke dashboard →';
  $('#login-password').autocomplete = register ? 'new-password' : 'current-password';
  $('#auth-switch-text').textContent = register ? 'Sudah punya akun?' : 'Belum punya akun?';
  $('#auth-switch').textContent = register ? 'Masuk di sini' : 'Buat akun gratis';
  $('#login-error').classList.add('hidden');
}

function startSocket() {
  if (socket) { socket.disconnect(); socket = null; }
  const script = document.createElement('script');
  script.src = apiUrl('/socket.io/socket.io.js');
  script.onload = () => {
    socket = io(API_ORIGIN, { autoConnect: false, transports: ['websocket', 'polling'], reconnection: true, reconnectionAttempts: Infinity, reconnectionDelay: 1000, reconnectionDelayMax: 10000, auth: { token: readToken() } });
    socket.on('state:update', payload => applyState(payload));
    socket.on('connection:update', connection => { state.connection = connection; renderConnection(); renderStudioWorkspace(); });
    socket.on('live:event', event => { state.events.unshift(event); if (state.events.length > 150) state.events.length = 150; renderEvents(); });
    socket.on('live:speak', handleDashboardSpeak);
    socket.on('live:alert', handleDashboardAlert);
    socket.on('device:companion-status', payload => { state.nativeCompanionConnected = Boolean(payload?.connected); renderStudioWorkspace(); toast(state.nativeCompanionConnected ? 'Audio berpindah ke LiveFlow Companion.' : 'LiveFlow Companion terputus.'); });
    socket.on('device:mirror-status', payload => { state.mirrorConnected = Boolean(payload?.active); state.mirrorEnabled = payload?.enabled !== false; state.workspaceVideoVisible = state.mirrorEnabled; renderStudioWorkspace(); });
    socket.on('device:mirror-control', payload => { state.mirrorEnabled = payload?.enabled !== false; state.workspaceVideoVisible = state.mirrorEnabled; renderStudioWorkspace(); });
    socket.on('device:screen-frame', payload => { if (payload?.data) { state.workspaceFrame = { data: payload.data, width: Number(payload.width) || 0, height: Number(payload.height) || 0, timestamp: Number(payload.timestamp) || Date.now() }; renderStudioWorkspace(); } });
    socket.on('connect_error', error => {
      if (/unauthorized|akses ditolak/i.test(error.message || '')) {
        clearAuth();
        showLoginGate('Sesi login tidak valid. Masuk kembali.');
      }
    });
    socket.connect();
  };
  script.onerror = () => toast('Tidak dapat memuat koneksi real-time dari backend. Periksa URL backend.');
  document.head.appendChild(script);
}

async function enterWorkspace() {
  try {
    const initial = await api('/api/state');
    applyState(initial);
    hideLoginGate();
    navigate('dashboard');
    if (!appStarted) {
      appStarted = true;
      startSocket();
      await loadSounds();
      if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
      setInterval(() => { renderEvents(); }, 15000);
    }
    $('#screen-url').textContent = overlayUrl('screen');
    $('#goals-url').textContent = overlayUrl('goals');
    $('#chat-url').textContent = overlayUrl('chat');
  } catch (error) {
    if (/401|login|kata sandi|sesi/i.test(error.message || '')) showLoginGate();
    else toast('Tidak dapat membaca status aplikasi. Periksa backend.');
  }
}

async function boot() {
  initNavigation(); initListeners();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/service-worker.js').catch(error => console.warn('Service worker registration failed:', error));
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPromptEvent = event; pwaInstallAvailable = true; });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && keepAwakeRequested) {
      // Screen locks are released when the document is hidden; reacquire only after it returns.
      try {
        if (window.NoSleep && noSleepInstance) await noSleepInstance.enable();
        else if ('wakeLock' in navigator && !nativeWakeLock) nativeWakeLock = await navigator.wakeLock.request('screen');
        updateKeepAwakeUI('Layar tetap menyala aktif kembali setelah LiveFlow dibuka.');
      } catch { updateKeepAwakeUI('Sistem melepas Wake Lock. Ketuk tombol Cegah layar tidur lagi.'); }
    } else if (document.visibilityState === 'hidden' && keepAwakeRequested) {
      updateKeepAwakeUI('LiveFlow berpindah ke latar belakang. Sistem HP dapat menangguhkan audio dan koneksi; kembali ke LiveFlow untuk melanjutkan.');
    }
  });
  $('#today-label').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();
  $('#auth-switch').addEventListener('click', () => setAuthMode(authMode === 'login' ? 'register' : 'login'));
  $('#login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('#login-button');
    button.disabled = true; button.textContent = authMode === 'register' ? 'Membuat akun…' : 'Memeriksa…';
    try {
      await authenticate($('#login-username').value.trim(), $('#login-password').value, authMode);
      $('#login-password').value = '';
      await enterWorkspace();
    } catch (error) { showLoginGate(error.message); }
    finally { button.disabled = false; button.textContent = authMode === 'register' ? 'Buat akun dan lanjut →' : 'Masuk ke dashboard →'; }
  });
  $('#logout-button')?.addEventListener('click', () => {
    if (!confirm('Keluar dari akun LiveFlow di perangkat ini?')) return;
    if (socket) { socket.disconnect(); socket = null; }
    clearAuth();
    appStarted = false;
    showLoginGate();
    setAuthMode('login');
    toast('Kamu sudah keluar.');
  });
  setAuthMode('login');
  const token = readToken();
  if (!token) showLoginGate();
  else await enterWorkspace();
}

boot();
