use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use url::Url;

const CALENDAR_SCOPE: &str = "https://www.googleapis.com/auth/calendar.readonly";
const EMBEDDED_CREDENTIALS_JSON: &str =
    include_str!(concat!(env!("OUT_DIR"), "/google_credentials.json"));

#[derive(Debug, Clone, Deserialize)]
struct GoogleCredInner {
    client_id: String,
    client_secret: String,
    #[serde(default = "default_auth_uri")]
    auth_uri: String,
    #[serde(default = "default_token_uri")]
    token_uri: String,
}

fn default_auth_uri() -> String {
    "https://accounts.google.com/o/oauth2/v2/auth".into()
}

fn default_token_uri() -> String {
    "https://oauth2.googleapis.com/token".into()
}

#[derive(Debug, Clone, Deserialize)]
struct GoogleCredFile {
    installed: Option<GoogleCredInner>,
    web: Option<GoogleCredInner>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredToken {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at: i64,
    pub scope: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleAuthStatus {
    pub connected: bool,
    pub has_credentials: bool,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: Option<i64>,
    scope: Option<String>,
}

fn token_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Gagal membaca app_data_dir: {e}"))?;
    Ok(dir.join("google_token.json"))
}

fn find_credential_json(app: &AppHandle) -> Option<PathBuf> {
    // 1. Cek di app_data_dir/google_credentials.json
    if let Ok(dir) = app.path().app_data_dir() {
        let p = dir.join("google_credentials.json");
        if p.exists() {
            return Some(p);
        }
    }

    // 2. Cek folder credential/ di workspace (cwd dan parent-nya, karena cargo run jalan di src-tauri/)
    let mut candidate_dirs: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        candidate_dirs.push(cwd.join("credential"));
        if let Some(parent) = cwd.parent() {
            candidate_dirs.push(parent.join("credential"));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidate_dirs.push(parent.join("credential"));
        }
    }

    for dir in candidate_dirs {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) == Some("json") {
                    return Some(path);
                }
            }
        }
    }

    None
}

fn parse_credentials_json(raw: &str) -> Result<GoogleCredInner, String> {
    let parsed: GoogleCredFile = serde_json::from_str(raw)
        .map_err(|e| format!("Format file kredensial Google tidak valid: {e}"))?;
    parsed
        .installed
        .or(parsed.web)
        .ok_or_else(|| "File kredensial harus berisi objek 'installed' atau 'web'".into())
}

fn load_embedded_credentials() -> Option<GoogleCredInner> {
    let trimmed = EMBEDDED_CREDENTIALS_JSON.trim();
    if trimmed.is_empty() {
        return None;
    }
    parse_credentials_json(trimmed).ok()
}

fn load_credentials(app: &AppHandle) -> Result<GoogleCredInner, String> {
    if let Some(path) = find_credential_json(app) {
        let raw = fs::read_to_string(&path)
            .map_err(|e| format!("Gagal membaca file kredensial: {e}"))?;
        return parse_credentials_json(&raw);
    }

    if let Some(embedded) = load_embedded_credentials() {
        return Ok(embedded);
    }

    Err("File kredensial Google JSON tidak ditemukan di folder credential/".to_string())
}

fn save_token(app: &AppHandle, token: &StoredToken) -> Result<(), String> {
    let path = token_file_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Gagal membuat folder token: {e}"))?;
    }
    let json = serde_json::to_string_pretty(token)
        .map_err(|e| format!("Gagal serialisasi token: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Gagal menyimpan token: {e}"))?;
    Ok(())
}

fn load_token(app: &AppHandle) -> Option<StoredToken> {
    let path = token_file_path(app).ok()?;
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn delete_token(app: &AppHandle) -> Result<(), String> {
    let path = token_file_path(app)?;
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("Gagal menghapus token: {e}"))?;
    }
    Ok(())
}

