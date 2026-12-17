package com.liveflow.companion

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.widget.*
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {
    private val executor = Executors.newSingleThreadExecutor()
    private lateinit var baseInput: EditText
    private lateinit var userInput: EditText
    private lateinit var passInput: EditText
    private lateinit var status: TextView
    private val screenCaptureRequest = 707

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 90)
        buildUi()
        val savedUrl = SecureStore.baseUrl(this)
        if (savedUrl.isNotBlank()) baseInput.setText(savedUrl)
        if (SecureStore.token(this).isNotBlank()) status.text = "Sesi tersimpan. Tekan Mulai audio latar untuk menyambungkan kembali."
    }

    private fun buildUi() {
        val scroll = ScrollView(this)
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(22, 28, 22, 28); setBackgroundColor(0xFFF7FAF8.toInt()) }
        fun label(text: String) = TextView(this).apply { this.text = text; textSize = 14f; setTextColor(0xFF26372C.toInt()); setPadding(0, 13, 0, 6) }
        fun edit(hint: String, inputType: Int = 1) = EditText(this).apply { this.hint = hint; this.inputType = inputType; textSize = 15f; setSingleLine(true); setPadding(14, 12, 14, 12); background = getDrawable(android.R.drawable.edit_text) }
        fun button(text: String, click: () -> Unit) = Button(this).apply { this.text = text; setOnClickListener { click() }; isAllCaps = false }
        val title = TextView(this).apply { text = "LiveFlow Companion"; textSize = 26f; setTextColor(0xFF176D47.toInt()); setPadding(0, 0, 0, 8); setTypeface(typeface, android.graphics.Typeface.BOLD) }
        box.addView(title)
        box.addView(TextView(this).apply { text = "Audio TikTok LIVE tetap aktif melalui layanan latar Android. Login memakai akun LiveFlow yang sama dengan website."; textSize = 13f; setTextColor(0xFF718077.toInt()) })
        box.addView(label("Alamat website LiveFlow")); baseInput = edit("https://nama-project.netlify.app", 33); box.addView(baseInput, lp())
        box.addView(label("Username LiveFlow")); userInput = edit("username akun LiveFlow", 1); box.addView(userInput, lp())
        box.addView(label("Kata sandi LiveFlow")); passInput = edit("Kata sandi", 129); box.addView(passInput, lp())
        box.addView(button("Login & mulai audio latar") { loginAndStart() }, lp(52))
        box.addView(button("Mulai audio latar (sesi tersimpan)") { startAudioWithSavedSession() }, lp(48))
        box.addView(button("Mulai cermin layar TikTok ke Workspace") { requestScreenCapture() }, lp(48))
        box.addView(button("Hentikan cermin layar") { stopService(Intent(this, ScreenMirrorService::class.java)); setStatus("Cermin layar dihentikan.") }, lp(48))
        box.addView(button("Hentikan audio latar") { stopService(Intent(this, AudioBridgeService::class.java)); setStatus("Audio Companion dihentikan.") }, lp(48))
        box.addView(button("Buka dashboard LiveFlow") { val url = baseInput.text.toString().trim().ifBlank { SecureStore.baseUrl(this) }; if (url.isNotBlank()) startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url))) }, lp(48))
        status = TextView(this).apply { text = "Belum tersambung."; textSize = 12f; setTextColor(0xFF176D47.toInt()); setPadding(0, 18, 0, 5) }; box.addView(status)
        box.addView(TextView(this).apply { text = "Cermin layar memerlukan izin Android. Pada Android 14+ pilih berbagi satu aplikasi dan pilih TikTok bila tersedia. Pada Android versi lama, izin dapat mencerminkan seluruh layar. Cuplikan gambar dikirim ke Workspace LIVE, tidak merekam audio TikTok."; textSize = 11f; setTextColor(0xFF7B8980.toInt()); setPadding(0, 12, 0, 0) })
        scroll.addView(box); setContentView(scroll)
    }

    private fun lp(height: Int = ViewGroup.LayoutParams.WRAP_CONTENT) = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height).apply { topMargin = 8 }
    private fun setStatus(text: String) { runOnUiThread { status.text = text } }

    private fun loginAndStart() {
        val base = baseInput.text.toString().trim().trimEnd('/')
        val username = userInput.text.toString().trim()
        val password = passInput.text.toString()
        if (!base.startsWith("https://") || username.isBlank() || password.isBlank()) { setStatus("Isi URL HTTPS, username, dan kata sandi."); return }
        setStatus("Memeriksa akun LiveFlow…")
        executor.execute {
            try {
                val json = JSONObject().put("username", username).put("password", password)
                val request = Request.Builder().url("$base/api/auth/login").post(json.toString().toRequestBody("application/json".toMediaType())).build()
                val response = OkHttpClient().newCall(request).execute()
                val body = response.body?.string().orEmpty()
                val result = JSONObject(body)
                if (!response.isSuccessful || !result.optBoolean("ok", false) || result.optString("token").isBlank()) throw IllegalStateException(result.optString("error", "Login gagal."))
                val token = result.getString("token")
                SecureStore.save(this, base, token)
                runOnUiThread { passInput.text?.clear(); startAudioService(base, token); setStatus("Login berhasil. Audio Companion sedang tersambung.") }
            } catch (e: Exception) { setStatus("Gagal: ${e.message ?: "periksa koneksi"}") }
        }
    }

    private fun startAudioWithSavedSession() {
        val base = baseInput.text.toString().trim().trimEnd('/').ifBlank { SecureStore.baseUrl(this) }
        val token = SecureStore.token(this)
        if (base.isBlank() || token.isBlank()) { setStatus("Login terlebih dahulu."); return }
        SecureStore.save(this, base, token)
        startAudioService(base, token)
    }

    private fun startAudioService(base: String, token: String) {
        val intent = Intent(this, AudioBridgeService::class.java).putExtra("baseUrl", base).putExtra("token", token)
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent) else startService(intent)
        setStatus("Memulai audio latar. Lihat notifikasi LiveFlow Companion.")
    }

    private fun requestScreenCapture() {
        val token = SecureStore.token(this)
        val base = baseInput.text.toString().trim().trimEnd('/').ifBlank { SecureStore.baseUrl(this) }
        if (token.isBlank() || base.isBlank()) { setStatus("Login dahulu sebelum mencerminkan layar."); return }
        val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        startActivityForResult(manager.createScreenCaptureIntent(), screenCaptureRequest)
    }

    @Deprecated("Deprecated by Android API, retained for broad device support")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == screenCaptureRequest) {
            if (resultCode == Activity.RESULT_OK && data != null) {
                val base = baseInput.text.toString().trim().trimEnd('/').ifBlank { SecureStore.baseUrl(this) }
                val token = SecureStore.token(this)
                val intent = Intent(this, ScreenMirrorService::class.java).putExtra("baseUrl", base).putExtra("token", token).putExtra("resultCode", resultCode).putExtra("projectionData", data)
                if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent) else startService(intent)
                setStatus("Cermin layar dimulai. Beralih ke TikTok untuk menampilkan LIVE di Workspace.")
            } else setStatus("Izin cermin layar dibatalkan.")
        }
    }
}
