use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InteractiveRect {
    /// "interactive" (click/drag/input) atau "wheel" (area scroll whiteboard)
    pub kind: String,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperPointerPayload {
    /// "down" | "move" | "up"
    pub phase: String,
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperWheelPayload {
    pub x: i32,
    pub y: i32,
    pub delta_y: i32,
}

enum HookMsg {
    Pointer(WallpaperPointerPayload),
    Wheel(WallpaperWheelPayload),
    NotchPeek,
}

#[cfg(windows)]
mod imp {
    use super::{HookMsg, InteractiveRect, WallpaperPointerPayload, WallpaperWheelPayload};
    use std::ptr::null_mut;
    use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
    use std::sync::{mpsc, Arc, OnceLock, RwLock};
    use tauri::{AppHandle, Emitter};
    use windows_sys::Win32::Foundation::{LPARAM, LRESULT, POINT, WPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, DispatchMessageW, GetClassNameW, GetCursorPos, GetMessageW,
        GetSystemMetrics, SetWindowsHookExW, TranslateMessage, UnhookWindowsHookEx,
        WindowFromPoint, MSG, MSLLHOOKSTRUCT, SM_CXSCREEN, WH_MOUSE_LL, WM_LBUTTONDOWN,
        WM_LBUTTONUP, WM_MOUSEMOVE, WM_MOUSEWHEEL,
    };

    struct HookSharedState {
        enabled: AtomicBool,
        capturing: AtomicBool,
        living_notch: AtomicBool,
        notch_armed: AtomicBool,
        notch_center_x: AtomicI32,
        rects: RwLock<Vec<InteractiveRect>>,
        tx: mpsc::Sender<HookMsg>,
    }

    static SHARED: OnceLock<Arc<HookSharedState>> = OnceLock::new();

    unsafe fn is_desktop_point(pt: POINT) -> bool {
        let hwnd = WindowFromPoint(pt);
        if hwnd.is_null() {
            return false;
        }
        let mut buf = [0u16; 128];
        let len = GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if len <= 0 {
            return false;
        }
        let class_name = String::from_utf16_lossy(&buf[..len as usize]);
        matches!(
            class_name.as_str(),
            "SysListView32" | "SHELLDLL_DefView" | "WorkerW" | "Progman"
        )
    }

    fn hits_kind(rects: &[InteractiveRect], kind: &str, x: i32, y: i32) -> bool {
        rects.iter().any(|r| {
            r.kind == kind && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
        })
    }

    unsafe extern "system" fn low_level_mouse_proc(
        n_code: i32,
        w_param: WPARAM,
        l_param: LPARAM,
    ) -> LRESULT {
        if n_code >= 0 {
            if let Some(state) = SHARED.get() {
                if state.enabled.load(Ordering::Relaxed) {
                    let msg = w_param as u32;
                    let info = &*(l_param as *const MSLLHOOKSTRUCT);

                    match msg {
                        WM_LBUTTONDOWN => {
                            if is_desktop_point(info.pt) {
                                let hit = state
                                    .rects
                                    .try_read()
                                    .map(|r| hits_kind(&r, "interactive", info.pt.x, info.pt.y))
                                    .unwrap_or(false);
                                if hit {
                                    state.capturing.store(true, Ordering::Relaxed);
                                    let _ = state.tx.send(HookMsg::Pointer(WallpaperPointerPayload {
                                        phase: "down".into(),
                                        x: info.pt.x,
                                        y: info.pt.y,
                                    }));
                                    // Swallow klik hanya saat tepat mengenai objek pegboard di desktop
                                    return 1;
                                }
                            }
                        }
                        WM_MOUSEMOVE => {
                            let cx = state.notch_center_x.load(Ordering::Relaxed);
                            let in_notch_zone =
                                cx > 0 && info.pt.y <= 22 && (info.pt.x - cx).abs() <= 135;
                            if !in_notch_zone && (info.pt.y > 36 || (info.pt.x - cx).abs() > 165) {
                                state.notch_armed.store(true, Ordering::Relaxed);
                            } else if in_notch_zone
                                && !state.capturing.load(Ordering::Relaxed)
                                && state.living_notch.load(Ordering::Relaxed)
                                && state.notch_armed.swap(false, Ordering::Relaxed)
                            {
                                let _ = state.tx.send(HookMsg::NotchPeek);
                            }
                            if state.capturing.load(Ordering::Relaxed) {
                                let _ = state.tx.send(HookMsg::Pointer(WallpaperPointerPayload {
                                    phase: "move".into(),
                                    x: info.pt.x,
                                    y: info.pt.y,
                                }));
                            } else if is_desktop_point(info.pt) {
                                let _ = state.tx.send(HookMsg::Pointer(WallpaperPointerPayload {
                                    phase: "hover".into(),
                                    x: info.pt.x,
                                    y: info.pt.y,
                                }));
                            }
                        }
                        WM_LBUTTONUP => {
                            if state.capturing.swap(false, Ordering::Relaxed) {
                                let _ = state.tx.send(HookMsg::Pointer(WallpaperPointerPayload {
                                    phase: "up".into(),
                                    x: info.pt.x,
                                    y: info.pt.y,
                                }));
                                return 1;
                            }
                        }
                        WM_MOUSEWHEEL => {
                            // Pada Precision Touchpad laptop, info.pt kadang tidak akurat; gunakan GetCursorPos jika tersedia
                            let mut pt = info.pt;
                            let _ = GetCursorPos(&mut pt);
                            if is_desktop_point(pt) {
                                let hit = state
                                    .rects
                                    .try_read()
                                    .map(|r| hits_kind(&r, "wheel", pt.x, pt.y))
                                    .unwrap_or(false);
                                if hit {
                                    // High-order word of mouseData is signed wheel delta (120 per notch, atau nilai kecil pada touchpad)
                                    let raw_delta = ((info.mouseData >> 16) & 0xFFFF) as i16 as i32;
                                    if raw_delta != 0 {
                                        let _ = state.tx.send(HookMsg::Wheel(WallpaperWheelPayload {
                                            x: pt.x,
                                            y: pt.y,
                                            delta_y: -raw_delta,
                                        }));
                                    }
                                    return 1;
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
        }

        CallNextHookEx(null_mut(), n_code, w_param, l_param)
    }

    pub fn start_mouse_hook(app: AppHandle) {
        if SHARED.get().is_some() {
            return;
        }

        let (tx, rx) = mpsc::channel::<HookMsg>();
        let screen_w = unsafe { GetSystemMetrics(SM_CXSCREEN) };
        let shared = Arc::new(HookSharedState {
            enabled: AtomicBool::new(false),
            capturing: AtomicBool::new(false),
            living_notch: AtomicBool::new(true),
            notch_armed: AtomicBool::new(true),
            notch_center_x: AtomicI32::new(if screen_w > 0 { screen_w / 2 } else { 960 }),
            rects: RwLock::new(Vec::new()),
            tx,
        });

        if SHARED.set(shared).is_err() {
            return;
        }

        // Thread pengirim event dengan coalescing WM_MOUSEMOVE agar drag selalu mulus tanpa lag antrean
        std::thread::Builder::new()
            .name("pegboard-hook-emitter".into())
            .spawn(move || {
                while let Ok(first) = rx.recv() {
                    let mut pending = vec![first];
                    while let Ok(next) = rx.try_recv() {
                        pending.push(next);
                    }

                    let mut latest_move: Option<WallpaperPointerPayload> = None;
                    let mut latest_hover: Option<WallpaperPointerPayload> = None;
                    for msg in pending {
                        match msg {
                            HookMsg::Pointer(p) if p.phase == "move" => {
                                latest_move = Some(p);
                            }
                            HookMsg::Pointer(p) if p.phase == "hover" => {
                                latest_hover = Some(p);
                            }
                            HookMsg::Pointer(p) => {
                                if let Some(mv) = latest_move.take() {
                                    let _ = app.emit("wallpaper-pointer", mv);
                                }
                                let _ = app.emit("wallpaper-pointer", p);
                            }
                            HookMsg::Wheel(w) => {
                                let _ = app.emit("wallpaper-wheel", w);
                            }
                            HookMsg::NotchPeek => {
                                let _ = app.emit_to("main", "request-notch-hub", true);
                            }
                        }
                    }
                    if let Some(mv) = latest_move {
                        let _ = app.emit("wallpaper-pointer", mv);
                    } else if let Some(hv) = latest_hover {
                        let _ = app.emit("wallpaper-pointer", hv);
                    }
                }
            })
            .ok();

        std::thread::Builder::new()
            .name("pegboard-mouse-hook".into())
            .spawn(move || unsafe {
                let hook = SetWindowsHookExW(WH_MOUSE_LL, Some(low_level_mouse_proc), null_mut(), 0);
                if hook.is_null() {
                    eprintln!("[Pegboard] Gagal memasang WH_MOUSE_LL mouse hook");
                    return;
                }
                println!("[Pegboard] WH_MOUSE_LL mouse hook aktif (click, drag, wheel)");

                let mut msg: MSG = std::mem::zeroed();
                while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }

                UnhookWindowsHookEx(hook);
            })
            .ok();
    }

    pub fn set_hook_enabled(enabled: bool) {
        if let Some(state) = SHARED.get() {
            state.enabled.store(enabled, Ordering::Relaxed);
            if !enabled {
                state.capturing.store(false, Ordering::Relaxed);
            }
        }
    }

    pub fn set_living_notch_enabled(enabled: bool) {
        if let Some(state) = SHARED.get() {
            state.living_notch.store(enabled, Ordering::Relaxed);
        }
    }

    pub fn update_interactive_rects(new_rects: Vec<InteractiveRect>) {
        if let Some(state) = SHARED.get() {
            if let Ok(mut guard) = state.rects.write() {
                *guard = new_rects;
            }
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::InteractiveRect;
    use tauri::AppHandle;

    pub fn start_mouse_hook(_app: AppHandle) {}
    pub fn set_hook_enabled(_enabled: bool) {}
    pub fn set_living_notch_enabled(_enabled: bool) {}
    pub fn update_interactive_rects(_new_rects: Vec<InteractiveRect>) {}
}

pub use imp::{
    set_hook_enabled, set_living_notch_enabled, start_mouse_hook, update_interactive_rects,
};
