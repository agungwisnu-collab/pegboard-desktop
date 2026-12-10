use serde::Serialize;
use std::sync::{Mutex, OnceLock};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SmtcState {
    pub has_session: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source_app: String,
    pub is_playing: bool,
    pub thumbnail: Option<String>,
    pub position_sec: f64,
    pub duration_sec: f64,
    pub last_updated_ms: i64,
}

impl Default for SmtcState {
    fn default() -> Self {
        Self {
            has_session: false,
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            source_app: String::new(),
            is_playing: false,
            thumbnail: None,
            position_sec: 0.0,
            duration_sec: 0.0,
            last_updated_ms: 0,
        }
    }
}

static LATEST_STATE: OnceLock<Mutex<SmtcState>> = OnceLock::new();

fn state_store() -> &'static Mutex<SmtcState> {
    LATEST_STATE.get_or_init(|| Mutex::new(SmtcState::default()))
}

pub fn get_cached_state() -> SmtcState {
    state_store()
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

#[cfg(windows)]
mod imp {
    use super::{state_store, SmtcState};
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine;
    use std::time::Duration;
    use tauri::{AppHandle, Emitter};
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Storage::Streams::{Buffer, InputStreamOptions};
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

    fn friendly_source_name(raw: &str) -> String {
        let lower = raw.to_lowercase();
        if lower.contains("youtube") || lower.contains("ytmusic") {
            return "YouTube Music".into();
        }
        if lower.contains("spotify") {
            return "Spotify".into();
        }
        if lower.contains("chrome") {
            return "Chrome".into();
        }
        if lower.contains("msedge") || lower.contains("edge") {
            return "Edge".into();
        }
        if lower.contains("firefox") {
            return "Firefox".into();
        }
        if lower.contains("brave") {
            return "Brave".into();
        }
        if lower.contains("vlc") {
            return "VLC".into();
        }
        // Fallback: ambil nama pendek sebelum .exe atau '!'
        let cleaned = raw.split('!').next().unwrap_or(raw);
        let base = cleaned
            .rsplit(['\\', '/', '.'])
            .find(|s| !s.is_empty() && !s.eq_ignore_ascii_case("exe"))
            .unwrap_or(cleaned);
        base.to_string()
    }

    fn detect_image_mime(bytes: &[u8]) -> &'static str {
        if bytes.len() >= 8 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n" {
            "image/png"
        } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
            "image/webp"
        } else {
            "image/jpeg"
        }
    }

    fn read_thumbnail_data_uri(
        session_props: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties,
    ) -> Option<String> {
        let thumb_ref = session_props.Thumbnail().ok()?;
        let stream = thumb_ref.OpenReadAsync().ok()?.get().ok()?;
        let size = stream.Size().ok()?;
        if size == 0 || size > 4 * 1024 * 1024 {
            return None;
        }
        let buf = Buffer::Create(size as u32).ok()?;
        let filled = stream
            .ReadAsync(&buf, size as u32, InputStreamOptions::ReadAhead)
            .ok()?
            .get()
            .ok()?;
        let len = filled.Length().ok()? as usize;
        if len == 0 {
            return None;
        }
        let reader = windows::Storage::Streams::DataReader::FromBuffer(&filled).ok()?;
        let mut bytes = vec![0u8; len];
        reader.ReadBytes(&mut bytes).ok()?;
        let mime = detect_image_mime(&bytes);
        Some(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
    }

    fn pick_active_session(
        manager: &GlobalSystemMediaTransportControlsSessionManager,
    ) -> Option<GlobalSystemMediaTransportControlsSession> {
        if let Ok(cur) = manager.GetCurrentSession() {
            return Some(cur);
        }
        if let Ok(list) = manager.GetSessions() {
            let count = list.Size().unwrap_or(0);
            for i in 0..count {
                if let Ok(s) = list.GetAt(i) {
                    return Some(s);
                }
            }
        }
        None
    }

    fn poll_once(
        manager: &GlobalSystemMediaTransportControlsSessionManager,
        cached_thumb_key: &mut String,
        cached_thumb: &mut Option<String>,
    ) -> SmtcState {
        let Some(session) = pick_active_session(manager) else {
            cached_thumb_key.clear();
            *cached_thumb = None;
            return SmtcState::default();
        };

        let props = match session.TryGetMediaPropertiesAsync().and_then(|op| op.get()) {
            Ok(p) => p,
            Err(_) => return SmtcState::default(),
        };

        let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
        let artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();
        let album = props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default();
        let raw_source = session
            .SourceAppUserModelId()
            .map(|s| s.to_string())
            .unwrap_or_default();
        let source_app = friendly_source_name(&raw_source);

        if title.trim().is_empty() && artist.trim().is_empty() {
            return SmtcState::default();
        }

        let is_playing = session
            .GetPlaybackInfo()
            .and_then(|info| info.PlaybackStatus())
            .map(|st| st == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            .unwrap_or(false);

        let now_ms = chrono::Utc::now().timestamp_millis();
        let (position_sec, duration_sec, last_updated_ms) = session
            .GetTimelineProperties()
            .map(|tl| {
                // WinRT TimeSpan.Duration adalah kelipatan 100 nanoseconds
                let pos = tl.Position().map(|t| t.Duration as f64 / 10_000_000.0).unwrap_or(0.0);
                let end = tl.EndTime().map(|t| t.Duration as f64 / 10_000_000.0).unwrap_or(0.0);
                let start = tl.StartTime().map(|t| t.Duration as f64 / 10_000_000.0).unwrap_or(0.0);
                let dur = (end - start).max(0.0);
                let rel_pos = (pos - start).clamp(0.0, if dur > 0.0 { dur } else { pos.max(0.0) });

                // WinRT DateTime.UniversalTime: 100ns ticks sejak 1601-01-01 UTC
                let updated_ms = tl
                    .LastUpdatedTime()
                    .map(|dt| (dt.UniversalTime / 10_000) - 11_644_473_600_000)
                    .ok()
                    .filter(|&ms| ms > 1_600_000_000_000 && ms <= now_ms + 5_000)
                    .unwrap_or(now_ms);
                (rel_pos, dur, updated_ms)
            })
            .unwrap_or((0.0, 0.0, now_ms));

        let thumb_key = format!("{raw_source}||{title}||{artist}||{album}");
        if *cached_thumb_key != thumb_key {
            *cached_thumb_key = thumb_key;
            *cached_thumb = read_thumbnail_data_uri(&props);
        }

        SmtcState {
            has_session: true,
            title,
            artist,
            album,
            source_app,
            is_playing,
            thumbnail: cached_thumb.clone(),
            position_sec,
            duration_sec,
            last_updated_ms,
        }
    }

    pub fn start_watcher(app: AppHandle) {
        std::thread::Builder::new()
            .name("pegboard-smtc-watch".into())
            .spawn(move || {
                unsafe {
                    let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
                }

                let mut manager: Option<GlobalSystemMediaTransportControlsSessionManager> = None;
                let mut cached_thumb_key = String::new();
                let mut cached_thumb: Option<String> = None;
                let mut last_emitted = SmtcState::default();
                let mut last_vol_level: f32 = -1.0;
                let mut last_vol_muted: bool = false;

                loop {
                    if manager.is_none() {
                        manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                            .ok()
                            .and_then(|op| op.get().ok());
                    }

                    if let Some(ref mgr) = manager {
                        let current = poll_once(mgr, &mut cached_thumb_key, &mut cached_thumb);
                        let changed = current.has_session != last_emitted.has_session
                            || current.title != last_emitted.title
                            || current.artist != last_emitted.artist
                            || current.is_playing != last_emitted.is_playing
                            || current.source_app != last_emitted.source_app
                            || current.thumbnail != last_emitted.thumbnail
                            || (current.duration_sec - last_emitted.duration_sec).abs() > 0.5
                            || (current.position_sec - last_emitted.position_sec).abs() >= 0.4
                            || current.last_updated_ms != last_emitted.last_updated_ms;

                        if changed {
                            if let Ok(mut guard) = state_store().lock() {
                                *guard = current.clone();
                            }
                            let _ = app.emit_to("main", "smtc-changed", &current);
                            last_emitted = current;
                        }
                    }

                    // Sinkronisasi real-time Master Volume Windows -> UI Audio Player
                    if let Ok(vol) = super::get_audio_volume() {
                        if last_vol_level < 0.0
                            || (vol.level - last_vol_level).abs() >= 0.005
                            || vol.muted != last_vol_muted
                        {
                            last_vol_level = vol.level;
                            last_vol_muted = vol.muted;
                            let _ = app.emit_to("main", "audio-volume-changed", &vol);
                        }
                    }

                    std::thread::sleep(Duration::from_millis(550));
                }
            })
            .ok();
    }

    pub fn control(action: &str) -> Result<bool, String> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .map_err(|e| format!("SMTC tidak tersedia: {e}"))?
            .get()
            .map_err(|e| format!("Gagal membuka SMTC manager: {e}"))?;
        let Some(session) = pick_active_session(&manager) else {
            return Ok(false);
        };

        let ok = match action {
            "toggle" => session
                .TryTogglePlayPauseAsync()
                .map_err(|e| format!("Gagal toggle play/pause: {e}"))?
                .get()
                .unwrap_or(false),
            "next" => session
                .TrySkipNextAsync()
                .map_err(|e| format!("Gagal skip next: {e}"))?
                .get()
                .unwrap_or(false),
            "prev" => session
                .TrySkipPreviousAsync()
                .map_err(|e| format!("Gagal skip prev: {e}"))?
                .get()
                .unwrap_or(false),
            _ => return Err(format!("Aksi SMTC tidak dikenal: {action}")),
        };
        Ok(ok)
    }
}

