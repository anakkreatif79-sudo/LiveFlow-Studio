## Build APK melalui GitHub Actions
1. Upload isi ZIP ini langsung ke root repository GitHub (pastikan `package.json`, `netlify.toml`, `public/`, `netlify/`, `android-companion/`, dan `.github/` terlihat di root).
2. Workflow `.github/workflows/build-liveflow-companion.yml` berjalan otomatis ketika file Android diubah. Jika tidak berjalan, buka tab Actions dan pilih `Build LiveFlow Companion APK` → Run workflow.
3. Setelah selesai, buka workflow run → Artifacts → unduh `liveflow-companion-debug-apk`.
4. Ekstrak artifact dan pasang `app-debug.apk` pada Android. Ini debug APK untuk uji coba, bukan rilis Play Store.

## Cara menggunakan
1. Buka website LiveFlow dan hubungkan username TikTok LIVE dari Ringkasan.
2. Pasang dan buka LiveFlow Companion di Android. Masukkan URL HTTPS website, username dan password LiveFlow yang sama. Tekan Login & mulai audio latar.
3. Pastikan notifikasi `LiveFlow Companion aktif` terlihat. Lalu buka TikTok; TTS dan alert diterima melalui foreground service Android.
4. Untuk gambar LIVE di Workspace, kembali ke Companion → Mulai cermin layar → setujui dialog Android. Pilih TikTok bila ada opsi berbagi satu aplikasi. Kembali ke TikTok.
5. Di Workspace, matikan/nyalakan `Tampilkan gambar` untuk menjeda/melanjutkan upload frame. Matikan/nyalakan `Suara notifikasi` untuk mengontrol suara Companion.
6. Hentikan service dari notifikasi Companion setelah selesai LIVE.

## Batasan & privasi
- Companion native saat ini hanya Android. Belum ada companion iOS. PWA iPhone tidak dapat menjamin audio berjalan ketika Safari ditangguhkan.
- Android foreground service lebih cocok untuk audio latar, tetapi OS/OEM, force-stop, reboot, battery saver, atau server Netlify yang berhenti tetap dapat memutus layanan. Atur izin background/autostart/battery unrestricted bila perangkat menyediakan.
- Pada Android 8 (API 26), screen mirror dapat menangkap seluruh layar. Pastikan tidak ada aplikasi/informasi pribadi di layar saat berbagi. Gambar dikirim melalui internet ke server LiveFlow milikmu.
- Screen mirror berupa snapshot sekitar 1.2 detik, bukan video lancar full-FPS dan tidak mengambil audio TikTok.
- TikTok event connector bersifat komunitas/tidak resmi; perubahan protokol TikTok dapat memengaruhi koneksi. Koneksi event tidak menyediakan live video stream, sehingga Workspace menggunakan Android MediaProjection.
- Backend Netlify dan database harus tetap tersedia. Jika kredit Netlify habis/server berhenti, event dan audio latar tidak akan diterima.

## Pembaruan v2.0.8
- Kontrol gambar Workspace kini menjeda/melanjutkan pengiriman frame melalui service Android.
- Status mirror membawa informasi aktif/dijeda.
- Pilihan bahasa TTS disimpan ke setting server dan dibaca Android Companion dengan locale perangkat.
- Perbaikan tindakan Hentikan pada notifikasi Audio Companion.
