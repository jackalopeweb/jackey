use serde::Deserialize;
use tauri::{image::Image, include_image, menu::MenuItem, Emitter, Manager, Wry};
use tauri_plugin_store::StoreExt;

pub const SUPPORTED_LOCALES: [&str; 6] = ["en-US", "ru-RU", "zh-CN", "zh-TW", "fr-FR", "es-ES"];

#[derive(Clone)]
pub struct TrayMenuItems {
    pub toggle: MenuItem<Wry>,
    pub settings: MenuItem<Wry>,
    pub quit: MenuItem<Wry>,
}

#[derive(Default)]
pub struct AppState {
    pub listening: bool,
    pub layout: super::layout::Options,
    pub counter: super::totals::InputCounter,
    #[cfg(windows)]
    pub physical: std::collections::HashMap<String, (i32, std::time::Instant)>,
    pub pressed_keys: Vec<String>,
    pub toggle_shortcut: Vec<String>,
    pub locale: String,
    pub tray_menu_items: Option<TrayMenuItems>,

    pub monitor_name: Option<String>,
    pub monitor_size: (u32, u32),
    pub monitor_scale: f64,
    pub monitor_position: (i32, i32),
}

impl AppState {
    pub fn new(app: &tauri::AppHandle) -> Self {
        let mut toggle_shortcut = vec!["ShiftLeft".to_string(), "F10".to_string()];
        let mut locale = system_locale().unwrap_or_else(|| "en-US".to_string());

        // load saved config from store
        if let Ok(store) = app.store("store.json") {
            // Import preferences once, without touching the old application's profile.
            if let Ok(dir) = app.path().app_data_dir() {
                if !dir.join("store.json").exists() && store.is_empty() {
                    let legacy = dir
                        .parent()
                        .and_then(|path| std::fs::read(path.join("org.keyviz/store.json")).ok())
                        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok());
                    if let Some(data) = legacy {
                        for key in ["language", "key_style_store", "key_event_store"] {
                            if let Some(value) = data.get(key).and_then(|v| v.as_str()) {
                                store.set(key, value);
                            }
                        }
                        if let Err(err) = store.save() {
                            eprintln!("Failed to import preferences: {err}");
                        }
                    }
                }
            }
            if let Some(saved_locale) = store
                .get("language")
                .and_then(|value| value.as_str().map(str::to_owned))
            {
                locale = if SUPPORTED_LOCALES.contains(&saved_locale.as_str()) {
                    saved_locale
                } else {
                    "en-US".to_string()
                };
            }

            if let Some(value) = store.get("key_event_store") {
                // the value comes in as a String: "{\"state\": ...}"
                if let Some(json_str) = value.as_str() {
                    // parse the inner string
                    match serde_json::from_str::<KeyEventStore>(json_str) {
                        Ok(parsed) => {
                            toggle_shortcut = parsed.state.toggle_shortcut;
                        }
                        Err(e) => eprintln!("Failed to parse inner config JSON: {}", e),
                    }
                }
            }
        }

        Self {
            listening: true,
            layout: super::layout::Options::load(app),
            counter: super::totals::InputCounter::load(app),
            #[cfg(windows)]
            physical: Default::default(),
            pressed_keys: vec![],
            toggle_shortcut,
            locale,
            tray_menu_items: None,
            monitor_name: None,
            monitor_size: (0, 0),
            monitor_scale: 1.0,
            monitor_position: (0, 0),
        }
    }

    pub fn set_locale(&mut self, app: &tauri::AppHandle, locale: &str) -> Result<(), String> {
        if !SUPPORTED_LOCALES.contains(&locale) {
            return Err(format!("Unsupported locale: {locale}"));
        }

        let store = app
            .store("store.json")
            .map_err(|error| format!("Failed to load settings store: {error}"))?;
        store.set("language", locale);
        store
            .save()
            .map_err(|error| format!("Failed to save language preference: {error}"))?;

        self.locale = locale.to_string();
        if let Some(items) = &self.tray_menu_items {
            let labels = tray_labels(locale);
            items
                .toggle
                .set_text(if self.listening {
                    labels.stop
                } else {
                    labels.start
                })
                .map_err(|error| format!("Failed to update tray toggle label: {error}"))?;
            items
                .settings
                .set_text(labels.settings)
                .map_err(|error| format!("Failed to update tray settings label: {error}"))?;
            items
                .quit
                .set_text(labels.quit)
                .map_err(|error| format!("Failed to update tray quit label: {error}"))?;
        }

        Ok(())
    }

    pub fn toggle_listener(&mut self, app: &tauri::AppHandle, toggle: &tauri::menu::MenuItem<Wry>) {
        self.counter.cancel();
        self.listening = !self.listening;
        let labels = tray_labels(&self.locale);

        let enabled = self.listening;
        #[cfg(windows)]
        if enabled {
            rdev::refresh_listener();
        }
        let toggle = toggle.clone();
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            let _ = toggle.set_text(if enabled { labels.stop } else { labels.start });
            if let Some(tray) = handle.tray_by_id("jackey-tray") {
                let image = if enabled {
                    include_image!("icons/tray.png")
                } else {
                    include_image!("icons/tray-disabled.png")
                };
                let _ = tray.set_icon(Some(Image::from(image)));
            }
        });
        let _ = app.emit("listening-toggle", self.listening);
    }
}

fn system_locale() -> Option<String> {
    let locale = tauri_plugin_os::locale()?;
    let language = locale
        .split(|character| character == '-' || character == '_')
        .next()?;

    SUPPORTED_LOCALES
        .iter()
        .find(|supported| {
            supported
                .split('-')
                .next()
                .map(|supported_language| supported_language.eq_ignore_ascii_case(language))
                .unwrap_or(false)
        })
        .map(|supported| (*supported).to_string())
}

pub struct TrayLabels {
    pub start: &'static str,
    pub stop: &'static str,
    pub settings: &'static str,
    pub quit: &'static str,
}

pub fn tray_labels(locale: &str) -> TrayLabels {
    match locale {
        "ru-RU" => TrayLabels {
            start: "Показать нажатия",
            stop: "Скрыть нажатия",
            settings: "Настройки",
            quit: "Выйти",
        },
        "zh-CN" => TrayLabels {
            start: "开始",
            stop: "停止",
            settings: "设置",
            quit: "退出",
        },
        "fr-FR" => TrayLabels {
            start: "Démarrer",
            stop: "Arrêter",
            settings: "Paramètres",
            quit: "Quitter",
        },
        "es-ES" => TrayLabels {
            start: "Iniciar",
            stop: "Detener",
            settings: "Configuración",
            quit: "Salir",
        },
        _ => TrayLabels {
            start: "Start",
            stop: "Stop",
            settings: "Settings",
            quit: "Quit",
        },
    }
}

#[derive(Debug, Deserialize)]
struct KeyEventStore {
    pub state: KeyEventState,
    // pub version: u32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct KeyEventState {
    // pub drag_threshold: u32,
    // pub filter_hotkeys: bool,
    // pub ignore_modifiers: Vec<String>,
    // pub show_event_history: bool,
    // pub max_history: u32,
    // pub linger_duration_ms: u32,
    // pub show_mouse_events: bool,
    pub toggle_shortcut: Vec<String>,
}
