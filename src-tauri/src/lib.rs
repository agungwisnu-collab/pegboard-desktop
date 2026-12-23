mod app_search;
mod board;
mod feedback;
mod google_auth;
mod google_calendar;
mod smtc;
mod vault;
mod win32_desktop;
mod win32_mouse_hook;

use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};

pub struct AppModeState {
    pub overlay_open: Mutex<bool>,
    pub icons_hidden: Mutex<bool>,
    pub living_notch_enabled: Mutex<bool>,
    pub living_notch_visibility: Mutex<String>, // "auto" | "always" | "off"
    pub notch_idle_tall: Mutex<bool>,
    pub notch_fg_visible: Mutex<bool>,
}

fn get_window_hwnd(app: &AppHandle, label: &str) -> Result<isize, String> {
    let window = app
        .get_webview_window(label)
        .ok_or_else(|| format!("Jendela '{label}' tidak ditemukan"))?;
    let hwnd = window
        .hwnd()
        .map_err(|e| format!("Gagal membaca HWND '{label}': {e}"))?;
    Ok(hwnd.0 as isize)
}

fn pin_main_wallpaper(app: &AppHandle) -> Result<String, String> {
    let hwnd = get_window_hwnd(app, "main")?;
    let info = win32_desktop::pin_to_desktop(hwnd)?;
    win32_mouse_hook::set_hook_enabled(true);
    let _ = app.emit_to("main", "board-mode-changed", "wallpaper");
    println!("[Pegboard] Wallpaper pinned permanen: {info}");
    Ok(info)
}

fn overlay_scale(app: &AppHandle) -> f64 {
    app.get_webview_window("overlay")
        .and_then(|w| w.scale_factor().ok())
        .filter(|s| s.is_finite() && *s >= 1.0)
        .unwrap_or(1.0)
}

fn show_overlay(app: &AppHandle, action: serde_json::Value) -> Result<(), String> {
    // Pause mouse hook saat overlay aktif agar overlay menerima input mouse & keyboard penuh
    win32_mouse_hook::set_hook_enabled(false);
    let kind = action.get("kind").and_then(|v| v.as_str()).unwrap_or("");
    let hwnd = get_window_hwnd(app, "overlay")?;

    if kind == "notch-hub" {
        // Hanya buka area kecil di tengah atas (476×300 CSS px) sehingga seluruh sisa layar tetap 100% bisa diklik!
        let scale = overlay_scale(app);
        let w = (476.0 * scale).round() as i32;
        let h = (300.0 * scale).round() as i32;
        win32_desktop::show_overlay_top_band(hwnd, w, h)?;
    } else if kind == "alert" {
        // Pop-up Meet / Reminder / Alarm hanya menempati pita atas (620×86 CSS px) agar sisa layar tetap 100% bisa diklik!
        let scale = overlay_scale(app);
        let w = (620.0 * scale).round() as i32;
        let h = (86.0 * scale).round() as i32;
        win32_desktop::show_overlay_top_band(hwnd, w, h)?;
    } else {
        win32_desktop::show_overlay_window(hwnd)?;
        if let Some(win) = app.get_webview_window("overlay") {
            let _ = win.set_focus();
        }
    }

    if let Some(state) = app.try_state::<AppModeState>() {
        if let Ok(mut guard) = state.overlay_open.lock() {
            *guard = true;
        }
    }
    let _ = app.emit_to("overlay", "overlay-open-action", action);
    Ok(())
}

