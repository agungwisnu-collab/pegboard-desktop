use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GridConfig {
    pub cols: u32,
    pub rows: u32,
}

fn default_note_size() -> f32 {
    3.0
}

fn default_wb_width() -> u32 {
    7
}

fn default_wb_height() -> u32 {
    9
}

fn default_board_margin() -> u32 {
    24
}

fn default_journal_random_height() -> bool {
    true
}

fn default_journal_min_height() -> u32 {
    46
}

fn default_journal_max_height() -> u32 {
    88
}

fn default_journal_uniform_height() -> u32 {
    68
}

fn default_theme() -> String {
    "retro".to_string()
}

fn default_alert_style() -> String {
    "notch".to_string()
}

fn default_living_notch() -> bool {
    true
}

fn default_living_notch_visibility() -> String {
    "auto".to_string()
}

fn default_living_notch_idle_mode() -> String {
    "thin".to_string()
}

fn default_notch_theme_mode() -> String {
    "theme".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardSettings {
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_alert_style")]
    pub alert_style: String,
    #[serde(default = "default_living_notch")]
    pub living_notch: bool,
    #[serde(default = "default_living_notch_visibility")]
    pub living_notch_visibility: String,
    #[serde(default = "default_living_notch_idle_mode")]
    pub living_notch_idle_mode: String,
    #[serde(default = "default_notch_theme_mode")]
    pub notch_theme_mode: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub feedback_endpoint: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub feedback_author: Option<String>,
    #[serde(default = "default_note_size")]
    pub note_size: f32,
    #[serde(default = "default_wb_width")]
    pub wb_width: u32,
    #[serde(default = "default_wb_height")]
    pub wb_height: u32,
    #[serde(default = "default_board_margin")]
    pub board_margin: u32,
    #[serde(default = "default_journal_random_height")]
    pub journal_random_height: bool,
    #[serde(default = "default_journal_min_height")]
    pub journal_min_height: u32,
    #[serde(default = "default_journal_max_height")]
    pub journal_max_height: u32,
    #[serde(default = "default_journal_uniform_height")]
    pub journal_uniform_height: u32,
}

impl Default for BoardSettings {
    fn default() -> Self {
        Self {
            theme: default_theme(),
            alert_style: default_alert_style(),
            living_notch: default_living_notch(),
            living_notch_visibility: default_living_notch_visibility(),
            living_notch_idle_mode: default_living_notch_idle_mode(),
            notch_theme_mode: default_notch_theme_mode(),
            feedback_endpoint: None,
            feedback_author: None,
            note_size: default_note_size(),
            wb_width: default_wb_width(),
            wb_height: default_wb_height(),
            board_margin: default_board_margin(),
            journal_random_height: default_journal_random_height(),
            journal_min_height: default_journal_min_height(),
            journal_max_height: default_journal_max_height(),
            journal_uniform_height: default_journal_uniform_height(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Slot {
    pub col: u32,
    pub row: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Span {
    pub w: u32,
    pub h: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NormPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NormBox {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StringLine {
    pub id: String,
    pub start: Slot,
    pub end: Slot,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start_norm: Option<NormPoint>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end_norm: Option<NormPoint>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubTask {
    pub id: String,
    pub text: String,
    pub done: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoTask {
    pub id: String,
    pub text: String,
    pub done: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub due_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtasks: Option<Vec<SubTask>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DockShortcut {
    pub id: String,
    pub label: String,
    pub target: String,
    #[serde(default)]
    pub icon: String,
    #[serde(default)]
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalPage {
    pub id: String,
    pub title: String,
    pub content: String,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClockAlarm {
    pub id: String,
    pub time: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarNote {
    pub id: String,
    /// Format "YYYY-MM-DD"
    pub date: String,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time: Option<String>,
    #[serde(default)]
    pub reminder: bool,
    #[serde(default)]
    pub done: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardItem {
    pub id: String,
    #[serde(rename = "type")]
    pub item_type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tasks: Option<Vec<TodoTask>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sort_mode: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pages: Option<Vec<JournalPage>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shortcuts: Option<Vec<DockShortcut>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub decor_kind: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub decor_state: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub calendar_mode: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub calendar_notes: Option<Vec<CalendarNote>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub player_mode: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub alarm_time: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub alarm_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub alarm_enabled: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub alarms: Option<Vec<ClockAlarm>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timer_end_ms: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timer_label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub password_hash: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_data: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub polaroid_size: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub polaroid_ratio: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub done: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub string_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub t: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shelf_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shelf_offset: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shelf_order: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub journal_offset: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
    pub slot: Slot,
    pub span: Span,
    #[serde(default, rename = "box", skip_serializing_if = "Option::is_none")]
    pub box_rect: Option<NormBox>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashEntry {
    pub id: String,
    pub deleted_at: String,
    pub item: BoardItem,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BoardData {
    pub grid: GridConfig,
    #[serde(default)]
    pub settings: BoardSettings,
    #[serde(default)]
    pub strings: Vec<StringLine>,
    pub items: Vec<BoardItem>,
    #[serde(default)]
    pub trash: Vec<TrashEntry>,
}

pub fn default_board() -> BoardData {
    BoardData {
        grid: GridConfig { cols: 48, rows: 27 },
        settings: BoardSettings::default(),
        strings: vec![StringLine {
            id: "s1".into(),
            start: Slot { col: 17, row: 3 },
            end: Slot { col: 43, row: 4 },
            start_norm: None,
            end_norm: None,
        }],
        items: vec![
            BoardItem {
                id: "wb1".into(),
                item_type: "whiteboard".into(),
                title: Some("To-Do List".into()),
                tasks: Some(vec![
                    TodoTask {
                        id: "t1".into(),
                        text: "Klik + Alat di kanan bawah untuk tambah widget & dekorasi".into(),
                        done: false,
                        due_at: None,
                        priority: None,
                        subtasks: None,
                    },
                    TodoTask {
                        id: "t2".into(),
                        text: "Buka ⚙ Pengaturan untuk ganti tema pegboard & autostart".into(),
                        done: false,
                        due_at: None,
                        priority: None,
                        subtasks: None,
                    },
                    TodoTask {
                        id: "t3".into(),
                        text: "Drag pin tali rami atau geser papan rak kayu sesuai selera".into(),
                        done: false,
                        due_at: None,
                        priority: None,
                        subtasks: None,
                    },
                ]),
                pages: None,
                shortcuts: None,
                decor_kind: None,
                decor_state: None,
                calendar_mode: None,
                calendar_notes: None,
                sort_mode: None,
                player_mode: None,
                alarm_time: None,
                alarm_label: None,
                alarm_enabled: None,
                alarms: None,
                timer_end_ms: None,
                timer_label: None,
                password_hash: None,
                text: None,
                image_data: None,
                polaroid_size: None,
                polaroid_ratio: None,
                done: None,
                color: None,
                string_id: None,
                t: None,
                shelf_id: None,
                shelf_offset: None,
                shelf_order: None,
                journal_offset: None,
                created_at: None,
                updated_at: None,
                slot: Slot { col: 2, row: 2 },
                span: Span { w: 12, h: 16 },
                box_rect: None,
            },
            BoardItem {
                id: "sh1".into(),
                item_type: "shelf".into(),
                title: None,
                tasks: None,
                pages: None,
                shortcuts: None,
                decor_kind: None,
                decor_state: None,
                calendar_mode: None,
                calendar_notes: None,
                sort_mode: None,
                player_mode: None,
                alarm_time: None,
                alarm_label: None,
                alarm_enabled: None,
                alarms: None,
                timer_end_ms: None,
                timer_label: None,
                password_hash: None,
                text: None,
                image_data: None,
                polaroid_size: None,
                polaroid_ratio: None,
                done: None,
                color: None,
                string_id: None,
                t: None,
                shelf_id: None,
                shelf_offset: None,
                shelf_order: None,
                journal_offset: Some(0.06),
                created_at: None,
                updated_at: None,
                slot: Slot { col: 28, row: 21 },
                span: Span { w: 16, h: 1 },
                box_rect: None,
            },
            BoardItem {
                id: "guide_book".into(),
                item_type: "journal".into(),
                title: Some("Panduan Cepat".into()),
                tasks: None,
                pages: Some(vec![
                    JournalPage {
                        id: "gp1".into(),
                        title: "1. Selamat Datang & Tata Papan".into(),
                        content: "Selamat datang di Retro Pegboard Desktop!\n\n• Geser Widget: Drag dari bagian header widget atau papan rak kayu untuk memindahkan posisi.\n• + Alat (Kanan Bawah): Tambah To-Do List, Kalender, Audio Player, App Dock, Flip Clock, Brankas, Buku Jurnal, Polaroid & Dekorasi.\n• 🗑 Bin (Kanan Bawah): Lihat & pulihkan item yang dihapus.\n• ⚙ Pengaturan: Ganti 6 tema (termasuk Midnight Dark), atur grid, autostart, dan cek pembaruan otomatis.\n\nTips: Setelah hafal, buku panduan ini bebas dihapus — dan selalu bisa dibuka lagi di ⚙ Pengaturan → Sistem & Integrasi!".into(),
                        updated_at: String::new(),
                    },
                    JournalPage {
                        id: "gp2".into(),
                        title: "2. To-Do, Prioritas & Sub-Tugas".into(),
                        content: "• Tambah Cepat: Klik kolom '+ Tambah to-do...' di bawah papan To-Do. Klik tombol • untuk pilih Prioritas (▲ Tinggi, = Sedang, ▼ Rendah) dan 🕒 untuk Reminder jam.\n• Pengurutan: Klik tombol '↕ Manual' di header To-Do untuk beralih antara Manual (drag-drop), Prioritas, atau Tenggat.\n• Sub-Tugas (Checklist): Hover tugas → klik ✎ → tambahkan sub-tugas (+ Sub).\n• Accordion Sub-Tugas: Klik baris tugas untuk buka/tutup daftar sub-tugas; klik tepat di kotak centang untuk menandai tugas utama selesai.".into(),
                        updated_at: String::new(),
                    },
                    JournalPage {
                        id: "gp3".into(),
                        title: "3. Living Dynamic Notch (3 Tab)".into(),
                        content: "Arahkan kursor ke tepi atas tengah layar saat bekerja di Chrome / VS Code / Office (tanpa perlu minimize!):\n\n• Tab Utama: Kontrol musik live (⏮ ▶ ⏭), tambah To-Do cepat 1 baris, dan lihat agenda berikutnya + tombol 1-klik Join Meet.\n• Tab Tugas: Lihat & centang langsung 5 tugas prioritas teratas.\n• Tab Fokus: Jalankan Timer Pomodoro (5m / 15m / 25m / 45m) & cek alarm aktif.\n• Pintar & Tenang: Notch otomatis sembunyi saat melihat Desktop atau menonton video Fullscreen. Ubah gaya (Garis Tipis / Jam / Stealth Dark) di ⚙ Pengaturan → Notch & Notifikasi.".into(),
                        updated_at: String::new(),
                    },
                    JournalPage {
                        id: "gp4".into(),
                        title: "4. Shortcut, Kalender & Kotak Saran".into(),
                        content: "• Ctrl + Alt + V : Buka cepat Mini Password Vault (terenkripsi AES-256-GCM, clipboard auto-clear 30 detik) dari jendela mana saja.\n• Kalender & Catatan: Hubungkan Google Calendar di Pengaturan untuk agenda & alert H-5 menit. Klik '+ Catatan' untuk catatan tanggal + pengingat dengan tanda lingkaran spidol.\n• Kotak Kritik & Saran (✉️): Kirim ide fitur atau laporan bug langsung ke tim — Anda akan mendapat notifikasi 🎉 khusus begitu ide Anda dirilis!".into(),
                        updated_at: String::new(),
                    },
                ]),
                shortcuts: None,
                decor_kind: None,
                decor_state: None,
                calendar_mode: None,
                calendar_notes: None,
                sort_mode: None,
                player_mode: None,
                alarm_time: None,
                alarm_label: None,
                alarm_enabled: None,
                alarms: None,
                timer_end_ms: None,
                timer_label: None,
                password_hash: None,
                text: None,
                image_data: None,
                polaroid_size: None,
                polaroid_ratio: None,
                done: None,
                color: Some("guide".into()),
                string_id: None,
                t: None,
                shelf_id: Some("sh1".into()),
                shelf_offset: None,
                shelf_order: Some(0),
                journal_offset: None,
                created_at: None,
                updated_at: None,
                slot: Slot { col: 28, row: 21 },
                span: Span { w: 1, h: 1 },
                box_rect: None,
            },
            BoardItem {
                id: "n1".into(),
                item_type: "note".into(),
                title: None,
                tasks: None,
                pages: None,
                shortcuts: None,
                decor_kind: None,
                decor_state: None,
                calendar_mode: None,
                calendar_notes: None,
                sort_mode: None,
                player_mode: None,
                alarm_time: None,
                alarm_label: None,
                alarm_enabled: None,
                alarms: None,
                timer_end_ms: None,
                timer_label: None,
                password_hash: None,
                text: Some("Selamat datang di Pegboard Desktop! Klik + Alat di pojok kanan bawah untuk menambah Calendar, Audio Player, App Dock, Flip Clock & dekorasi.".into()),
                image_data: None,
                polaroid_size: None,
                polaroid_ratio: None,
                done: None,
                color: Some("mustard".into()),
                string_id: Some("s1".into()),
                t: Some(0.25),
                shelf_id: None,
                shelf_offset: None,
                shelf_order: None,
                journal_offset: None,
                created_at: None,
                updated_at: None,
                slot: Slot { col: 22, row: 4 },
                span: Span { w: 1, h: 1 },
                box_rect: None,
            },
            BoardItem {
                id: "n2".into(),
                item_type: "note".into(),
                title: None,
                tasks: None,
                pages: None,
                shortcuts: None,
                decor_kind: None,
                decor_state: None,
                calendar_mode: None,
                calendar_notes: None,
                sort_mode: None,
                player_mode: None,
                alarm_time: None,
                alarm_label: None,
                alarm_enabled: None,
                alarms: None,
                timer_end_ms: None,
                timer_label: None,
                password_hash: None,
                text: Some("Item yang dihapus masuk ke Trash Bin (ikon 🗑 di pojok kanan bawah) — klik kapan saja untuk mengembalikan!".into()),
                image_data: None,
                polaroid_size: None,
                polaroid_ratio: None,
                done: None,
                color: Some("sage".into()),
                string_id: Some("s1".into()),
                t: Some(0.72),
                shelf_id: None,
                shelf_offset: None,
                shelf_order: None,
                journal_offset: None,
                created_at: None,
                updated_at: None,
                slot: Slot { col: 36, row: 4 },
                span: Span { w: 1, h: 1 },
                box_rect: None,
            },
        ],
        trash: vec![],
    }
}

fn migrate_if_needed(mut board: BoardData) -> (BoardData, bool) {
    let mut changed = false;

    let allowed_cols = [48u32, 56, 64, 72];
    let nearest_cols = allowed_cols
        .iter()
        .copied()
        .min_by_key(|&c| c.abs_diff(board.grid.cols))
        .unwrap_or(48);
    if board.grid.cols != nearest_cols {
        board.grid.cols = nearest_cols;
        changed = true;
    }
    if board.grid.rows < 27 {
        board.grid.rows = 27;
        changed = true;
    } else if board.grid.rows > 48 {
        board.grid.rows = 48;
        changed = true;
    }

    let cols = board.grid.cols;
    let rows = board.grid.rows;

    let clamped_note_size = board.settings.note_size.clamp(1.5, 6.0);
    if (clamped_note_size - board.settings.note_size).abs() > f32::EPSILON {
        board.settings.note_size = clamped_note_size;
        changed = true;
    }

    let clamped_wb_w = board.settings.wb_width.clamp(4, cols.min(18));
    let clamped_wb_h = board.settings.wb_height.clamp(5, rows.min(18));
    if clamped_wb_w != board.settings.wb_width || clamped_wb_h != board.settings.wb_height {
        board.settings.wb_width = clamped_wb_w;
        board.settings.wb_height = clamped_wb_h;
        changed = true;
    }

    let clamped_margin = board.settings.board_margin.min(120);
    if clamped_margin != board.settings.board_margin {
        board.settings.board_margin = clamped_margin;
        changed = true;
    }

    // Pastikan minimal ada 1 rak papan kayu & 1 trash_bin di atas rak
    let has_shelf = board.items.iter().any(|it| it.item_type == "shelf");
    if !has_shelf {
        let shelf_w = 8.min(cols.saturating_sub(2)).max(4);
        let shelf_col = cols.saturating_sub(shelf_w + 2);
        let shelf_row = rows.saturating_sub(3).max(2);
        board.items.push(BoardItem {
            id: "sh1".into(),
            item_type: "shelf".into(),
            title: None,
            tasks: None,
            pages: None,
            shortcuts: None,
            decor_kind: None,
            decor_state: None,
            calendar_mode: None,
            calendar_notes: None,
                sort_mode: None,
            player_mode: None,
            alarm_time: None,
            alarm_label: None,
            alarm_enabled: None,
            alarms: None,
            timer_end_ms: None,
            timer_label: None,
            password_hash: None,
            text: None,
            image_data: None,
            polaroid_size: None,
            polaroid_ratio: None,
            done: None,
            color: None,
            string_id: None,
            t: None,
            shelf_id: None,
            shelf_offset: None,
            shelf_order: None,
            journal_offset: Some(0.06),
            created_at: None,
            updated_at: None,
            slot: Slot {
                col: shelf_col,
                row: shelf_row,
            },
            span: Span { w: shelf_w, h: 1 },
            box_rect: None,
        });
        changed = true;
    }

    // Bersihkan caddy & trash_bin lama dari rak karena kini menetap di Mini Brass Pill (pojok kanan bawah)
    let before_len = board.items.len();
    board
        .items
        .retain(|it| it.item_type != "caddy" && it.item_type != "trash_bin");
    if board.items.len() != before_len {
        changed = true;
    }

    // Clamp semua pin tali
    for s in &mut board.strings {
        if s.start.col >= cols {
            s.start.col = cols - 1;
            changed = true;
        }
        if s.start.row >= rows {
            s.start.row = rows - 1;
            changed = true;
        }
        if s.end.col >= cols {
            s.end.col = cols - 1;
            changed = true;
        }
        if s.end.row >= rows {
            s.end.row = rows - 1;
            changed = true;
        }
    }

    let shelf_ids: Vec<String> = board
        .items
        .iter()
        .filter(|it| it.item_type == "shelf")
        .map(|it| it.id.clone())
        .collect();

    for item in &mut board.items {
        match item.item_type.as_str() {
            "whiteboard" | "calendar" | "player" => {
                item.span.w = item.span.w.clamp(4, cols);
                item.span.h = item.span.h.clamp(5, rows);
                if item.slot.col + item.span.w > cols {
                    item.slot.col = cols.saturating_sub(item.span.w);
                    changed = true;
                }
                if item.slot.row + item.span.h > rows {
                    item.slot.row = rows.saturating_sub(item.span.h);
                    changed = true;
                }
            }
            "dock" => {
                // span.w & span.h pada App Dock merepresentasikan jumlah kolom & baris keycap (1..12 x 1..10)
                item.span.w = item.span.w.clamp(1, 12);
                item.span.h = item.span.h.clamp(1, 10);
                if item.slot.col >= cols {
                    item.slot.col = cols.saturating_sub(1);
                    changed = true;
                }
                if item.slot.row >= rows {
                    item.slot.row = rows.saturating_sub(1);
                    changed = true;
                }
            }
            "shelf" => {
                item.span.w = item.span.w.clamp(3, cols);
                item.span.h = 1;
                if item.slot.col + item.span.w > cols {
                    item.slot.col = cols.saturating_sub(item.span.w);
                    changed = true;
                }
                if item.slot.row >= rows {
                    item.slot.row = rows - 1;
                    changed = true;
                }
            }
            "trash_bin" | "caddy" | "journal" | "vault" | "decor" | "clock" | "mailbox" => {
                let valid = item
                    .shelf_id
                    .as_ref()
                    .map(|sid| shelf_ids.contains(sid))
                    .unwrap_or(false);
                if !valid {
                    item.shelf_id = shelf_ids.first().cloned();
                    item.shelf_offset = Some(if item.item_type == "caddy" { 0.24 } else { 0.76 });
                    changed = true;
                }
            }
            _ => {}
        }
    }

    (board, changed)
}

fn board_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Gagal membaca app_data_dir: {e}"))?;
    Ok(dir.join("board.json"))
}

fn write_board_file(path: &PathBuf, board: &BoardData) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Gagal membuat direktori data: {e}"))?;
    }
    let json = serde_json::to_string_pretty(board)
        .map_err(|e| format!("Gagal serialisasi board.json: {e}"))?;
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, &json)
        .map_err(|e| format!("Gagal menulis file sementara board.json: {e}"))?;
    fs::rename(&tmp_path, path)
        .or_else(|_| fs::write(path, &json))
        .map_err(|e| format!("Gagal menyimpan board.json: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn load_board(app: AppHandle) -> Result<BoardData, String> {
    let path = board_file_path(&app)?;
    if !path.exists() {
        let initial = default_board();
        write_board_file(&path, &initial)?;
        return Ok(initial);
    }

    let raw = fs::read_to_string(&path)
        .map_err(|e| format!("Gagal membaca board.json: {e}"))?;
    let parsed: BoardData = serde_json::from_str(&raw)
        .map_err(|e| format!("Format board.json tidak valid: {e}"))?;

    let (board, migrated) = migrate_if_needed(parsed);
    if migrated {
        write_board_file(&path, &board)?;
    }
    Ok(board)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardSyncedPayload {
    pub source: String,
    pub board: BoardData,
}

#[tauri::command]
pub fn save_board(app: AppHandle, board: BoardData, source: Option<String>) -> Result<(), String> {
    use tauri::Emitter;
    let path = board_file_path(&app)?;
    write_board_file(&path, &board)?;
    let _ = app.emit(
        "board-synced",
        BoardSyncedPayload {
            source: source.unwrap_or_else(|| "unknown".into()),
            board,
        },
    );
    Ok(())
}
