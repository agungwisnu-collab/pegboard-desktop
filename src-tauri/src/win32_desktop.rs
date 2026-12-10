use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct TaskbarInsets {
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
    pub left: i32,
}

#[cfg(windows)]
mod imp {
    use super::TaskbarInsets;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::{null, null_mut};
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, RECT};
    use windows_sys::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE,
        DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, GetSystemMetrics, GetWindowLongPtrW,
        SendMessageTimeoutW, SetForegroundWindow, SetParent, SetWindowLongPtrW, SetWindowPos,
        ShowWindow, SystemParametersInfoW, GWL_EXSTYLE, GWL_STYLE, HWND_NOTOPMOST, HWND_TOP,
        HWND_TOPMOST, SMTO_NORMAL, SM_CXSCREEN, SM_CYSCREEN, SPI_GETWORKAREA, SWP_FRAMECHANGED,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_HIDE, SW_SHOW, WS_BORDER,
        WS_CAPTION, WS_CHILD, WS_DLGFRAME, WS_EX_APPWINDOW, WS_EX_CLIENTEDGE,
        WS_EX_DLGMODALFRAME, WS_EX_NOACTIVATE, WS_EX_STATICEDGE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
        WS_EX_WINDOWEDGE, WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU, WS_THICKFRAME,
        WS_VISIBLE,
    };

    unsafe fn disable_dwm_border(hwnd: HWND) {
        let corner_pref: u32 = DWMWCP_DONOTROUND as u32;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            (&corner_pref as *const u32) as *const _,
            std::mem::size_of::<u32>() as u32,
        );
        let no_border: u32 = DWMWA_COLOR_NONE;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR as u32,
            (&no_border as *const u32) as *const _,
            std::mem::size_of::<u32>() as u32,
        );
    }

    pub fn get_taskbar_insets() -> TaskbarInsets {
        unsafe {
            let sw = GetSystemMetrics(SM_CXSCREEN);
            let sh = GetSystemMetrics(SM_CYSCREEN);
            let mut work = RECT {
                left: 0,
                top: 0,
                right: sw,
                bottom: sh,
            };
            let ok = SystemParametersInfoW(
                SPI_GETWORKAREA,
                0,
                (&mut work as *mut RECT) as *mut _,
                0,
            );
            if ok == 0 {
                return TaskbarInsets {
                    top: 0,
                    right: 0,
                    bottom: 0,
                    left: 0,
                };
            }
            TaskbarInsets {
                top: work.top.max(0),
                left: work.left.max(0),
                right: (sw - work.right).max(0),
                bottom: (sh - work.bottom).max(0),
            }
        }
    }

    fn wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    struct EnumState {
        workerw: HWND,
        defview: HWND,
    }

    unsafe extern "system" fn enum_windows_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let state = &mut *(lparam as *mut EnumState);
        let defview_cls = wide("SHELLDLL_DefView");
        let defview = FindWindowExW(hwnd, null_mut(), defview_cls.as_ptr(), null());
        if !defview.is_null() {
            state.defview = defview;
            let workerw_cls = wide("WorkerW");
            let next_workerw = FindWindowExW(null_mut(), hwnd, workerw_cls.as_ptr(), null());
            if !next_workerw.is_null() {
                state.workerw = next_workerw;
            }
            return 0;
        }
        1
    }

    unsafe fn find_defview() -> Option<HWND> {
        let progman_cls = wide("Progman");
        let defview_cls = wide("SHELLDLL_DefView");
        let progman = FindWindowW(progman_cls.as_ptr(), null());
        if !progman.is_null() {
            let dv = FindWindowExW(progman, null_mut(), defview_cls.as_ptr(), null());
            if !dv.is_null() {
                return Some(dv);
            }
        }
        let mut state = EnumState {
            workerw: null_mut(),
            defview: null_mut(),
        };
        EnumWindows(Some(enum_windows_proc), (&mut state as *mut EnumState) as LPARAM);
        if !state.defview.is_null() {
            Some(state.defview)
        } else {
            None
        }
    }

    /// Menyembunyikan atau menampilkan ikon desktop Windows (SysListView32 di dalam SHELLDLL_DefView)
    /// tanpa mengubah pengaturan permanen Windows Explorer.
    pub fn set_desktop_icons_visible(visible: bool) -> Result<(), String> {
        unsafe {
            let defview = find_defview().ok_or_else(|| "SHELLDLL_DefView tidak ditemukan".to_string())?;
            let listview_cls = wide("SysListView32");
            let listview = FindWindowExW(defview, null_mut(), listview_cls.as_ptr(), null());
            if listview.is_null() {
                return Err("SysListView32 ikon desktop tidak ditemukan".into());
            }
            ShowWindow(listview, if visible { SW_SHOW } else { SW_HIDE });
            Ok(())
        }
    }

    /// Menemukan target WorkerW (mendukung Windows 11 24H2/26H2 RaisedDesktop dan Windows 10/11 klasik).
    unsafe fn find_desktop_target() -> Result<(HWND, Option<HWND>, &'static str), String> {
        let progman_cls = wide("Progman");
        let progman = FindWindowW(progman_cls.as_ptr(), null());
        if progman.is_null() {
            return Err("Progman tidak ditemukan".into());
        }

        let mut _result: usize = 0;
        SendMessageTimeoutW(
            progman,
            0x052C,
            0x0D,
            0x01,
            SMTO_NORMAL,
            1000,
            &mut _result,
        );

        let defview_cls = wide("SHELLDLL_DefView");
        let workerw_cls = wide("WorkerW");

        // Strategi 1: Windows 11 24H2 / 26H2 (SHELLDLL_DefView dan WorkerW berada sebagai child dari Progman)
        let defview_in_progman = FindWindowExW(progman, null_mut(), defview_cls.as_ptr(), null());
        if !defview_in_progman.is_null() {
            let child_workerw =
                FindWindowExW(progman, defview_in_progman, workerw_cls.as_ptr(), null());
            if !child_workerw.is_null() {
                return Ok((child_workerw, None, "Win11-24H2+ (Progman->WorkerW)"));
            }
            let any_child_workerw = FindWindowExW(progman, null_mut(), workerw_cls.as_ptr(), null());
            if !any_child_workerw.is_null() {
                return Ok((any_child_workerw, None, "Win11-24H2+ (Progman->WorkerW fallback)"));
            }
            return Ok((
                progman,
                Some(defview_in_progman),
                "Win11-24H2+ (Progman behind DefView)",
            ));
        }

        // Strategi 2: Windows 10 / Windows 11 <= 23H2
        let mut state = EnumState {
            workerw: null_mut(),
            defview: null_mut(),
        };
        EnumWindows(Some(enum_windows_proc), (&mut state as *mut EnumState) as LPARAM);
        if !state.workerw.is_null() {
            return Ok((state.workerw, None, "Classic (Top-level WorkerW)"));
        }

        Err("WorkerW tidak ditemukan (pastikan aplikasi dijalankan di desktop utama)".into())
    }

    pub fn screen_size() -> (i32, i32) {
        unsafe { (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN)) }
    }

    pub fn pin_to_desktop(hwnd_raw: isize) -> Result<String, String> {
        let hwnd = hwnd_raw as HWND;
        if hwnd.is_null() {
            return Err("HWND tidak valid".into());
        }

        unsafe {
            let (parent, insert_after, strategy) = find_desktop_target()?;
            let (w, h) = screen_size();

            SetWindowPos(
                hwnd,
                HWND_NOTOPMOST,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            );

            let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
            let clean_style = (style
                & !((WS_CAPTION
                    | WS_THICKFRAME
                    | WS_MINIMIZEBOX
                    | WS_MAXIMIZEBOX
                    | WS_SYSMENU
                    | WS_BORDER
                    | WS_DLGFRAME
                    | WS_POPUP) as isize))
                | ((WS_CHILD | WS_VISIBLE) as isize);
            SetWindowLongPtrW(hwnd, GWL_STYLE, clean_style);

            let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let clean_ex = (ex_style & !((WS_EX_APPWINDOW | WS_EX_TOPMOST) as isize))
                | ((WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) as isize);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, clean_ex);

            SetParent(hwnd, parent);

            let z_after = insert_after.unwrap_or(HWND_TOP);
            SetWindowPos(
                hwnd,
                z_after,
                0,
                0,
                w,
                h,
                SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );

            Ok(format!("Pinned via {strategy} ({w}x{h})"))
        }
    }

    pub fn show_overlay_window(hwnd_raw: isize) -> Result<(), String> {
        let hwnd = hwnd_raw as HWND;
        if hwnd.is_null() {
            return Err("HWND overlay tidak valid".into());
        }
        unsafe {
            let (w, h) = screen_size();
            let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let clean_ex = (ex_style
                & !((WS_EX_APPWINDOW
                    | WS_EX_NOACTIVATE
                    | WS_EX_WINDOWEDGE
                    | WS_EX_CLIENTEDGE
                    | WS_EX_DLGMODALFRAME
                    | WS_EX_STATICEDGE) as isize))
                | ((WS_EX_TOOLWINDOW | WS_EX_TOPMOST) as isize);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, clean_ex);

            SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                0,
                0,
                w,
                h,
                SWP_FRAMECHANGED | SWP_SHOWWINDOW,
            );
            disable_dwm_border(hwnd);
            SetForegroundWindow(hwnd);
        }
        Ok(())
    }

    pub fn hide_overlay_window(hwnd_raw: isize) -> Result<(), String> {
        let hwnd = hwnd_raw as HWND;
        if hwnd.is_null() {
            return Err("HWND overlay tidak valid".into());
        }
        unsafe {
            ShowWindow(hwnd, SW_HIDE);
        }
        Ok(())
    }
}

#[cfg(not(windows))]
mod imp {
    use super::TaskbarInsets;

    pub fn get_taskbar_insets() -> TaskbarInsets {
        TaskbarInsets {
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
        }
    }

    pub fn set_desktop_icons_visible(_visible: bool) -> Result<(), String> {
        Ok(())
    }

    pub fn pin_to_desktop(_hwnd_raw: isize) -> Result<String, String> {
        Err("Pin ke desktop hanya didukung di Windows".into())
    }

    pub fn show_overlay_window(_hwnd_raw: isize) -> Result<(), String> {
        Ok(())
    }

    pub fn hide_overlay_window(_hwnd_raw: isize) -> Result<(), String> {
        Ok(())
    }
}

pub use imp::{
    get_taskbar_insets, hide_overlay_window, pin_to_desktop, set_desktop_icons_visible,
    show_overlay_window,
};