fn apply_idle_notch_window(app: &AppHandle, emit_idle: bool) {
    let Some(state) = app.try_state::<AppModeState>() else {
        return;
    };
    let is_overlay_open = state.overlay_open.lock().map(|g| *g).unwrap_or(false);
    if is_overlay_open {
        return;
    }
    let vis = state
        .living_notch_visibility
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| "auto".to_string());
    let fg_vis = state.notch_fg_visible.lock().map(|g| *g).unwrap_or(true);
    let tall = state.notch_idle_tall.lock().map(|g| *g).unwrap_or(false);

    let should_show = match vis.as_str() {
        "off" => false,
        "always" => fg_vis, // tetap sembunyi saat video/game fullscreen sejati!
        _ => fg_vis,
    };

    win32_mouse_hook::set_living_notch_enabled(should_show);
    if let Ok(hwnd) = get_window_hwnd(app, "overlay") {
        if should_show {
            let scale = overlay_scale(app);
            let w = (476.0 * scale).round() as i32;
            let h_css = if tall { 28.0 } else { 14.0 };
            let h = (h_css * scale).round() as i32;
            let _ = win32_desktop::show_overlay_top_band(hwnd, w, h);
            if emit_idle {
                let _ = app.emit_to("overlay", "living-notch-idle", true);
            }
        } else {
            let _ = win32_desktop::hide_overlay_window(hwnd);
        }
    }
}

fn hide_overlay(app: &AppHandle) -> Result<(), String> {
    if let Some(state) = app.try_state::<AppModeState>() {
        if let Ok(mut guard) = state.overlay_open.lock() {
            *guard = false;
        }
    }
    apply_idle_notch_window(app, true);
    // Aktifkan kembali mouse hook untuk interaksi langsung di wallpaper
    win32_mouse_hook::set_hook_enabled(true);
    Ok(())
}

fn toggle_overlay_toolbox(app: &AppHandle) {
    let is_open = app
        .try_state::<AppModeState>()
        .and_then(|s| s.overlay_open.lock().ok().map(|g| *g))
        .unwrap_or(false);

    if is_open {
        let _ = hide_overlay(app);
    } else {
        let _ = show_overlay(app, serde_json::json!({ "kind": "caddy" }));
    }
}

fn toggle_desktop_icons(app: &AppHandle) {
    let currently_hidden = app
        .try_state::<AppModeState>()
        .and_then(|s| s.icons_hidden.lock().ok().map(|g| *g))
        .unwrap_or(false);

    let next_visible = currently_hidden;
    match win32_desktop::set_desktop_icons_visible(next_visible) {
        Ok(()) => {
            if let Some(state) = app.try_state::<AppModeState>() {
                if let Ok(mut guard) = state.icons_hidden.lock() {
                    *guard = !next_visible;
                }
            }
            println!(
                "[Pegboard] Ikon desktop {}",
                if next_visible { "ditampilkan" } else { "disembunyikan" }
            );
        }
        Err(err) => eprintln!("[Pegboard] Gagal toggle ikon desktop: {err}"),
    }
}

fn restore_and_exit(_app: &AppHandle) {
    win32_mouse_hook::set_hook_enabled(false);
    let _ = win32_desktop::set_desktop_icons_visible(true);
    std::process::exit(0);
}

#[tauri::command]
fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn get_board_mode(state: State<AppModeState>) -> String {
    let is_open = state.overlay_open.lock().map(|g| *g).unwrap_or(false);
    if is_open {
        "edit".into()
    } else {
        "wallpaper".into()
    }
}

#[tauri::command]
fn open_overlay(app: AppHandle, action: serde_json::Value) -> Result<(), String> {
    show_overlay(&app, action)
}

#[tauri::command]
fn close_overlay(app: AppHandle) -> Result<(), String> {
    hide_overlay(&app)
}

#[tauri::command]
fn update_interactive_rects(rects: Vec<win32_mouse_hook::InteractiveRect>) {
    win32_mouse_hook::update_interactive_rects(rects);
}

#[tauri::command]
fn get_taskbar_insets() -> win32_desktop::TaskbarInsets {
    win32_desktop::get_taskbar_insets()
}

#[tauri::command]
fn google_auth_status(app: AppHandle) -> google_auth::GoogleAuthStatus {
    google_auth::auth_status(&app)
}

#[tauri::command]
async fn google_login(app: AppHandle) -> Result<google_auth::GoogleAuthStatus, String> {
    let status = google_auth::start_oauth_login(&app).await?;
    let _ = app.emit("google-auth-changed", &status);
    Ok(status)
}

#[tauri::command]
fn google_logout(app: AppHandle) -> Result<google_auth::GoogleAuthStatus, String> {
    google_auth::delete_token(&app)?;
    let status = google_auth::auth_status(&app);
    let _ = app.emit("google-auth-changed", &status);
    Ok(status)
}

