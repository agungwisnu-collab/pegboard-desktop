# Retro Pegboard Desktop (RPD)
> **Interactive Desktop Live Wallpaper & Productivity Station**  
> Dibangun dengan **Tauri (Rust + WebView2)** dan terintegrasi dua arah dengan **Google Tasks** & **Google Calendar**.

---

## 📑 Daftar Isi
1. [Ringkasan Proyek](#1-ringkasan-proyek)
2. [Perbandingan Arsitektur: Metode Lama vs. Tauri/Rust](#2-perbandingan-arsitektur)
3. [Spesifikasi Fitur Utama](#3-spesifikasi-fitur-utama)
4. [Arsitektur Teknis & Mekanisme Windows Desktop](#4-arsitektur-teknis)
5. [Integrasi Google Cloud & OAuth 2.0](#5-integrasi-google-cloud--oauth-20)
6. [Struktur Direktori Proyek](#6-struktur-direktori-proyek)
7. [Panduan Instalasi & Development](#7-panduan-instalasi--development)
8. [Roadmap Pengembangan](#8-roadmap-pengembangan)

---

## 1. Ringkasan Proyek
**Retro Pegboard Desktop** adalah aplikasi desktop Windows yang mengubah latar belakang desktop menjadi stasiun produktivitas interaktif dengan estetika *Retro Pegboard 70s/80s* (warna mustard, sage green, terracotta, aksen kayu, dan pixel art).

Aplikasi ini berjalan sebagai aplikasi mandiri (*standalone executable*) yang menempel langsung pada lapisan wallpaper desktop di bawah ikon Windows, tanpa memerlukan aplikasi pihak ketiga seperti Lively Wallpaper ataupun skrip batch (`.bat`) manual.

---

## 2. Perbandingan Arsitektur

| Aspek | Metode Asli (Lively Wallpaper + Batch) | Metode Baru (Tauri + Rust + WebView2) |
| :--- | :--- | :--- |
| **Kemandirian Aplikasi** | Bergantung pada Lively Wallpaper (MS Store) | **100% Mandiri** (1 file `.exe` portabel) |
| **Konsumsi Memori (RAM)** | ~350 MB – 600 MB (Lively + Chromium Instance) | **~35 MB – 65 MB** (Hemat resource via native WebView2) |
| **Sinkronisasi Kalender** | iCal link (Read-only, delay 15-60 menit) | **Google Calendar API** (Direct REST, instan) |
| **To-Do List** | Tersimpan di local storage browser saja | **Google Tasks Two-Way Sync** (Sinkron ke HP) |
| **Backup Jurnal** | Menjalankan skrip batch `.bat` terpisah | **Native Rust File I/O** (Otomatis menulis `.md`) |
| **Distribusi ke Rekan** | Konfigurasi manual banyak file | **Tinggal bagikan installer / file `.exe`** |

---

## 3. Spesifikasi Fitur Utama

### A. Canvas Retro Pegboard
* Visual pegboard dengan lubang-lubang realistis, rak kayu gantung, dan pin tematik.
* Kolom kiri khusus yang didedikasikan untuk tempat berbarisnya ikon shortcut folder Windows.
* Jam dinding retro dan penanggalan yang diperbarui secara otomatis.

### B. Google Tasks Two-Way Sync (To-Do List)
* Mengambil daftar tugas langsung dari akun Google pengguna.
* **Interaksi Dua Arah:**
  * Mencentang tugas di desktop $\rightarrow$ otomatis tercentang selesai di aplikasi Google Tasks di HP (Android/iOS).
  * Menambah tugas baru di desktop $\rightarrow$ langsung terkirim ke Google Tasks.
  * Tugas baru yang dibuat di HP $\rightarrow$ otomatis muncul di desktop.

### C. Google Calendar Real-Time Sync
* Widget kalender bulanan interaktif.
* Agenda harian (*Upcoming Events*) yang menampilkan rapat, acara, dan deadline tugas.
* Terhubung via Google Calendar REST API tanpa delay caching iCal.

### D. Draggable Sticky Notes
* Catatan tempel kertas memo dengan selotip virtual.
* Dapat digeser (*drag-and-drop*) secara bebas di atas area pegboard.
* Posisi koordinat ($X, Y$) dan isi catatan tersimpan permanen di penyimpanan lokal (SQLite / JSON).

### E. Pomodoro Timer & Focus Tracker
* Timer fokus standar 25 menit fokus / 5 menit rehat (bisa dikustomisasi).
* Dilengkapi efek audio relaksasi/klik mekanik retro dan chime penanda selesai.
* Statistik harian: jumlah sesi fokus yang berhasil diselesaikan dan akumulasi menit fokus.

### F. Desktop Pet (Pixel Calico Cat)
* Maskot kucing kaliko dengan animasi pixel art retro di atas rak kayu.
* **State Machine Kucing:**
  * `IDLE`: Menjilati bulu / meregangkan tubuh.
  * `WALKING`: Berjalan santai bolak-balik di sepanjang rak pegboard.
  * `SLEEPING`: Tidur pulas selama sesi Pomodoro fokus aktif.
  * `CLICKED`: Mengeluarkan animasi hati saat diklik oleh pengguna.

### G. Daily Journal System
* Tombol buku harian di rak yang membuka pop-up jurnal retro bergaris.
* Fitur pengisian:
  * Indikator Mood harian.
  * 3 Hal yang Disyukuri (*Daily Gratitude*).
  * Lembar cerita bebas dengan penghitung kata (*word count*).
* **Auto-Backup Lokal:** Setiap tulisan otomatis disimpan sebagai file Markdown (`.md`) harian di folder `Documents/RetroDesk/Jurnal/YYYY-MM-DD.md`.

---

## 4. Arsitektur Teknis

### A. Diagram Alur Sistem
```
+-----------------------------------------------------------------+
|                        DESKTOP WINDOWS                          |
|                                                                 |
|   [ Ikon Folder Desktop ] (SHELLDLL_DefView)                    |
|             │                                                   |
|             ▼ (Berada di atas)                                  |
|   ┌─────────────────────────────────────────────────────────┐   |
|   │     Jendela Tauri (Telah di-SetParent ke WorkerW)       │   |
|   │  ┌───────────────────────────────────────────────────┐  │   |
|   │  │              Frontend (HTML/CSS/JS)               │  │   |
|   │  │  - Retro Pegboard Canvas    - Draggable Sticky    │  │   |
|   │  │  - Pomodoro Timer           - Pixel Pet (Cat)     │  │   |
|   │  │  - Google Tasks List        - Calendar View       │  │   |
|   │  └─────────────────────────┬─────────────────────────┘  │   |
|   │                            │ (Tauri IPC Invoke)         │   |
|   │  ┌─────────────────────────▼─────────────────────────┐  │   |
|   │  │                 Backend (Rust)                    │  │   |
|   │  │  - Win32 Desktop Embedding Engine                 │  │   |
|   │  │  - Google OAuth2 & PKCE Auth Manager              │  │   |
|   │  │  - Background Sync Worker (Tasks & Calendar)      │  │   |
|   │  │  - Local File System Storage (Journal .md)        │  │   |
|   │  └─────────────────────────┬─────────────────────────┘  │   |
|   └────────────────────────────┼────────────────────────────┘   |
+--------------------------------┼--------------------------------+
                                 ▼ (HTTPS REST)
               [ Google Cloud Platform APIs ]
               - Google Tasks API v1
               - Google Calendar API v3
```

### B. Mekanisme Win32 Desktop Pinning
Untuk menempatkan jendela aplikasi di belakang ikon desktop Windows:
1. Cari jendela sistem `Progman` menggunakan `FindWindowW`.
2. Kirim pesan Windows tidak terdokumentasi `0x052C` menggunakan `SendMessageTimeoutW` untuk memerintahkan Windows memunculkan jendela `WorkerW` khusus di balik `SHELLDLL_DefView`.
3. Telusuri jendela saudara (*sibling windows*) untuk menemukan handle `WorkerW` yang tepat.
4. Panggil `SetParent(tauri_hwnd, workerw_hwnd)` sehingga jendela WebView Tauri berpindah menjadi anak dari `WorkerW`.

---

## 5. Integrasi Google Cloud & OAuth 2.0

### Langkah Konfigurasi Google Cloud Console:
1. Buka [Google Cloud Console](https://console.cloud.google.com).
2. Buat proyek baru dengan nama: `Retro-Pegboard-Desktop`.
3. Di menu **APIs & Services ➔ Library**, aktifkan:
   * **Google Tasks API**
   * **Google Calendar API**
4. Konfigurasikan **OAuth Consent Screen**:
   * User Type: **External**.
   * App Name: `Retro Pegboard Desktop`.
   * Scopes yang ditambahkan:
     * `https://www.googleapis.com/auth/tasks`
     * `https://www.googleapis.com/auth/calendar.readonly`
   * Publishing Status: Biarkan tetap **Testing**.
   * **Test Users:** Masukkan alamat email Gmail Anda serta rekan-rekan Anda yang akan menggunakan aplikasi ini (maksimal 100 email).
5. Buat Kredensial OAuth:
   * Buka menu **Credentials ➔ Create Credentials ➔ OAuth Client ID**.
   * Application Type: **Desktop App**.
   * Beri nama `Pegboard-Desktop-Client`.
   * Salin `Client ID` dan `Client Secret` ke konfigurasi aplikasi.

---

## 6. Struktur Direktori Proyek

```
D:\Project\pegboard-desktop/
├── src-tauri/                     # Backend Rust (Tauri Core)
│   ├── src/
│   │   ├── main.rs                # Entry point aplikasi & handler IPC
│   │   ├── win32_desktop.rs       # Logika pelekatan jendela ke WorkerW
│   │   ├── google_auth.rs         # OAuth2 PKCE login flow & token refresh
│   │   ├── google_tasks.rs        # Client API untuk Google Tasks
│   │   ├── google_calendar.rs     # Client API untuk Google Calendar
│   │   └── journal.rs             # File I/O untuk penulisan file Markdown harian
│   ├── Cargo.toml                 # Dependensi Rust (windows-rs, reqwest, oauth2, serde)
│   ├── tauri.conf.json            # Konfigurasi jendela & permissions Tauri
│   └── icons/                     # Ikon aplikasi
│
├── src/                           # Frontend UI (Pegboard Canvas)
│   ├── index.html                 # Struktur utama canvas pegboard
│   ├── css/
│   │   ├── pegboard.css           # Styling retro, motif lubang pegboard, rak kayu
│   │   ├── widgets.css            # Desain sticky notes, kalender, to-do, & jurnal
│   │   └── retro-theme.css        # Palet warna 70s (mustard, sage, terracotta)
│   ├── js/
│   │   ├── app.js                 # Inisialisasi utama & komunikasi Tauri
│   │   ├── tasks.js               # Handler interaksi checklist to-do
│   │   ├── calendar.js            # Renderer kalender & agenda
│   │   ├── sticky.js              # Interaksi drag-and-drop sticky notes
│   │   ├── pomodoro.js            # Logika timer & counter sesi
│   │   ├── pet.js                 # Sprite animator & state machine kucing pixel
│   │   └── journal.js             # Modal jurnal & pemicu auto-backup
│   └── assets/                    # Gambar sprite pixel art, audio chime, tape visual
│
└── README.md                      # Dokumentasi komprehensif proyek
```

---

## 7. Panduan Instalasi & Development

### Prasyarat Sistem:
1. **Node.js** (Versi 18 atau 20+): [nodejs.org](https://nodejs.org/)
2. **Rust & Cargo**: Pasang melalui [rustup.rs](https://rustup.rs/)
3. **Microsoft C++ Build Tools** (disertakan saat instalasi Visual Studio Community / Rust).
4. **WebView2 Runtime** (secara default sudah terpasang di Windows 10 & 11).

### Langkah Memulai Pengembangan:
```bash
# 1. Buka folder proyek di terminal
cd D:\Project\pegboard-desktop

# 2. Inisialisasi struktur Tauri
npm create tauri-app@latest .

# 3. Jalankan dalam mode development
npm run tauri dev

# 4. Melakukan kompilasi menjadi file .exe siap pakai
npm run tauri build
```

---

## 8. Roadmap Pengembangan

- [ ] **Fase 1: Fondasi Shell Desktop (Tauri & Win32)**
  - Inisialisasi proyek Tauri.
  - Implementasi fungsi pelekatan jendela ke layer `WorkerW` di Windows.
- [ ] **Fase 2: Antarmuka Retro Pegboard (Canvas UI)**
  - Implementasi layout pegboard retro dengan CSS Grid/Flexbox.
  - Implementasi widget sticky notes yang dapat di-drag.
  - Implementasi Pomodoro timer & animasi sprite kucing.
- [ ] **Fase 3: Integrasi Google APIs**
  - Implementasi autentikasi Google OAuth2 di backend Rust.
  - Integrasi dua arah dengan Google Tasks API.
  - Integrasi agenda Google Calendar API.
- [ ] **Fase 4: Daily Journal & Persistence**
  - Modal jurnal harian dengan fitur auto-save ke `.md`.
  - Penyimpanan preferensi lokal ke SQLite/JSON.
- [ ] **Fase 5: Packaging & Testing Rekan**
  - Pengujian instalasi di komputer rekan via OAuth Testing mode.
  - Pembuatan file installer tunggal (`.msi` / `.exe`).
