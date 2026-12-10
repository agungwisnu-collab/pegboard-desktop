use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use pbkdf2::pbkdf2_hmac;
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Manager};

const PBKDF2_ITERS: u32 = 100_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultEntry {
    pub id: String,
    pub service: String,
    pub username: String,
    pub password: String,
    #[serde(default)]
    pub notes: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatus {
    pub initialized: bool,
    pub unlocked: bool,
}

#[derive(Debug, Serialize, Deserialize)]
struct EncryptedVaultFile {
    version: u32,
    salt_b64: String,
    nonce_b64: String,
    ciphertext_b64: String,
}

struct UnlockedVault {
    key: [u8; 32],
    salt: [u8; 16],
    entries: Vec<VaultEntry>,
}

static SESSION: OnceLock<Mutex<Option<UnlockedVault>>> = OnceLock::new();

fn session_lock() -> &'static Mutex<Option<UnlockedVault>> {
    SESSION.get_or_init(|| Mutex::new(None))
}

fn vault_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Gagal membaca app_data_dir: {e}"))?;
    Ok(dir.join("vault.enc"))
}

fn derive_key(password: &str, salt: &[u8]) -> [u8; 32] {
    let mut key = [0u8; 32];
    pbkdf2_hmac::<Sha256>(password.as_bytes(), salt, PBKDF2_ITERS, &mut key);
    key
}

fn write_encrypted_vault(
    app: &AppHandle,
    key: &[u8; 32],
    salt: &[u8; 16],
    entries: &[VaultEntry],
) -> Result<(), String> {
    let path = vault_file_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Gagal membuat folder vault: {e}"))?;
    }

    let plaintext = serde_json::to_vec(entries)
        .map_err(|e| format!("Gagal serialisasi data brankas: {e}"))?;
    let mut nonce_bytes = [0u8; 12];
    getrandom::fill(&mut nonce_bytes).map_err(|e| format!("Gagal generate nonce: {e}"))?;

    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "Kunci enkripsi tidak valid")?;
    let ciphertext = cipher
        .encrypt(Nonce::from_slice(&nonce_bytes), plaintext.as_ref())
        .map_err(|_| "Gagal mengenkripsi brankas")?;

    let envelope = EncryptedVaultFile {
        version: 1,
        salt_b64: STANDARD.encode(salt),
        nonce_b64: STANDARD.encode(nonce_bytes),
        ciphertext_b64: STANDARD.encode(ciphertext),
    };

    let json = serde_json::to_string_pretty(&envelope)
        .map_err(|e| format!("Gagal menulis format vault: {e}"))?;
    let tmp = path.with_extension("enc.tmp");
    fs::write(&tmp, &json).map_err(|e| format!("Gagal menulis file sementara vault: {e}"))?;
    fs::rename(&tmp, &path)
        .or_else(|_| fs::write(&path, &json))
        .map_err(|e| format!("Gagal menyimpan vault.enc: {e}"))?;
    Ok(())
}

pub fn get_status(app: &AppHandle) -> VaultStatus {
    let initialized = vault_file_path(app).map(|p| p.exists()).unwrap_or(false);
    let unlocked = session_lock()
        .lock()
        .map(|g| g.is_some())
        .unwrap_or(false);
    VaultStatus {
        initialized,
        unlocked,
    }
}

pub fn setup_vault(app: &AppHandle, master_password: &str) -> Result<Vec<VaultEntry>, String> {
    if master_password.trim().len() < 4 {
        return Err("Master password minimal 4 karakter".into());
    }
    let path = vault_file_path(app)?;
    if path.exists() {
        return Err("Brankas sudah dibuat sebelumnya. Silakan buka dengan Master Password.".into());
    }

    let mut salt = [0u8; 16];
    getrandom::fill(&mut salt).map_err(|e| format!("Gagal generate salt: {e}"))?;
    let key = derive_key(master_password, &salt);
    let entries: Vec<VaultEntry> = Vec::new();
    write_encrypted_vault(app, &key, &salt, &entries)?;

    if let Ok(mut guard) = session_lock().lock() {
        *guard = Some(UnlockedVault {
            key,
            salt,
            entries: entries.clone(),
        });
    }
    Ok(entries)
}