#[tauri::command]
async fn fetch_calendar_events(
    app: AppHandle,
    year: i32,
    month: u32,
) -> Result<Vec<google_calendar::CalendarEvent>, String> {
    google_calendar::fetch_month_events(&app, year, month).await
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Hanya tautan HTTPS yang diizinkan".into());
    }
    google_auth::open_browser_url(&url)
}

#[tauri::command]
fn get_smtc_state() -> smtc::SmtcState {
    smtc::get_cached_state()
}

#[tauri::command]
async fn smtc_control(action: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || smtc::smtc_control(&action))
        .await
        .map_err(|e| format!("Task SMTC error: {e}"))?
}

#[tauri::command]
async fn get_audio_volume() -> Result<smtc::VolumeState, String> {
    tauri::async_runtime::spawn_blocking(smtc::get_audio_volume)
        .await
        .map_err(|e| format!("Task volume error: {e}"))?
}

#[tauri::command]
async fn set_audio_volume(level: f32) -> Result<smtc::VolumeState, String> {
    tauri::async_runtime::spawn_blocking(move || smtc::set_audio_volume(level))
        .await
        .map_err(|e| format!("Task volume error: {e}"))?
}

#[tauri::command]
async fn toggle_audio_mute() -> Result<smtc::VolumeState, String> {
    tauri::async_runtime::spawn_blocking(smtc::toggle_audio_mute)
        .await
        .map_err(|e| format!("Task volume error: {e}"))?
}

#[tauri::command]
fn launch_shortcut(target: String) -> Result<(), String> {
    vault::launch_shortcut(&target)
}

