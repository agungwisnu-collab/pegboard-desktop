# Panduan Rilis & One-Click Auto-Update (GitHub Releases)

Aplikasi Pegboard Desktop sudah dilengkapi **One-Click Auto-Update** menggunakan `tauri-plugin-updater` + `tauri-plugin-process`.

## 1. Setup Sekali Saja (Sebelum Rilis Pertama)
1. Buka `src-tauri/tauri.conf.json` dan ganti `OWNER/REPO` pada bagian `plugins.updater.endpoints`:
   ```json
   "endpoints": [
     "https://github.com/NAMA-ORG-ATAU-USER/NAMA-REPO/releases/latest/download/latest.json"
   ]
   ```
   *(Catatan: Untuk akses one-click tanpa token di PC tim, repo GitHub Releases cukup diset **Public** khusus rilis installer, atau gunakan server internal HTTPS statis.)*
2. **Simpan Private Key dengan aman:**
   - Private key berada di: `C:\Users\acer\.tauri\pegboard-desktop.key`
   - **JANGAN** commit private key ke Git! Backup di password manager tim. Public key-nya sudah otomatis tertanam di `src-tauri/tauri.conf.json`.

---

## 2. Cara Merilis Versi Baru (Contoh: `0.1.0` → `0.2.0`)
1. Naikkan nomor `"version"` menjadi `"0.2.0"` di **2 file**:
   - `src-tauri/tauri.conf.json`
   - `src-tauri/Cargo.toml`
2. Build installer bertanda tangan (*signed*) dari Windows PowerShell:
   ```powershell
   npm run build
   ```
   *(Atau secara manual: set `$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content "$env:USERPROFILE\.tauri\pegboard-desktop.key" -Raw).Trim()` dan `$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""` lalu `npm run tauri build`.)*
3. Ambil file hasil build di `src-tauri\target\release\bundle\nsis\`:
   - `Pegboard Desktop_0.2.0_x64-setup.exe`
   - `Pegboard Desktop_0.2.0_x64-setup.exe.sig` *(isi teks file ini adalah nilai `"signature"` di `latest.json`)*
4. Buat file `latest.json` (ganti `0.2.0`, `OWNER/REPO`, tanggal, catatan rilis, dan isi `.sig`):
   ```json
   {
     "version": "0.2.0",
     "notes": "- Flip Clock minimalis di atas rak kayu\n- Autocomplete App Dock + ikon asli aplikasi\n- Seekbar volume sinkron real-time dengan Windows",
     "pub_date": "2026-12-05T10:30:00Z",
     "platforms": {
       "windows-x86_64": {
         "signature": "<TEMPEL ISI FILE .exe.sig DI SINI>",
         "url": "https://github.com/OWNER/REPO/releases/download/v0.2.0/Pegboard.Desktop_0.2.0_x64-setup.exe"
       }
     }
   }
   ```
   *(Tips: GitHub Releases otomatis mengganti spasi nama file menjadi titik `.`, jadi pastikan `url` sama persis dengan link download aset di halaman Release.)*
5. Buat **GitHub Release** baru (tag `v0.2.0`) lalu upload **3 file**:
   - `Pegboard Desktop_0.2.0_x64-setup.exe`
   - `Pegboard Desktop_0.2.0_x64-setup.exe.sig`
   - `latest.json`

---

## 3. Pengalaman Update di PC Anggota Tim
- Aplikasi otomatis mengecek `latest.json` di background saat startup (atau manual lewat **⚙ Pengaturan → 🔄 Update → Cek Pembaruan**).
- Jika ada versi baru, muncul titik merah di ikon `⚙` dan tombol **`⬇️ Update Sekarang`**.
- Sekali klik → unduh + verifikasi signature + pasang + restart otomatis. Seluruh data di `%APPDATA%\com.pegboard.desktop\` (`board.json`, vault, kalender) **tetap aman**.
