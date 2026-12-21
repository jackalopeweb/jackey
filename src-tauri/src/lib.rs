use std::sync::Mutex;

use tauri::{
    image::Image,
    include_image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager,
};

mod app;
mod update;
use app::commands::{
    listening, log, set_locale, set_main_window_monitor, set_toggle_shortcut, toggle_listening,
};
use app::event::start_listener;
use app::state::{tray_labels, AppState, TrayMenuItems};
use app::window::{config_window, show_settings};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .device_event_filter(tauri::DeviceEventFilter::Always)
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|arg| arg == "--autostart") {
                show_settings(app);
            }
        }))
        .plugin(tauri_plugin_prevent_default::init())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .arg("--autostart")
                .build(),
        )
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            #[cfg(windows)]
            app::startup::repair();
            // prepare window
            if let Some(window) = app.get_webview_window("main") {
                config_window(&window);
            }

            let app_handle = app.handle();
            let mut app_state = AppState::new(&app_handle);
            let labels = tray_labels(&app_state.locale);

            // tray actions
            let toggle_item = MenuItem::with_id(app, "toggle", labels.stop, true, None::<&str>)?;
            let settings_item =
                MenuItem::with_id(app, "settings", labels.settings, true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", labels.quit, true, None::<&str>)?;

            app_state.tray_menu_items = Some(TrayMenuItems {
                toggle: toggle_item.clone(),
                settings: settings_item.clone(),
                quit: quit_item.clone(),
            });
            app.manage(Mutex::new(app_state));

            let handle = app_handle.clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_secs(5));
                app::totals::flush(&handle);
            });

            // start global input listener
            start_listener(app_handle.clone(), toggle_item.clone());

            // setup tray menu
            let menu = Menu::with_items(app, &[&toggle_item, &settings_item, &quit_item])?;
            let _ = TrayIconBuilder::with_id("jackey-tray")
                .tooltip("jackey")
                .icon(Image::from(include_image!("icons/tray.png")))
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_settings(tray.app_handle());
                    }
                })
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "toggle" => {
                        let state = app.state::<Mutex<AppState>>();
                        let mut app_state = state.lock().unwrap();
                        app_state.toggle_listener(app, &toggle_item);
                    }
                    "settings" => show_settings(app),
                    "quit" => app.exit(0),
                    _ => println!("um... what?"),
                })
                .build(app)?;

            if !std::env::args_os().any(|arg| arg == "--autostart") {
                show_settings(app_handle);
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            #[cfg(target_os = "windows")]
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                app::window::stop_keeping_on_top();
            }
        })
        .invoke_handler(tauri::generate_handler![
            #[cfg(windows)]
            app::smart::configure_smart,
            #[cfg(windows)]
            app::smart::application_list,
            update::install_update,
            app::layout::layout_options,
            app::layout::configure_layout,
            app::commands::light_backgrounds,
            app::totals::input_totals,
            app::window::locate_cursor,
            log,
            listening,
            toggle_listening,
            set_locale,
            app::commands::set_lens_enabled,
            set_toggle_shortcut,
            set_main_window_monitor
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");
    #[cfg(target_os = "macos")]
    let app = {
        let mut app = app;
        app.set_activation_policy(tauri::ActivationPolicy::Accessory);
        app
    };

    app.run(|app, event| {
        if matches!(event, tauri::RunEvent::ExitRequested { .. }) {
            app::totals::flush(app);
        }
    });
}