#[tauri::command]
async fn search_installed_apps(query: String) -> Result<Vec<app_search::InstalledAppItem>, String> {
    tauri::async_runtime::spawn_blocking(move || app_search::search_installed_apps(&query))
        .await
        .map_err(|e| format!("Task search apps error: {e}"))
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateCheckResult {
    current_version: String,
    available: bool,
    version: Option<String>,
    date: Option<String>,
    body: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressPayload {
    downloaded: u64,
    total: Option<u64>,
    percent: u8,
    stage: String,
}

#[tauri::command]
async fn check_app_update(app: AppHandle) -> Result<UpdateCheckResult, String> {
    use tauri_plugin_updater::UpdaterExt;
    let current_version = app.package_info().version.to_string();
    let updater = app
        .updater()
        .map_err(|e| format!("Updater belum siap: {e}"))?;
    match updater.check().await {
        Ok(Some(update)) => Ok(UpdateCheckResult {
            current_version,
            available: true,
            version: Some(update.version.clone()),
            date: update.date.map(|d| d.to_string()),
            body: update.body.clone(),
        }),
        Ok(None) => Ok(UpdateCheckResult {
            current_version,
            available: false,
            version: None,
            date: None,
            body: None,
        }),
        Err(e) => Err(format!("Gagal mengecek pembaruan: {e}")),
    }
}

#[tauri::command]
async fn install_app_update(app: AppHandle) -> Result<(), String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::Arc;
    use tauri_plugin_updater::UpdaterExt;

    let updater = app
        .updater()
        .map_err(|e| format!("Updater belum siap: {e}"))?;
    let Some(update) = updater
        .check()
        .await
        .map_err(|e| format!("Gagal mengecek pembaruan: {e}"))?
    else {
        return Err("Aplikasi sudah berada di versi terbaru".into());
    };

    let downloaded = Arc::new(AtomicU64::new(0));
    let app_prog = app.clone();
    let dl_counter = downloaded.clone();
    let app_finish = app.clone();

    update
        .download_and_install(
            move |chunk_len, content_len| {
                let prev = dl_counter.fetch_add(chunk_len as u64, Ordering::Relaxed);
                let cur = prev + chunk_len as u64;
                let pct = content_len
                    .map(|tot| if tot > 0 { ((cur * 100) / tot).min(100) as u8 } else { 0 })
                    .unwrap_or(0);
                let _ = app_prog.emit(
                    "update-download-progress",
                    UpdateProgressPayload {
                        downloaded: cur,
                        total: content_len,
                        percent: pct,
                        stage: "downloading".into(),
                    },
                );
            },
            move || {
                let _ = app_finish.emit(
                    "update-download-progress",
                    UpdateProgressPayload {
                        downloaded: 0,
                        total: None,
                        percent: 100,
                        stage: "installing".into(),
                    },
                );
                // Pulihkan ikon desktop & lepas hook sebelum installer menimpa & restart aplikasi
                let _ = win32_desktop::set_desktop_icons_visible(true);
            },
        )
        .await
        .map_err(|e| format!("Gagal mengunduh/memasang pembaruan: {e}"))?;

    app.restart();
}

#[tauri::command]
fn set_living_notch_enabled(app: AppHandle, enabled: bool) {
    let vis = if enabled { "auto" } else { "off" }.to_string();
    set_living_notch_config(app, vis, None);
}

#[tauri::command]
fn set_living_notch_config(app: AppHandle, visibility: String, idle_tall: Option<bool>) {
    let norm_vis = match visibility.as_str() {
        "always" => "always",
        "off" => "off",
        _ => "auto",
    };
    let enabled = norm_vis != "off";
    if let Some(state) = app.try_state::<AppModeState>() {
        if let Ok(mut guard) = state.living_notch_enabled.lock() {
            *guard = enabled;
        }
        if let Ok(mut guard) = state.living_notch_visibility.lock() {
            *guard = norm_vis.to_string();
        }
        if let Some(t) = idle_tall {
            if let Ok(mut guard) = state.notch_idle_tall.lock() {
                *guard = t;
            }
        }
    }
    let _ = app.emit_to("overlay", "living-notch-enabled", enabled);
    apply_idle_notch_window(&app, true);
}

#[tauri::command]
fn push_living_notch_idle_state(app: AppHandle, payload: serde_json::Value, tall: bool) {
    let mut tall_changed = false;
    if let Some(state) = app.try_state::<AppModeState>() {
        if let Ok(mut guard) = state.notch_idle_tall.lock() {
            if *guard != tall {
                *guard = tall;
                tall_changed = true;
            }
        }
    }
    let _ = app.emit_to("overlay", "living-notch-idle-state", payload);
    if tall_changed {
        apply_idle_notch_window(&app, false);
    }
}

#[tauri::command]
fn emit_clock_action(app: AppHandle, action: serde_json::Value) -> Result<(), String> {
    app.emit_to("main", "clock-control-action", action)
        .map_err(|e| format!("Gagal kirim aksi jam: {e}"))
}

#[tauri::command]
fn feedback_has_embedded_endpoint() -> bool {
    feedback::has_embedded_endpoint()
}

#[tauri::command]
async fn submit_feedback(
    app: AppHandle,
    payload: feedback::FeedbackSubmitPayload,
) -> Result<String, String> {
    let ver = app.package_info().version.to_string();
    let res = feedback::submit_feedback(payload, ver).await?;
    let _ = app.emit_to("main", "mailbox-sent-fx", true);
    Ok(res)
}

#[tauri::command]
async fn fetch_feedback_board(
    endpoint: String,
    author: String,
) -> Result<feedback::FeedbackBoardResponse, String> {
    feedback::fetch_feedback_board(endpoint, author).await
}

#[tauri::command]
fn get_autostart_enabled(app: AppHandle) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch()
        .is_enabled()
        .map_err(|e| format!("Gagal membaca status autostart: {e}"))
}

#[tauri::command]
fn set_autostart_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    let mgr = app.autolaunch();
    if enabled {
        mgr.enable()
            .map_err(|e| format!("Gagal mengaktifkan autostart: {e}"))?;
    } else {
        mgr.disable()
            .map_err(|e| format!("Gagal menonaktifkan autostart: {e}"))?;
    }
    mgr.is_enabled()
        .map_err(|e| format!("Gagal verifikasi autostart: {e}"))
}

#[tauri::command]
fn vault_status(app: AppHandle) -> vault::VaultStatus {
    vault::get_status(&app)
}

