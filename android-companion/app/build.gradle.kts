plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

android {
    namespace = "com.liveflow.companion"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.liveflow.companion"
        minSdk = 26
        targetSdk = 35
        versionCode = 208
        versionName = "2.0.8"
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("io.socket:socket.io-client:2.1.1")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
}
