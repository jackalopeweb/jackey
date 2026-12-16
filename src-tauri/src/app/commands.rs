use std::sync::Mutex;

use tauri::Manager;
#[cfg(not(windows))]
use tauri::{PhysicalPosition, PhysicalSize};

use crate::app::state::AppState;

#[tauri::command]
pub fn listening(state: tauri::State<'_, Mutex<AppState>>) -> bool {
    state.lock().unwrap().listening
}

#[tauri::command]
pub fn toggle_listening(app: tauri::AppHandle, state: tauri::State<'_, Mutex<AppState>>) -> bool {
    let mut state = state.lock().unwrap();
    if let Some(items) = state.tray_menu_items.clone() {
        state.toggle_listener(&app, &items.toggle);
    }
    state.listening
}

#[tauri::command]
pub fn log(message: String) {
    println!("[LOG] {}", message);
}

#[tauri::command]
pub fn set_toggle_shortcut(app: tauri::AppHandle, shortcut: Vec<String>) {
    let state = app.state::<Mutex<AppState>>();
    let mut app_state = state.lock().unwrap();
    app_state.toggle_shortcut = shortcut;
}

#[tauri::command]
pub fn set_locale(app: tauri::AppHandle, locale: String) -> Result<(), String> {
    let state = app.state::<Mutex<AppState>>();
    let mut app_state = state
        .lock()
        .map_err(|error| format!("Failed to access app state: {error}"))?;
    app_state.set_locale(&app, &locale)
}

#[tauri::command]
pub fn set_main_window_monitor(app: tauri::AppHandle, monitor_name: String) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let monitor = match monitor_name.as_str() {
        "@active" | "@cursor" => {
            let mut point = app.cursor_position().ok().map(|p| (p.x, p.y));
            #[cfg(windows)]
            if monitor_name == "@active" {
                use windows::Win32::{
                    Graphics::Gdi::*, UI::WindowsAndMessaging::GetForegroundWindow,
                };
                unsafe {
                    let mut info = MONITORINFO {
                        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                        ..Default::default()
                    };
                    if GetMonitorInfoW(
                        MonitorFromWindow(GetForegroundWindow(), MONITOR_DEFAULTTONULL),
                        &mut info,
                    )
                    .as_bool()
                    {
                        let r = info.rcMonitor;
                        point = Some((
                            (r.left + r.right) as f64 / 2.,
                            (r.top + r.bottom) as f64 / 2.,
                        ));
                    }
                }
            }
            point.and_then(|(x, y)| app.monitor_from_point(x, y).ok().flatten())
        }
        name => window
            .available_monitors()
            .unwrap_or_default()
            .into_iter()
            .find(|m| m.name().is_some_and(|n| n == name)),
    };
    let Some(monitor) = monitor.or_else(|| window.primary_monitor().ok().flatten()) else {
        return;
    };
    let p = *monitor.position();
    let size = *monitor.size();
    let state = app.state::<Mutex<AppState>>();
    {
        let st = state.lock().unwrap();
        if st.monitor_name.as_ref() == monitor.name()
            && st.monitor_position == (p.x, p.y)
            && st.monitor_size == (size.width, size.height)
            && st.monitor_scale == monitor.scale_factor()
            && st.monitor_name.is_some()
        {
            return;
        }
    }
    // Never hold the input listener's lock during a window operation.
    #[cfg(windows)]
    {
        use windows::Win32::{
            Foundation::HWND,
            UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOZORDER},
        };
        let Ok(handle) = window.hwnd() else { return };
        if !unsafe {
            SetWindowPos(
                HWND(handle.0 as isize),
                HWND(0),
                p.x,
                p.y,
                size.width as i32,
                size.height as i32,
                SWP_NOACTIVATE | SWP_NOZORDER,
            )
        }
        .as_bool()
        {
            return;
        }
    }
    #[cfg(not(windows))]
    if window
        .set_position(PhysicalPosition { x: p.x, y: p.y })
        .is_err()
        || window
            .set_size(PhysicalSize {
                width: size.width,
                height: size.height,
            })
            .is_err()
    {
        return;
    }
    let mut st = state.lock().unwrap();
    st.monitor_name = monitor.name().cloned();
    st.monitor_position = (p.x, p.y);
    st.monitor_size = (size.width, size.height);
    st.monitor_scale = monitor.scale_factor();
}

// Sample only the brightness at the edges of visible text. No image is stored.
#[tauri::command]
pub fn light_backgrounds(window: tauri::WebviewWindow, points: Vec<(i32, i32)>) -> Vec<bool> {
    #[cfg(target_os = "windows")]
    if window.label() == "main" && !points.is_empty() {
        use windows::Win32::{
            Foundation::HWND,
            Graphics::Gdi::{GetDC, GetPixel, ReleaseDC},
        };
        let Ok(origin) = window.inner_position() else {
            return vec![];
        };
        let scale = window.scale_factor().unwrap_or(1.);
        unsafe {
            let dc = GetDC(HWND(0));
            if dc.0 == 0 {
                return vec![];
            }
            let result = points
                .iter()
                .take(80)
                .map(|&(x, y)| {
                    let x = origin.x + (x as f64 * scale) as i32;
                    let y = origin.y + (y as f64 * scale) as i32;
                    [-8, 0, 8]
                        .iter()
                        .filter(|&&dx| {
                            let c = GetPixel(dc, x + dx, y).0;
                            (c & 255) * 299 + ((c >> 8) & 255) * 587 + ((c >> 16) & 255) * 114
                                > 132000
                        })
                        .count()
                        >= 2
                })
                .collect();
            ReleaseDC(HWND(0), dc);
            return result;
        }
    }
    vec![]
}

#[tauri::command]
pub fn set_lens_enabled(enabled: bool) {
    #[cfg(windows)]
    super::lens::ENABLED.store(enabled, std::sync::atomic::Ordering::Relaxed);
}