#[tauri::command]
async fn vault_setup(app: AppHandle, master_password: String) -> Result<Vec<vault::VaultEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || vault::setup_vault(&app, &master_password))
        .await
        .map_err(|e| format!("Task vault error: {e}"))?
}

#[tauri::command]
async fn vault_unlock(app: AppHandle, master_password: String) -> Result<Vec<vault::VaultEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || vault::unlock_vault(&app, &master_password))
        .await
        .map_err(|e| format!("Task vault error: {e}"))?
}

#[tauri::command]
fn vault_lock() {
    vault::lock_vault();
}

#[tauri::command]
fn vault_list() -> Result<Vec<vault::VaultEntry>, String> {
    vault::list_entries()
}

#[tauri::command]
fn vault_save_entry(app: AppHandle, entry: vault::VaultEntry) -> Result<Vec<vault::VaultEntry>, String> {
    vault::save_entry(&app, entry)
}

#[tauri::command]
fn vault_delete_entry(app: AppHandle, id: String) -> Result<Vec<vault::VaultEntry>, String> {
    vault::delete_entry(&app, &id)
}

#[tauri::command]
fn vault_copy_secret(text: String, is_password: bool) -> Result<(), String> {
    vault::copy_secret(text, is_password)
}

#[tauri::command]
fn vault_copy_sequence(app: AppHandle, username: String, password: String) -> Result<(), String> {
    vault::copy_sequence(app, username, password)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .manage(AppModeState {
            overlay_open: Mutex::new(false),
            icons_hidden: Mutex::new(false),
            living_notch_enabled: Mutex::new(true),
            living_notch_visibility: Mutex::new("auto".to_string()),
            notch_idle_tall: Mutex::new(false),
            notch_fg_visible: Mutex::new(false),
        })
        .setup(|app| {
            win32_mouse_hook::start_mouse_hook(app.handle().clone());
            smtc::start_smtc_watcher(app.handle().clone());

            // Global Hotkey Ctrl+Alt+V untuk membuka Mini Password Vault dari jendela mana saja
            let hotkey_app = app.handle().clone();
            vault::start_vault_hotkey(move || {
                let _ = show_overlay(&hotkey_app, serde_json::json!({ "kind": "vault" }));
            });

            // Pantau perubahan status Hide/Show Taskbar secara otomatis
            let taskbar_handle = app.handle().clone();
            std::thread::Builder::new()
                .name("pegboard-taskbar-watch".into())
                .spawn(move || {
                    let mut last = win32_desktop::get_taskbar_insets();
                    loop {
                        std::thread::sleep(std::time::Duration::from_millis(1200));
                        let current = win32_desktop::get_taskbar_insets();
                        if current != last {
                            last = current;
                            let _ = taskbar_handle.emit("taskbar-insets-changed", current);
                        }
                    }
                })
                .ok();

            // Pantau jendela aktif (Smart Visibility): sembunyikan Living Notch di Desktop & Fullscreen, tampilkan saat ada aplikasi aktif
            let notch_fg_handle = app.handle().clone();
            std::thread::Builder::new()
                .name("pegboard-notch-fg-watch".into())
                .spawn(move || {
                    let mut last_fg: Option<bool> = None;
                    loop {
                        std::thread::sleep(std::time::Duration::from_millis(350));
                        let Some(state) = notch_fg_handle.try_state::<AppModeState>() else {
                            continue;
                        };
                        let is_open = state.overlay_open.lock().map(|g| *g).unwrap_or(false);
                        if is_open {
                            continue;
                        }
                        let vis = state
                            .living_notch_visibility
                            .lock()
                            .map(|g| g.clone())
                            .unwrap_or_else(|_| "auto".to_string());
                        if vis == "off" {
                            last_fg = None;
                            continue;
                        }
                        let ov_hwnd = get_window_hwnd(&notch_fg_handle, "overlay").unwrap_or(0);
                        let main_hwnd = get_window_hwnd(&notch_fg_handle, "main").unwrap_or(0);
                        let should_show = if vis == "always" {
                            !win32_desktop::is_foreground_fullscreen(ov_hwnd, main_hwnd)
                        } else {
                            win32_desktop::should_show_notch_for_foreground(ov_hwnd, main_hwnd)
                        };
                        if last_fg != Some(should_show) {
                            last_fg = Some(should_show);
                            if let Ok(mut guard) = state.notch_fg_visible.lock() {
                                *guard = should_show;
                            }
                            apply_idle_notch_window(&notch_fg_handle, should_show);
                        }
                    }
                })
                .ok();

            // Setup System Tray
            let toolbox_item = MenuItem::with_id(
                app,
                "toggle_toolbox",
                "Buka / Tutup Kotak Alat",
                true,
                None::<&str>,
            )?;
            let icons_item = MenuItem::with_id(
                app,
                "toggle_icons",
                "Tampilkan / Sembunyikan Ikon Desktop",
                true,
                None::<&str>,
            )?;
            let repin_item = MenuItem::with_id(
                app,
                "repin_wallpaper",
                "Pasang Ulang ke Wallpaper",
                true,
                None::<&str>,
            )?;
            let quit_item = MenuItem::with_id(app, "quit", "Keluar", true, None::<&str>)?;

            let menu = Menu::with_items(app, &[&toolbox_item, &icons_item, &repin_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("pegboard-tray")
                .tooltip("Pegboard Desktop (Klik untuk Buka Kotak Alat)")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle_toolbox" => toggle_overlay_toolbox(app),
                    "toggle_icons" => toggle_desktop_icons(app),
                    "repin_wallpaper" => {
                        if let Err(err) = pin_main_wallpaper(app) {
                            eprintln!("[Pegboard] Re-pin gagal: {err}");
                        }
                    }
                    "quit" => restore_and_exit(app),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_overlay_toolbox(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            // Otomatis sembunyikan ikon desktop saat Pegboard berjalan
            if win32_desktop::set_desktop_icons_visible(false).is_ok() {
                if let Some(state) = app.try_state::<AppModeState>() {
                    if let Ok(mut guard) = state.icons_hidden.lock() {
                        *guard = true;
                    }
                }
                println!("[Pegboard] Ikon desktop disembunyikan otomatis");
            }

            // Pin jendela utama PERMANEN ke WorkerW (dengan retry otomatis saat Windows baru boot)
            let handle = app.handle().clone();
            let is_autostart = std::env::args().any(|a| a == "--autostart");
            if is_autostart || pin_main_wallpaper(&handle).is_err() {
                let retry_handle = handle.clone();
                std::thread::Builder::new()
                    .name("pegboard-workerw-retry".into())
                    .spawn(move || {
                        if is_autostart {
                            std::thread::sleep(std::time::Duration::from_millis(1200));
                        }
                        for attempt in 1..=10 {
                            if pin_main_wallpaper(&retry_handle).is_ok() {
                                println!("[Pegboard] Berhasil pin wallpaper pada percobaan #{attempt}");
                                break;
                            }
                            std::thread::sleep(std::time::Duration::from_millis(900));
                        }
                    })
                    .ok();
            }
            app_search::warm_up_store_apps();

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                if window.label() == "main" {
                    restore_and_exit(window.app_handle());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            board::load_board,
            board::save_board,
            get_app_version,
            get_board_mode,
            open_overlay,
            close_overlay,
            update_interactive_rects,
            get_taskbar_insets,
            google_auth_status,
            google_login,
            google_logout,
            fetch_calendar_events,
            open_external_url,
            get_smtc_state,
            smtc_control,
            get_audio_volume,
            set_audio_volume,
            toggle_audio_mute,
            launch_shortcut,
            search_installed_apps,
            check_app_update,
            install_app_update,
            get_autostart_enabled,
            set_autostart_enabled,
            set_living_notch_enabled,
            set_living_notch_config,
            push_living_notch_idle_state,
            emit_clock_action,
            feedback_has_embedded_endpoint,
            submit_feedback,
            fetch_feedback_board,
            vault_status,
            vault_setup,
            vault_unlock,
            vault_lock,
            vault_list,
            vault_save_entry,
            vault_delete_entry,
            vault_copy_secret,
            vault_copy_sequence
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
