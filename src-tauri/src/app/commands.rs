use std::sync::Mutex;

use tauri::{Manager, PhysicalPosition, PhysicalSize};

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
    let state = app.state::<Mutex<AppState>>();
    let mut app_state = state.lock().unwrap();

    if app_state.monitor_name == Some(monitor_name.clone()) {
        return;
    }

    if let Some(window) = app.get_webview_window("main") {
        let monitors = window.available_monitors().unwrap_or_default();
        let target_monitor = monitors.iter().find(|m| m.name() == Some(&monitor_name));

        if let Some(monitor) = target_monitor {
            let position = monitor.position();
            let size = monitor.size();
            let scale = monitor.scale_factor();

            // Update AppState
            app_state.monitor_name = Some(monitor_name.clone());
            app_state.monitor_scale = scale;
            app_state.monitor_position = (position.x, position.y);

            // Update window
            // a fullscreen window can't leave its monitor
            #[cfg(target_os = "windows")]
            window.set_fullscreen(false).unwrap_or(());
            window
                .set_position(PhysicalPosition {
                    x: position.x,
                    y: position.y,
                })
                .unwrap_or(());
            window
                .set_size(PhysicalSize {
                    width: size.width,
                    height: size.height,
                })
                .unwrap_or(());
            #[cfg(target_os = "windows")]
            window.set_fullscreen(true).unwrap_or(());
        }
    }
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
