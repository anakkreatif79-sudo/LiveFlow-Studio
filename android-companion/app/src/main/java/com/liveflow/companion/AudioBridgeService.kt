package com.liveflow.companion

import android.app.*
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.ToneGenerator
import android.os.*
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.core.app.NotificationCompat
import io.socket.client.IO
import io.socket.client.Socket
import org.json.JSONObject
import java.util.ArrayDeque
import java.util.Locale

class AudioBridgeService : Service(), TextToSpeech.OnInitListener {
    private var socket: Socket? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var mediaPlayer: MediaPlayer? = null
    private var tone: ToneGenerator? = null
    private val handler = Handler(Looper.getMainLooper())
    private val queue = ArrayDeque<AudioTask>()
    private var playing = false
    @Volatile private var audioEnabled = true
    private var baseUrl = ""
    private var token = ""
    private data class AudioTask(val type: String, val text: String = "", val url: String = "", val settings: JSONObject = JSONObject())

    override fun onCreate() { super.onCreate(); createChannel(); tts = TextToSpeech(this, this) }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "STOP") { stopSelf(); return START_NOT_STICKY }
        baseUrl = intent?.getStringExtra("baseUrl") ?: SecureStore.baseUrl(this)
        token = intent?.getStringExtra("token") ?: SecureStore.token(this)
        startAsForeground()
        if (baseUrl.isNotBlank() && token.isNotBlank() && socket == null) connectSocket()
        return START_STICKY
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel("liveflow_audio", "LiveFlow Audio", NotificationManager.IMPORTANCE_LOW).apply { description = "Menjaga audio notifikasi LIVE tetap aktif." })
        }
    }

    private fun startAsForeground() {
        val stop = PendingIntent.getService(this, 10, Intent(this, AudioBridgeService::class.java).setAction("STOP"), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(this, "liveflow_audio")
            .setSmallIcon(android.R.drawable.ic_lock_silent_mode_off).setContentTitle("LiveFlow Companion aktif")
            .setContentText("Menunggu komentar, gift, follow, dan like TikTok LIVE.")
            .setOngoing(true).addAction(0, "Hentikan", stop).build()
        if (Build.VERSION.SDK_INT >= 29) startForeground(1001, notification, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        else startForeground(1001, notification)
    }

    private fun connectSocket() {
        try {
            val options = IO.Options().apply {
                forceNew = true; reconnection = true; reconnectionAttempts = Int.MAX_VALUE; reconnectionDelay = 1500
                auth = mapOf("token" to token, "clientType" to "android-audio-companion")
                transports = arrayOf("websocket", "polling")
            }
            socket = IO.socket(baseUrl, options)
            socket?.on(Socket.EVENT_CONNECT) { _ -> postStatus("Audio Companion tersambung ke LiveFlow.") }
            socket?.on(Socket.EVENT_CONNECT_ERROR) { args -> postStatus("Koneksi audio gagal: ${args.firstOrNull() ?: "error"}") }
            socket?.on("live:speak") { args ->
                val payload = args.firstOrNull() as? JSONObject ?: return@on
                val settings = payload.optJSONObject("settings") ?: JSONObject()
                if (audioEnabled && settings.optBoolean("ttsEnabled", true)) enqueue(listOf(AudioTask("speech", text = payload.optString("text"), settings = settings)))
            }
            socket?.on("live:alert") { args ->
                val payload = args.firstOrNull() as? JSONObject ?: return@on
                if (!audioEnabled) return@on
                val settings = payload.optJSONObject("settings") ?: JSONObject()
                val sound = settings.optBoolean("soundAlertsEnabled", true)
                val speak = payload.optBoolean("speak") && settings.optBoolean("ttsEnabled", true) && payload.optString("ttsText").isNotBlank()
                val soundTask = if (sound) AudioTask("sound", url = payload.optString("soundUrl"), settings = settings) else null
                val speechTask = if (speak) AudioTask("speech", text = payload.optString("ttsText"), settings = settings) else null
                val items = if (settings.optString("audioPriority") == "speech-first") listOfNotNull(speechTask, soundTask) else listOfNotNull(soundTask, speechTask)
                enqueue(items)
            }
            socket?.on("device:audio-control") { args ->
                val data = args.firstOrNull() as? JSONObject ?: JSONObject()
                audioEnabled = data.optBoolean("enabled", true)
                postStatus(if (audioEnabled) "Suara Companion diaktifkan dari Workspace." else "Suara Companion dimatikan dari Workspace.")
            }
            socket?.connect()
        } catch (e: Exception) { postStatus("Tidak dapat membuat koneksi: ${e.message}") }
    }

    private fun enqueue(items: List<AudioTask>) {
        synchronized(queue) { items.forEach { if (it.text.isNotBlank() || it.url.isNotBlank() || it.type == "sound") queue.addLast(it) } }
        drain()
    }

    private fun drain() {
        if (playing || queue.isEmpty()) return
        if (!ttsReady) return
        val item = synchronized(queue) { if (queue.isEmpty()) null else queue.removeFirst() } ?: return
        playing = true
        if (item.type == "speech") playSpeech(item) else playSound(item)
    }

    private fun playSpeech(item: AudioTask) {
        val engine = tts ?: run { finishItem(); return }
        val languageTag = item.settings.optString("speechLanguage", "id-ID").replace('_', '-')
        val locale = Locale.forLanguageTag(languageTag).takeIf { it.language.isNotBlank() } ?: Locale("id", "ID")
        val availability = engine.isLanguageAvailable(locale)
        if (availability >= TextToSpeech.LANG_AVAILABLE) engine.language = locale else engine.language = Locale("id", "ID")
        val rate = item.settings.optDouble("speechRate", 1.0).toFloat().coerceIn(.5f, 2f)
        val volume = item.settings.optDouble("speechVolume", .9).toFloat().coerceIn(0f, 1f)
        engine.setSpeechRate(rate)
        val params = Bundle().apply { putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume) }
        val id = "lf-${System.currentTimeMillis()}"
        val result = engine.speak(item.text, TextToSpeech.QUEUE_FLUSH, params, id)
        if (result == TextToSpeech.ERROR) finishItem()
    }

    private fun playSound(item: AudioTask) {
        if (item.url.isBlank()) {
            try { tone?.release(); tone = ToneGenerator(AudioManager.STREAM_MUSIC, 85); tone?.startTone(ToneGenerator.TONE_PROP_ACK, 420) } catch (_: Exception) {}
            handler.postDelayed({ finishItem() }, 500)
            return
        }
        try {
            val url = if (item.url.startsWith("http")) item.url else baseUrl.trimEnd('/') + "/" + item.url.trimStart('/')
            mediaPlayer?.release()
            mediaPlayer = MediaPlayer().apply {
                setAudioStreamType(AudioManager.STREAM_MUSIC)
                setDataSource(url)
                setOnPreparedListener { it.start() }
                setOnCompletionListener { finishItem() }
                setOnErrorListener { _, _, _ -> finishItem(); true }
                prepareAsync()
            }
        } catch (_: Exception) { finishItem() }
    }

    private fun finishItem() {
        try { mediaPlayer?.release() } catch (_: Exception) {}
        mediaPlayer = null
        playing = false
        handler.postDelayed({ drain() }, 130)
    }

    override fun onInit(status: Int) {
        // Mark initialization complete even on failure so an unavailable engine cannot block the entire alert queue.
        ttsReady = true
        if (status == TextToSpeech.SUCCESS) {
            tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {}
                override fun onDone(utteranceId: String?) { handler.post { finishItem() } }
                @Deprecated("Deprecated in Java") override fun onError(utteranceId: String?) { handler.post { finishItem() } }
                override fun onError(utteranceId: String?, errorCode: Int) { handler.post { finishItem() } }
            })
            tts?.language = Locale("id", "ID")
        }
        drain()
    }

    private fun postStatus(message: String) { handler.post { getSharedPreferences("liveflow_companion", MODE_PRIVATE).edit().putString("lastStatus", message).apply() } }
    override fun onBind(intent: Intent?) = null
    override fun onDestroy() {
        try { socket?.disconnect(); socket?.close() } catch (_: Exception) {}
        try { mediaPlayer?.release(); tone?.release(); tts?.stop(); tts?.shutdown() } catch (_: Exception) {}
        super.onDestroy()
    }
}