pub fn auth_status(app: &AppHandle) -> GoogleAuthStatus {
    GoogleAuthStatus {
        connected: load_token(app).is_some(),
        has_credentials: find_credential_json(app).is_some() || load_embedded_credentials().is_some(),
    }
}

fn random_urlsafe(byte_len: usize) -> Result<String, String> {
    let mut buf = vec![0u8; byte_len];
    getrandom::fill(&mut buf).map_err(|e| format!("Gagal generate random bytes: {e}"))?;
    Ok(URL_SAFE_NO_PAD.encode(buf))
}

pub fn open_browser_url(url: &str) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("URL tidak valid".into());
    }
    #[cfg(windows)]
    {
        // Gunakan rundll32 url.dll,FileProtocolHandler agar karakter '&' di query URL tidak terpotong oleh cmd.exe
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", url])
            .spawn()
            .map_err(|e| format!("Gagal membuka browser: {e}"))?;
    }
    #[cfg(not(windows))]
    {
        std::process::Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map_err(|e| format!("Gagal membuka browser: {e}"))?;
    }
    Ok(())
}

pub async fn start_oauth_login(app: &AppHandle) -> Result<GoogleAuthStatus, String> {
    let creds = load_credentials(app)?;

    let verifier = random_urlsafe(32)?;
    let state_token = random_urlsafe(16)?;
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));

    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("Gagal membuka port callback lokal: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Gagal membaca port lokal: {e}"))?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");

    let mut auth_url =
        Url::parse(&creds.auth_uri).map_err(|e| format!("auth_uri tidak valid: {e}"))?;
    auth_url
        .query_pairs_mut()
        .append_pair("client_id", &creds.client_id)
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", CALENDAR_SCOPE)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent")
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", &state_token);

    open_browser_url(auth_url.as_str())?;

    // Tunggu callback dari browser di blocking thread (timeout 3 menit)
    let expected_state = state_token.clone();
    let auth_code = tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        listener
            .set_nonblocking(false)
            .map_err(|e| format!("Gagal konfigurasi listener: {e}"))?;
        let deadline = std::time::Instant::now() + Duration::from_secs(180);

        for stream in listener.incoming() {
            if std::time::Instant::now() > deadline {
                return Err("Login Google timeout (lebih dari 3 menit)".into());
            }
            let mut stream = match stream {
                Ok(s) => s,
                Err(_) => continue,
            };
            let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
            let mut req_buf = [0u8; 4096];
            let n = stream.read(&mut req_buf).unwrap_or(0);
            if n == 0 {
                continue;
            }
            let req_str = String::from_utf8_lossy(&req_buf[..n]);
            let first_line = req_str.lines().next().unwrap_or("");
            let path = first_line.split_whitespace().nth(1).unwrap_or("");
            if !path.starts_with("/callback") {
                let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
                continue;
            }

            let parsed = Url::parse(&format!("http://127.0.0.1{path}"))
                .map_err(|e| format!("Callback URL tidak valid: {e}"))?;

            let mut code: Option<String> = None;
            let mut state: Option<String> = None;
            let mut error: Option<String> = None;

            for (k, v) in parsed.query_pairs() {
                match k.as_ref() {
                    "code" => code = Some(v.into_owned()),
                    "state" => state = Some(v.into_owned()),
                    "error" => error = Some(v.into_owned()),
                    _ => {}
                }
            }

            let html_ok = "<html><body style='font-family:Segoe UI,sans-serif;background:#dfd0b4;color:#2c2117;display:grid;place-items:center;height:100vh;margin:0'><div style='background:#faf4e6;padding:28px 36px;border-radius:12px;border:2px solid #8a735b;text-align:center'><h2>Berhasil Terhubung!</h2><p>Google Calendar sudah tersambung ke <b>Pegboard Desktop</b>.<br/>Anda boleh menutup tab ini.</p></div></body></html>";
            let html_err = "<html><body style='font-family:Segoe UI,sans-serif;background:#dfd0b4;color:#2c2117;display:grid;place-items:center;height:100vh;margin:0'><div style='background:#faf4e6;padding:28px 36px;border-radius:12px;border:2px solid #b6432c;text-align:center'><h2>Login Dibatalkan</h2><p>Silakan tutup tab ini dan coba kembali dari Pegboard Desktop.</p></div></body></html>";

            if let Some(err) = error {
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    html_err.len(),
                    html_err
                );
                let _ = stream.write_all(resp.as_bytes());
                return Err(format!("Login Google ditolak: {err}"));
            }

            if state.as_deref() != Some(expected_state.as_str()) {
                let resp = format!(
                    "HTTP/1.1 400 Bad Request\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    html_err.len(),
                    html_err
                );
                let _ = stream.write_all(resp.as_bytes());
                return Err("State OAuth tidak cocok".into());
            }

            if let Some(c) = code {
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    html_ok.len(),
                    html_ok
                );
                let _ = stream.write_all(resp.as_bytes());
                return Ok(c);
            }
        }

        Err("Tidak menerima callback OAuth".into())
    })
    .await
    .map_err(|e| format!("Callback task error: {e}"))??;

    // Tukar authorization code -> access_token & refresh_token
    let client = reqwest::Client::new();
    let res = client
        .post(&creds.token_uri)
        .form(&[
            ("client_id", creds.client_id.as_str()),
            ("client_secret", creds.client_secret.as_str()),
            ("code", auth_code.as_str()),
            ("code_verifier", verifier.as_str()),
            ("grant_type", "authorization_code"),
            ("redirect_uri", redirect_uri.as_str()),
        ])
        .send()
        .await
        .map_err(|e| format!("Gagal menghubungi Google Token API: {e}"))?;

    if !res.status().is_success() {
        let txt = res.text().await.unwrap_or_default();
        return Err(format!("Gagal menukar token Google: {txt}"));
    }

    let tok: TokenResponse = res
        .json()
        .await
        .map_err(|e| format!("Gagal parsing respons token Google: {e}"))?;

    let now = Utc::now().timestamp();
    let stored = StoredToken {
        access_token: tok.access_token,
        refresh_token: tok.refresh_token,
        expires_at: now + tok.expires_in.unwrap_or(3500),
        scope: tok.scope,
    };
    save_token(app, &stored)?;

    Ok(auth_status(app))
}

