use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledAppItem {
    pub name: String,
    pub path: String,
    pub icon_data_url: Option<String>,
}

#[cfg(windows)]
mod imp {
    use super::InstalledAppItem;
    use base64::Engine;
    use serde::Deserialize;
    use std::collections::{HashMap, HashSet};
    use std::os::windows::process::CommandExt;
    use std::path::{Path, PathBuf};
    use std::process::Command;
    use std::sync::{Mutex, OnceLock};

    use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
    use windows_sys::Win32::Graphics::Gdi::{
        CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, SelectObject,
        BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
    };
    use windows_sys::Win32::UI::Shell::{
        SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{DestroyIcon, DrawIconEx, DI_NORMAL};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    #[derive(Clone)]
    struct RawApp {
        name: String,
        name_low: String,
        path: String,
        is_lnk: bool,
    }

    static LNK_APPS_CACHE: OnceLock<Vec<RawApp>> = OnceLock::new();
    static STORE_APPS_CACHE: OnceLock<Mutex<Vec<RawApp>>> = OnceLock::new();
    static STORE_WARMED: OnceLock<()> = OnceLock::new();
    static ICON_CACHE: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();

    fn is_junk_shortcut(name_low: &str) -> bool {
        name_low.contains("uninstall")
            || name_low.contains("readme")
            || name_low.contains("documentation")
            || name_low.contains("release notes")
            || name_low.contains("license")
            || name_low.contains("website")
            || name_low.contains("manual")
            || name_low.contains("help")
            || name_low.starts_with("visit ")
    }

    fn walk_lnk_dir(dir: &Path, depth: usize, out: &mut Vec<RawApp>, seen: &mut HashSet<String>) {
        if depth > 4 {
            return;
        }
        let Ok(entries) = std::fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                walk_lnk_dir(&path, depth + 1, out, seen);
            } else if path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("lnk"))
                .unwrap_or(false)
            {
                let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                    continue;
                };
                let name = stem.trim().to_string();
                if name.is_empty() {
                    continue;
                }
                let name_low = name.to_ascii_lowercase();
                if is_junk_shortcut(&name_low) || !seen.insert(name_low.clone()) {
                    continue;
                }
                out.push(RawApp {
                    name,
                    name_low,
                    path: path.to_string_lossy().to_string(),
                    is_lnk: true,
                });
            }
        }
    }

    fn get_cached_lnk_apps() -> &'static Vec<RawApp> {
        LNK_APPS_CACHE.get_or_init(|| {
            let mut roots: Vec<PathBuf> = Vec::new();
            if let Ok(appdata) = std::env::var("APPDATA") {
                roots.push(
                    PathBuf::from(appdata)
                        .join("Microsoft")
                        .join("Windows")
                        .join("Start Menu")
                        .join("Programs"),
                );
            }
            if let Ok(progdata) = std::env::var("PROGRAMDATA") {
                roots.push(
                    PathBuf::from(progdata)
                        .join("Microsoft")
                        .join("Windows")
                        .join("Start Menu")
                        .join("Programs"),
                );
            }
            if let Ok(userprofile) = std::env::var("USERPROFILE") {
                roots.push(PathBuf::from(userprofile).join("Desktop"));
            }
            if let Ok(public_dir) = std::env::var("PUBLIC") {
                roots.push(PathBuf::from(public_dir).join("Desktop"));
            }
            let mut list = Vec::new();
            let mut seen = HashSet::new();
            for r in roots {
                walk_lnk_dir(&r, 0, &mut list, &mut seen);
            }
            list.sort_by(|a, b| a.name_low.cmp(&b.name_low));
            list
        })
    }

    #[derive(Deserialize)]
    struct StartAppRow {
        #[serde(rename = "Name")]
        name: Option<String>,
        #[serde(rename = "AppID")]
        app_id: Option<String>,
    }

    /// Muat aplikasi Microsoft Store / UWP (WhatsApp, Spotify, Calculator, dll.) sekali di background
    pub fn warm_up_store_apps() {
        if STORE_WARMED.set(()).is_err() {
            return;
        }
        std::thread::Builder::new()
            .name("pegboard-apps-warmup".into())
            .spawn(|| {
                let _ = get_cached_lnk_apps();
                let output = Command::new("powershell")
                    .args([
                        "-NoProfile",
                        "-NonInteractive",
                        "-Command",
                        "Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress",
                    ])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
                let Ok(out) = output else { return };
                let text = String::from_utf8_lossy(&out.stdout);
                let trimmed = text.trim();
                let rows: Vec<StartAppRow> = if trimmed.starts_with('[') {
                    serde_json::from_str(trimmed).unwrap_or_default()
                } else {
                    vec![]
                };
                let mut store_list = Vec::new();
                for r in rows {
                    let name = r.name.unwrap_or_default().trim().to_string();
                    let app_id = r.app_id.unwrap_or_default().trim().to_string();
                    if name.is_empty() || app_id.is_empty() {
                        continue;
                    }
                    let name_low = name.to_ascii_lowercase();
                    if is_junk_shortcut(&name_low) {
                        continue;
                    }
                    store_list.push(RawApp {
                        name,
                        name_low,
                        path: format!("shell:AppsFolder\\{app_id}"),
                        is_lnk: false,
                    });
                }
                let lock = STORE_APPS_CACHE.get_or_init(|| Mutex::new(Vec::new()));
                if let Ok(mut guard) = lock.lock() {
                    *guard = store_list;
                }
            })
            .ok();
    }

    fn crc32(data: &[u8]) -> u32 {
        let mut crc: u32 = 0xFFFF_FFFF;
        for &b in data {
            crc ^= b as u32;
            for _ in 0..8 {
                if crc & 1 != 0 {
                    crc = (crc >> 1) ^ 0xEDB8_8320;
                } else {
                    crc >>= 1;
                }
            }
        }
        !crc
    }

    fn adler32(data: &[u8]) -> u32 {
        let mut a: u32 = 1;
        let mut b: u32 = 0;
        for &byte in data {
            a = (a + byte as u32) % 65521;
            b = (b + a) % 65521;
        }
        (b << 16) | a
    }

    fn push_png_chunk(out: &mut Vec<u8>, chunk_type: &[u8; 4], payload: &[u8]) {
        out.extend_from_slice(&(payload.len() as u32).to_be_bytes());
        out.extend_from_slice(chunk_type);
        out.extend_from_slice(payload);
        let mut crc_buf = Vec::with_capacity(4 + payload.len());
        crc_buf.extend_from_slice(chunk_type);
        crc_buf.extend_from_slice(payload);
        out.extend_from_slice(&crc32(&crc_buf).to_be_bytes());
    }

    /// Minimal pure-Rust 32-bit RGBA PNG encoder (stored DEFLATE block, 0 extra crates).
    fn encode_rgba_png(w: u32, h: u32, rgba: &[u8]) -> Vec<u8> {
        let row_bytes = (w * 4) as usize;
        let mut raw = Vec::with_capacity((row_bytes + 1) * h as usize);
        for y in 0..h as usize {
            raw.push(0u8);
            let start = y * row_bytes;
            raw.extend_from_slice(&rgba[start..start + row_bytes]);
        }

        let len = raw.len() as u16;
        let nlen = !len;
        let mut zlib = Vec::with_capacity(raw.len() + 11);
        zlib.push(0x78);
        zlib.push(0x01);
        zlib.push(0x01);
        zlib.extend_from_slice(&len.to_le_bytes());
        zlib.extend_from_slice(&nlen.to_le_bytes());
        zlib.extend_from_slice(&raw);
        zlib.extend_from_slice(&adler32(&raw).to_be_bytes());

        let mut png = Vec::with_capacity(zlib.len() + 64);
        png.extend_from_slice(&[137, 80, 78, 71, 13, 10, 26, 10]);

        let mut ihdr = [0u8; 13];
        ihdr[0..4].copy_from_slice(&w.to_be_bytes());
        ihdr[4..8].copy_from_slice(&h.to_be_bytes());
        ihdr[8] = 8;
        ihdr[9] = 6;
        push_png_chunk(&mut png, b"IHDR", &ihdr);
        push_png_chunk(&mut png, b"IDAT", &zlib);
        push_png_chunk(&mut png, b"IEND", &[]);
        png
    }

    fn extract_icon_data_url(path: &str) -> Option<String> {
        let cache = ICON_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
        if let Ok(guard) = cache.lock() {
            if let Some(existing) = guard.get(path) {
                return existing.clone();
            }
        }

        let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
        let result = unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let mut shfi: SHFILEINFOW = std::mem::zeroed();
            let ok = SHGetFileInfoW(
                wide.as_ptr(),
                0,
                &mut shfi,
                std::mem::size_of::<SHFILEINFOW>() as u32,
                SHGFI_ICON | SHGFI_LARGEICON,
            );
            if ok == 0 || shfi.hIcon.is_null() {
                None
            } else {
                let hicon = shfi.hIcon;
                let size = 32i32;
                let hdc = CreateCompatibleDC(std::ptr::null_mut());
                let mut bmi: BITMAPINFO = std::mem::zeroed();
                bmi.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
                bmi.bmiHeader.biWidth = size;
                bmi.bmiHeader.biHeight = -size;
                bmi.bmiHeader.biPlanes = 1;
                bmi.bmiHeader.biBitCount = 32;
                bmi.bmiHeader.biCompression = BI_RGB;

                let mut bits: *mut std::ffi::c_void = std::ptr::null_mut();
                let hbmp = CreateDIBSection(
                    hdc,
                    &bmi,
                    DIB_RGB_COLORS,
                    &mut bits,
                    std::ptr::null_mut(),
                    0,
                );

                let encoded = if !hbmp.is_null() && !bits.is_null() {
                    let pixel_len = (size * size * 4) as usize;
                    std::ptr::write_bytes(bits as *mut u8, 0, pixel_len);
                    let old_bmp = SelectObject(hdc, hbmp);
                    let _ = DrawIconEx(
                        hdc,
                        0,
                        0,
                        hicon,
                        size,
                        size,
                        0,
                        std::ptr::null_mut(),
                        DI_NORMAL,
                    );
                    SelectObject(hdc, old_bmp);

                    let slice = std::slice::from_raw_parts(bits as *const u8, pixel_len);
                    let mut rgba = vec![0u8; pixel_len];
                    let mut has_alpha = false;
                    for i in (0..pixel_len).step_by(4) {
                        rgba[i] = slice[i + 2];
                        rgba[i + 1] = slice[i + 1];
                        rgba[i + 2] = slice[i];
                        rgba[i + 3] = slice[i + 3];
                        if slice[i + 3] != 0 {
                            has_alpha = true;
                        }
                    }
                    if !has_alpha {
                        for i in (0..pixel_len).step_by(4) {
                            if rgba[i] != 0 || rgba[i + 1] != 0 || rgba[i + 2] != 0 {
                                rgba[i + 3] = 255;
                            }
                        }
                    }

                    let png = encode_rgba_png(size as u32, size as u32, &rgba);
                    let b64 = base64::engine::general_purpose::STANDARD.encode(&png);
                    Some(format!("data:image/png;base64,{b64}"))
                } else {
                    None
                };

                if !hbmp.is_null() {
                    DeleteObject(hbmp);
                }
                if !hdc.is_null() {
                    DeleteDC(hdc);
                }
                DestroyIcon(hicon);
                encoded
            }
        };

        if let Ok(mut guard) = cache.lock() {
            guard.insert(path.to_string(), result.clone());
        }
        result
    }

    pub fn search_installed_apps(query: &str) -> Vec<InstalledAppItem> {
        warm_up_store_apps();
        let q = query.trim().to_ascii_lowercase();

        // Gabungkan .lnk (utamakan karena punya ikon Win32 langsung) + Store/UWP apps (dedupe nama)
        let mut combined: Vec<RawApp> = Vec::new();
        let mut seen: HashSet<String> = HashSet::new();

        for app in get_cached_lnk_apps() {
            if seen.insert(app.name_low.clone()) {
                combined.push(app.clone());
            }
        }
        if let Some(lock) = STORE_APPS_CACHE.get() {
            if let Ok(guard) = lock.lock() {
                for app in guard.iter() {
                    if seen.insert(app.name_low.clone()) {
                        combined.push(app.clone());
                    }
                }
            }
        }

        let mut scored: Vec<(u8, RawApp)> = combined
            .into_iter()
            .filter_map(|app| {
                if q.is_empty() {
                    return Some((if app.is_lnk { 2 } else { 1 }, app));
                }
                if app.name_low.starts_with(&q) {
                    Some((3, app))
                } else if app.name_low.contains(&format!(" {q}")) {
                    Some((2, app))
                } else if app.name_low.contains(&q) {
                    Some((1, app))
                } else {
                    None
                }
            })
            .collect();

        scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.name_low.cmp(&b.1.name_low)));
        scored
            .into_iter()
            .take(12)
            .map(|(_, app)| {
                let icon_data_url = if app.is_lnk {
                    extract_icon_data_url(&app.path)
                } else {
                    None
                };
                InstalledAppItem {
                    name: app.name,
                    path: app.path,
                    icon_data_url,
                }
            })
            .collect()
    }
}

#[cfg(not(windows))]
mod imp {
    use super::InstalledAppItem;
    pub fn warm_up_store_apps() {}
    pub fn search_installed_apps(_query: &str) -> Vec<InstalledAppItem> {
        vec![]
    }
}

pub fn warm_up_store_apps() {
    imp::warm_up_store_apps();
}

pub fn search_installed_apps(query: &str) -> Vec<InstalledAppItem> {
    imp::search_installed_apps(query)
}
