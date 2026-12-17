package com.liveflow.companion

import android.app.*
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.*
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import io.socket.client.IO
import io.socket.client.Socket
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.Base64

class ScreenMirrorService : Service() {
    private var projection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var socket: Socket? = null
    private var lastFrameAt = 0L
    @Volatile private var mirrorEnabled = true
    private var baseUrl = ""
    private var token = ""
    private var thread: HandlerThread? = null
    private var handler: Handler? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "STOP") { stopSelf(); return START_NOT_STICKY }
        baseUrl = intent?.getStringExtra("baseUrl") ?: SecureStore.baseUrl(this)
        token = intent?.getStringExtra("token") ?: SecureStore.token(this)
        startAsForeground()
        val resultCode = intent?.getIntExtra("resultCode", Activity.RESULT_CANCELED) ?: Activity.RESULT_CANCELED
        @Suppress("DEPRECATION")
        val data: Intent? = if (Build.VERSION.SDK_INT >= 33) intent?.getParcelableExtra("projectionData", Intent::class.java) else intent?.getParcelableExtra("projectionData")
        if (resultCode == Activity.RESULT_OK && data != null && projection == null) startProjection(resultCode, data)
        return START_NOT_STICKY
    }

    private fun startAsForeground() {
        if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("liveflow_mirror", "LiveFlow Screen Mirror", NotificationManager.IMPORTANCE_LOW))
        val stopIntent = PendingIntent.getService(this, 21, Intent(this, ScreenMirrorService::class.java).setAction("STOP"), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(this, "liveflow_mirror").setSmallIcon(android.R.drawable.ic_menu_view)
            .setContentTitle("LiveFlow mencerminkan layar").setContentText("Cuplikan layar dikirim ke Workspace LIVE.").setOngoing(true)
            .addAction(0, "Hentikan", stopIntent).build()
        if (Build.VERSION.SDK_INT >= 29) startForeground(1002, notification, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION) else startForeground(1002, notification)
    }

    private fun startProjection(resultCode: Int, data: Intent) {
        try {
            val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            projection = manager.getMediaProjection(resultCode, data)
            projection?.registerCallback(object : MediaProjection.Callback() { override fun onStop() { stopSelf() } }, Handler(Looper.getMainLooper()))
            thread = HandlerThread("LiveFlowMirror").also { it.start() }; handler = Handler(thread!!.looper)
            val metrics = DisplayMetrics()
            val windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
            @Suppress("DEPRECATION")
            windowManager.defaultDisplay.getRealMetrics(metrics)
            val scale = minOf(1f, 1080f / metrics.widthPixels.toFloat(), 1920f / metrics.heightPixels.toFloat())
            val width = (metrics.widthPixels * scale).toInt().coerceAtLeast(1)
            val height = (metrics.heightPixels * scale).toInt().coerceAtLeast(1)
            val density = metrics.densityDpi
            imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
            imageReader?.setOnImageAvailableListener({ reader -> capture(reader) }, handler)
            virtualDisplay = projection?.createVirtualDisplay("LiveFlow TikTok Mirror", width, height, density, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, imageReader?.surface, null, handler)
            connectSocket()
        } catch (e: Exception) { stopSelf() }
    }

    private fun connectSocket() {
        try {
            val opts = IO.Options().apply { forceNew = true; reconnection = true; reconnectionAttempts = Int.MAX_VALUE; auth = mapOf("token" to token, "clientType" to "android-screen-mirror"); transports = arrayOf("websocket", "polling") }
            socket = IO.socket(baseUrl, opts)
            socket?.on(Socket.EVENT_CONNECT) { _ ->
                socket?.emit("device:mirror-status", JSONObject().put("active", true).put("enabled", mirrorEnabled))
            }
            socket?.on("device:mirror-control") { args ->
                val payload = args.firstOrNull() as? JSONObject ?: JSONObject()
                mirrorEnabled = payload.optBoolean("enabled", true)
                socket?.emit("device:mirror-status", JSONObject().put("active", true).put("enabled", mirrorEnabled))
            }
            socket?.connect()
        } catch (_: Exception) { }
    }

    private fun capture(reader: ImageReader) {
        val now = SystemClock.elapsedRealtime()
        if (now - lastFrameAt < 1200) return
        val image = try { reader.acquireLatestImage() } catch (_: Exception) { null } ?: return
        lastFrameAt = now
        if (!mirrorEnabled) { image.close(); return }
        try {
            val bitmap = imageToBitmap(image) ?: return
            val maxW = 520
            val scaled = if (bitmap.width > maxW) Bitmap.createScaledBitmap(bitmap, maxW, (bitmap.height * maxW.toFloat() / bitmap.width).toInt().coerceAtLeast(1), true) else bitmap
            val out = ByteArrayOutputStream(); scaled.compress(Bitmap.CompressFormat.JPEG, 38, out)
            val encoded = Base64.getEncoder().encodeToString(out.toByteArray())
            if (encoded.length <= 400_000) {
                socket?.emit("device:screen-frame", JSONObject().put("data", "data:image/jpeg;base64,$encoded").put("width", scaled.width).put("height", scaled.height).put("timestamp", System.currentTimeMillis()))
            }
            if (scaled !== bitmap) scaled.recycle(); bitmap.recycle()
        } catch (_: Exception) { } finally { image.close() }
    }

    private fun imageToBitmap(image: Image): Bitmap? {
        val plane = image.planes.firstOrNull() ?: return null
        val buffer = plane.buffer
        val pixelStride = plane.pixelStride; val rowStride = plane.rowStride
        val rowPadding = rowStride - pixelStride * image.width
        val paddedWidth = image.width + rowPadding / pixelStride
        val full = Bitmap.createBitmap(paddedWidth, image.height, Bitmap.Config.ARGB_8888)
        buffer.rewind(); full.copyPixelsFromBuffer(buffer)
        val cropped = Bitmap.createBitmap(full, 0, 0, image.width, image.height)
        full.recycle()
        return cropped
    }

    override fun onBind(intent: Intent?) = null
    override fun onDestroy() {
        try { socket?.emit("device:mirror-status", JSONObject().put("active", false).put("enabled", false)); socket?.disconnect(); socket?.close() } catch (_: Exception) {}
        try { virtualDisplay?.release(); imageReader?.close(); projection?.stop(); thread?.quitSafely() } catch (_: Exception) {}
        super.onDestroy()
    }
}
