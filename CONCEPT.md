# Konsep MVP: Pegboard Desktop

Dokumen handoff untuk eksekusi pengembangan. Detail visi penuh ada di [README.md](README.md).

## Lingkup MVP
UI pegboard statis dengan data lokal. Belum ada Google API, Pomodoro, kucing, atau jurnal.

1. Menampilkan pegboard (grid lubang dan slot yang jumlahnya dapat diatur, beserta opsi jarak/margin dari tepi layar).
2. Menampilkan **whiteboard to-do** (grup daftar task dalam satu papan yang ukurannya bisa diatur, dengan garis latar ikut scroll bersama teks).
3. Menampilkan **tali rami (twine string)** yang dipasang di antara 2 pin slot pegboard (bisa diatur panjang/pendek, lurus, serong, maupun vertikal) dengan simulasi fisika lendutan natural sesuai beban notes.
4. Menampilkan **sticky note berkonsep jepitan kayu** yang dijepit pada tali rami, dengan layering seragam per tali, ukuran seragam yang bisa diatur, dan dapat menjulur melewati tepi pegboard saat berada di pinggir papan.
5. Menambah, mengedit, mencentang (item to-do), dan menghapus kartu/tali/task secara lokal.

## Lingkungan
- Windows 11 26H2, satu monitor.
- Struktur `Progman`/`WorkerW` mengikuti perilaku 24H2 atau lebih baru, jadi `0x052C` harus diuji langsung di Fase B.

## Model data (JSON lokal)
```json
{
  "grid": { "cols": 32, "rows": 18 },
  "settings": { "noteSize": 3.0, "wbWidth": 7, "wbHeight": 9, "boardMargin": 24, "theme": "pegboard-retro" },
  "strings": [
    {
      "id": "s1",
      "start": { "col": 10, "row": 2 },
      "end": { "col": 27, "row": 3 }
    }
  ],
  "items": [
    {
      "id": "wb1",
      "type": "whiteboard",
      "title": "To-Do List",
      "tasks": [
        { "id": "t1", "text": "Beli kopi bubuk", "done": false },
        { "id": "t2", "text": "Review desain pegboard", "done": true }
      ],
      "slot": { "col": 1, "row": 1 },
      "span": { "w": 7, "h": 9 }
    },
    {
      "id": "n1",
      "type": "note",
      "text": "Ide...",
      "color": "mustard",
      "stringId": "s1",
      "t": 0.25,
      "slot": { "col": 14, "row": 2 },
      "span": { "w": 1, "h": 1 }
    }
  ]
}
```
- **Tali rami:** dipasang di antara dua lubang pegboard (`start`, `end`). Pin tali tidak boleh menembus area whiteboard, namun badan tali boleh melintang di depan whiteboard.
- **Layering per tali:** urutan tali menentukan lapisan (`z-index`) secara seragam — jika tali A berada di depan tali B, maka seluruh notes dan pin tali A berada di depan tali B, pin tali B, dan notes tali B.
- **Sticky note (jepitan kayu):** wajib dijepit pada salah satu tali rami (`stringId`, posisi `t`). Drag note tidak memunculkan grid pegboard, dan note di pinggir papan tetap terlihat melewati tepi pegboard.
- **Whiteboard:** memesan seluruh area `span`-nya (`wbWidth × wbHeight`), ukurannya bisa diatur di panel pengaturan, dan garis papan ikut bergulir bersama teks (`background-attachment: local`).
- Disimpan ke `app_data_dir/board.json` lewat command Rust (`load_board`, `save_board`).