pub async fn get_valid_access_token(app: &AppHandle) -> Result<String, String> {
    let mut stored = load_token(app).ok_or_else(|| "Belum login Google".to_string())?;
    let now = Utc::now().timestamp();
    if stored.expires_at > now + 60 {
        return Ok(stored.access_token);
    }

    let refresh_token = stored
        .refresh_token
        .clone()
        .ok_or_else(|| "Sesi Google habis, silakan hubungkan ulang".to_string())?;
    let creds = load_credentials(app)?;

    let client = reqwest::Client::new();
    let res = client
        .post(&creds.token_uri)
        .form(&[
            ("client_id", creds.client_id.as_str()),
            ("client_secret", creds.client_secret.as_str()),
            ("refresh_token", refresh_token.as_str()),
            ("grant_type", "refresh_token"),
        ])
        .send()
        .await
        .map_err(|e| format!("Gagal refresh token Google: {e}"))?;

    if !res.status().is_success() {
        let _ = delete_token(app);
        return Err("Sesi Google kedaluwarsa, silakan login ulang".into());
    }

    let tok: TokenResponse = res
        .json()
        .await
        .map_err(|e| format!("Gagal parsing refresh token: {e}"))?;

    stored.access_token = tok.access_token;
    if tok.refresh_token.is_some() {
        stored.refresh_token = tok.refresh_token;
    }
    stored.expires_at = Utc::now().timestamp() + tok.expires_in.unwrap_or(3500);
    save_token(app, &stored)?;

    Ok(stored.access_token)
}