pub fn unlock_vault(app: &AppHandle, master_password: &str) -> Result<Vec<VaultEntry>, String> {
    let path = vault_file_path(app)?;
    if !path.exists() {
        return Err("Brankas belum diinisialisasi".into());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Gagal membaca vault.enc: {e}"))?;
    let envelope: EncryptedVaultFile =
        serde_json::from_str(&raw).map_err(|_| "Format vault.enc rusak".to_string())?;

    let salt_vec = STANDARD
        .decode(&envelope.salt_b64)
        .map_err(|_| "Salt vault tidak valid")?;
    let nonce_vec = STANDARD
        .decode(&envelope.nonce_b64)
        .map_err(|_| "Nonce vault tidak valid")?;
    let ciphertext = STANDARD
        .decode(&envelope.ciphertext_b64)
        .map_err(|_| "Ciphertext vault tidak valid")?;

    if salt_vec.len() != 16 || nonce_vec.len() != 12 {
        return Err("Struktur enkripsi vault tidak valid".into());
    }
    let mut salt = [0u8; 16];
    salt.copy_from_slice(&salt_vec);

    let key = derive_key(master_password, &salt);
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| "Kunci enkripsi tidak valid")?;
    let plaintext = cipher
        .decrypt(Nonce::from_slice(&nonce_vec), ciphertext.as_ref())
        .map_err(|_| "Master password salah".to_string())?;

    let entries: Vec<VaultEntry> =
        serde_json::from_slice(&plaintext).map_err(|_| "Data brankas tidak valid".to_string())?;

    if let Ok(mut guard) = session_lock().lock() {
        *guard = Some(UnlockedVault {
            key,
            salt,
            entries: entries.clone(),
        });
    }
    Ok(entries)
}

pub fn lock_vault() {
    if let Ok(mut guard) = session_lock().lock() {
        if let Some(mut unlocked) = guard.take() {
            unlocked.key.fill(0);
            unlocked.entries.clear();
        }
    }
}

pub fn list_entries() -> Result<Vec<VaultEntry>, String> {
    let guard = session_lock()
        .lock()
        .map_err(|_| "Gagal mengakses sesi brankas")?;
    match guard.as_ref() {
        Some(u) => Ok(u.entries.clone()),
        None => Err("Brankas terkunci".into()),
    }
}

pub fn save_entry(app: &AppHandle, entry: VaultEntry) -> Result<Vec<VaultEntry>, String> {
    let mut guard = session_lock()
        .lock()
        .map_err(|_| "Gagal mengakses sesi brankas")?;
    let unlocked = guard
        .as_mut()
        .ok_or_else(|| "Brankas terkunci, silakan buka terlebih dahulu".to_string())?;

    if let Some(existing) = unlocked.entries.iter_mut().find(|e| e.id == entry.id) {
        *existing = entry;
    } else {
        unlocked.entries.push(entry);
    }

    write_encrypted_vault(app, &unlocked.key, &unlocked.salt, &unlocked.entries)?;
    Ok(unlocked.entries.clone())
}

pub fn delete_entry(app: &AppHandle, id: &str) -> Result<Vec<VaultEntry>, String> {
    let mut guard = session_lock()
        .lock()
        .map_err(|_| "Gagal mengakses sesi brankas")?;
    let unlocked = guard
        .as_mut()
        .ok_or_else(|| "Brankas terkunci".to_string())?;

    unlocked.entries.retain(|e| e.id != id);
    write_encrypted_vault(app, &unlocked.key, &unlocked.salt, &unlocked.entries)?;
    Ok(unlocked.entries.clone())
}

#[cfg(windows)]
mod clipboard {
    use std::ptr::{copy_nonoverlapping, null_mut};
    use windows_sys::Win32::Foundation::HANDLE;
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

    const CF_UNICODETEXT: u32 = 13;

    pub fn set_text(text: &str) -> Result<(), String> {
        let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        let bytes_len = wide.len() * std::mem::size_of::<u16>();

        unsafe {
            if OpenClipboard(null_mut()) == 0 {
                return Err("Gagal membuka clipboard Windows".into());
            }
            EmptyClipboard();
            let hmem = GlobalAlloc(GMEM_MOVEABLE, bytes_len);
            if hmem.is_null() {
                CloseClipboard();
                return Err("Gagal mengalokasi memori clipboard".into());
            }
            let ptr = GlobalLock(hmem) as *mut u16;
            if ptr.is_null() {
                CloseClipboard();
                return Err("Gagal mengunci memori clipboard".into());
            }
            copy_nonoverlapping(wide.as_ptr(), ptr, wide.len());
            GlobalUnlock(hmem);
            SetClipboardData(CF_UNICODETEXT, hmem as HANDLE);
            CloseClipboard();
        }
        Ok(())
    }

