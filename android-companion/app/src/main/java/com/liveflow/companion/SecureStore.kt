package com.liveflow.companion

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

object SecureStore {
    private const val FILE = "liveflow_companion_secure"
    private fun prefs(context: Context) = EncryptedSharedPreferences.create(
        context, FILE,
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )
    fun save(context: Context, baseUrl: String, token: String) {
        prefs(context).edit().putString("baseUrl", baseUrl).putString("token", token).apply()
    }
    fun baseUrl(context: Context) = prefs(context).getString("baseUrl", "") ?: ""
    fun token(context: Context) = prefs(context).getString("token", "") ?: ""
    fun clear(context: Context) = prefs(context).edit().remove("token").apply()
}