## Urutan eksekusi
1. **Fase A: UI di jendela biasa.** Tauri + vanilla HTML/CSS/JS. Render pegboard, whiteboard to-do, tali rami dengan fisika, sticky note jepitan, pengaturan grid/margin/ukuran, drag-snap, CRUD lokal, dan persist JSON.
2. **Fase B: Pin ke desktop.** `win32_desktop.rs` untuk `SetParent` ke `WorkerW`. Jendela dibuat sebesar layar dan tanpa dekorasi.
3. **Fase C: Input di wallpaper (Hybrid).**
   - **Mode wallpaper:** mouse hook `WH_MOUSE_LL` hanya meneruskan klik centang task saat kursor berada di atas baris task di dalam whiteboard. Di luar area tersebut, klik dibiarkan lewat ke desktop.
   - **Edit mode (tray):** klik tray melepas jendela dari `WorkerW` menjadi overlay interaktif untuk drag, tambah, edit, dan hapus. Setelah selesai, jendela dipasang kembali.
   - Frontend mengirim daftar hit-rect baris task ke Rust setiap layout berubah, dan hook memakainya untuk hit-test.
4. Setelah itu baru integrasi Google Tasks, dan seterusnya sesuai README.

## Multi-Theme & Clean Widget Mode
Mendukung lebih dari satu tema, termasuk tema **non-pegboard** (*Clean Desktop*) di mana latar menjadi wallpaper asli Windows sementara seluruh tools (To-Do, Sticky Note, Music Player, Kalender, App Dock, dll.) berubah tampilan menjadi widget modern.

### Arsitektur 2 Layer
- **Layer Canvas (Latar):** Pegboard (beberapa varian warna) atau **Clear (Wallpaper Windows)**.
- **Layer Widget Skin:** Gaya visual kartu yang dikontrol lewat atribut `data-theme` pada `<body>` dan **CSS Variables** (`--bg-surface`, `--card-bg`, `--card-border`, `--card-blur`, `--text-primary`, `--accent`).
- **Preset Awal:**
  - `pegboard-retro` (default: pegboard berlubang, bingkai kayu, tali rami + jepitan kayu, rak App Dock dengan dekorasi).
  - `pegboard-dark` / `pegboard-sage` (tetap pegboard, beda palet warna).
  - `clean-glass` (wallpaper Windows + widget *frosted glass* / `backdrop-filter: blur`).
  - `clean-minimal-dark` (wallpaper Windows + widget *matte dark* minimalis).

### Transformasi Elemen (Pegboard → Clean Widget)
- Struktur HTML dan fungsi tools tetap satu; elemen dekoratif khusus pegboard (lubang papan, tali rami, jepitan kayu, bingkai kayu, rak + dekorasi buku/tanaman/vault di App Dock) diberi class `.pegboard-only` dan otomatis disembunyikan (`display: none`) di tema non-pegboard.
- **Sticky Note di mode Clean:** tampil sebagai kartu note bebas (tanpa tali/jepitan).
- **Grid Snap di mode Clean:** lubang/garis grid tersembunyi saat normal, dan hanya muncul sebagai garis panduan tipis saat **Edit Mode** aktif.
- **Tombol `+ Alat` & Trash:** semi-transparan di mode Clean, tampil penuh saat di-hover atau saat Edit Mode.
- **UX Ganti Tema:** melalui menu System Tray atau tombol Tema di dekat `+ Alat`. Pilihan tema disimpan di `board.json` (`settings.theme`).

### Mekanisme Background Clear (Mirror Wallpaper Windows)
Menggunakan pendekatan **Mirror Wallpaper** (bukan `transparent: true` mentah) agar stabil di `WorkerW` Windows 11 26H2 dan mendukung efek `backdrop-filter: blur()` (glassmorphism):
- **Backend Rust:** Command `get_desktop_wallpaper()` membaca path wallpaper Windows aktif (via Win32 `IDesktopWallpaper` COM API / registry `HKCU\Control Panel\Desktop\WallPaper`) dan mengirimkannya ke WebView untuk dirender sebagai layer background paling belakang.
- **Auto-Sync Wallpaper:** Listener `WM_SETTINGCHANGE` (`SPI_SETDESKWALLPAPER`) di Rust memancarkan event `wallpaper-changed` ke frontend agar background ikut diperbarui otomatis saat user mengganti wallpaper Windows.
- *(Opsional di masa depan)*: Mode `transparent: true` bisa dieksplorasi terpisah jika dibutuhkan dukungan live video wallpaper.