    pub fn get_text() -> Option<String> {
        unsafe {
            if OpenClipboard(null_mut()) == 0 {
                return None;
            }
            let handle = GetClipboardData(CF_UNICODETEXT);
            if handle.is_null() {
                CloseClipboard();
                return None;
            }
            let ptr = GlobalLock(handle) as *const u16;
            if ptr.is_null() {
                CloseClipboard();
                return None;
            }
            let mut len = 0usize;
            while *ptr.add(len) != 0 && len < 65536 {
                len += 1;
            }
            let slice = std::slice::from_raw_parts(ptr, len);
            let s = String::from_utf16_lossy(slice);
            GlobalUnlock(handle);
            CloseClipboard();
            Some(s)
        }
    }

    pub fn clear_if_matches(expected: &str) {
        if let Some(current) = get_text() {
            if current == expected {
                unsafe {
                    if OpenClipboard(null_mut()) != 0 {
                        EmptyClipboard();
                        CloseClipboard();
                    }
                }
            }
        }
    }
}

#[cfg(not(windows))]
mod clipboard {
    pub fn set_text(_text: &str) -> Result<(), String> {
        Ok(())
    }
    pub fn clear_if_matches(_expected: &str) {}
}

pub fn copy_secret(text: String, is_password: bool) -> Result<(), String> {
    clipboard::set_text(&text)?;
    if is_password {
        std::thread::Builder::new()
            .name("pegboard-clipboard-autoclear".into())
            .spawn(move || {
                std::thread::sleep(Duration::from_secs(30));
                clipboard::clear_if_matches(&text);
            })
            .ok();
    }
    Ok(())
}

/// Opsi 1: Salin username sekarang, lalu otomatis ganti clipboard ke password setelah 4 detik (auto-clear 30 detik)
pub fn copy_sequence(app: AppHandle, username: String, password: String) -> Result<(), String> {
    use tauri::Emitter;
    clipboard::set_text(&username)?;
    std::thread::Builder::new()
        .name("pegboard-vault-sequence".into())
        .spawn(move || {
            std::thread::sleep(Duration::from_secs(4));
            if clipboard::set_text(&password).is_ok() {
                let _ = app.emit("vault-toast", "🔑 Password siap di-paste! (auto-hapus 30d)");
                std::thread::sleep(Duration::from_secs(30));
                clipboard::clear_if_matches(&password);
            }
        })
        .ok();
    Ok(())
}

/// Opsi 3: Global Hotkey Ctrl+Alt+V untuk memunculkan Brankas dari jendela mana saja
#[cfg(windows)]
pub fn start_vault_hotkey<F>(on_trigger: F)
where
    F: Fn() + Send + 'static,
{
    use std::ptr::null_mut;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetMessageW, MSG, WM_HOTKEY};

    std::thread::Builder::new()
        .name("pegboard-vault-hotkey".into())
        .spawn(move || unsafe {
            const HOTKEY_ID: i32 = 1001;
            const VK_V: u32 = 0x56;
            if RegisterHotKey(null_mut(), HOTKEY_ID, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, VK_V) == 0 {
                eprintln!("[Pegboard] Gagal mendaftarkan hotkey Ctrl+Alt+V (mungkin dipakai aplikasi lain)");
                return;
            }
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                if msg.message == WM_HOTKEY && msg.wParam as i32 == HOTKEY_ID {
                    on_trigger();
                }
            }
            UnregisterHotKey(null_mut(), HOTKEY_ID);
        })
        .ok();
}

#[cfg(not(windows))]
pub fn start_vault_hotkey<F>(_on_trigger: F)
where
    F: Fn() + Send + 'static,
{
}

pub fn launch_shortcut(target: &str) -> Result<(), String> {
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return Err("Target shortcut kosong".into());
    }

    #[cfg(windows)]
    {
        if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
            std::process::Command::new("rundll32")
                .args(["url.dll,FileProtocolHandler", trimmed])
                .spawn()
                .map_err(|e| format!("Gagal membuka URL: {e}"))?;
            return Ok(());
        }

        // Gunakan explorer.exe untuk membuka folder, file, atau aplikasi .exe dengan aman
        std::process::Command::new("explorer")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("Gagal menjalankan shortcut: {e}"))?;
        Ok(())
    }

    #[cfg(not(windows))]
    {
        let _ = trimmed;
        Ok(())
    }
}