#[cfg(not(windows))]
mod imp {
    use super::SmtcState;
    use tauri::AppHandle;

    pub fn start_watcher(_app: AppHandle) {}
    pub fn control(_action: &str) -> Result<bool, String> {
        Ok(false)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeState {
    pub level: f32,
    pub muted: bool,
}

#[cfg(windows)]
mod vol_imp {
    use super::VolumeState;
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    unsafe fn open_endpoint_volume() -> Result<IAudioEndpointVolume, String> {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|e| format!("MMDeviceEnumerator gagal: {e}"))?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .map_err(|e| format!("Default audio endpoint gagal: {e}"))?;
        device
            .Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
            .map_err(|e| format!("IAudioEndpointVolume gagal: {e}"))
    }

    pub fn get_volume() -> Result<VolumeState, String> {
        unsafe {
            let ep = open_endpoint_volume()?;
            let level = ep
                .GetMasterVolumeLevelScalar()
                .map_err(|e| format!("Gagal baca volume: {e}"))?;
            let muted = ep
                .GetMute()
                .map_err(|e| format!("Gagal baca mute: {e}"))?
                .as_bool();
            Ok(VolumeState {
                level: level.clamp(0.0, 1.0),
                muted,
            })
        }
    }

    pub fn set_volume(level: f32) -> Result<VolumeState, String> {
        let clamped = level.clamp(0.0, 1.0);
        unsafe {
            let ep = open_endpoint_volume()?;
            ep.SetMasterVolumeLevelScalar(clamped, std::ptr::null())
                .map_err(|e| format!("Gagal set volume: {e}"))?;
            if clamped > 0.005 {
                let _ = ep.SetMute(false, std::ptr::null());
            }
            get_volume()
        }
    }

    pub fn toggle_mute() -> Result<VolumeState, String> {
        unsafe {
            let ep = open_endpoint_volume()?;
            let cur = ep
                .GetMute()
                .map_err(|e| format!("Gagal baca mute: {e}"))?
                .as_bool();
            ep.SetMute(!cur, std::ptr::null())
                .map_err(|e| format!("Gagal toggle mute: {e}"))?;
            get_volume()
        }
    }
}

#[cfg(not(windows))]
mod vol_imp {
    use super::VolumeState;
    pub fn get_volume() -> Result<VolumeState, String> {
        Ok(VolumeState { level: 0.7, muted: false })
    }
    pub fn set_volume(level: f32) -> Result<VolumeState, String> {
        Ok(VolumeState { level: level.clamp(0.0, 1.0), muted: false })
    }
    pub fn toggle_mute() -> Result<VolumeState, String> {
        Ok(VolumeState { level: 0.7, muted: false })
    }
}

pub fn start_smtc_watcher(app: AppHandle) {
    imp::start_watcher(app);
}

pub fn smtc_control(action: &str) -> Result<bool, String> {
    imp::control(action)
}

pub fn get_audio_volume() -> Result<VolumeState, String> {
    vol_imp::get_volume()
}

pub fn set_audio_volume(level: f32) -> Result<VolumeState, String> {
    vol_imp::set_volume(level)
}

pub fn toggle_audio_mute() -> Result<VolumeState, String> {
    vol_imp::toggle_mute()
}
