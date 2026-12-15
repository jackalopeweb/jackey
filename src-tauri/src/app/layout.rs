use super::state::{AppState, SUPPORTED_LOCALES};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_store::StoreExt;

#[derive(Clone, Serialize, Deserialize)]
pub struct Options {
    #[serde(default)]
    pub enabled: bool,
    pub mode: String,
    pub first: String,
    pub second: String,
    pub shortcut: Vec<String>,
    pub exceptions: String,
}

impl Default for Options {
    fn default() -> Self {
        Self {
            enabled: false,
            mode: "manual".into(),
            first: "en-US".into(),
            second: "ru-RU".into(),
            shortcut: vec!["ControlLeft".into(), "Alt".into()],
            exceptions: "лол, кек, тд, тп, lol, kek".into(),
        }
    }
}

impl Options {
    pub fn load(app: &AppHandle) -> Self {
        app.store("store.json")
            .ok()
            .and_then(|s| s.get("layout_options"))
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default()
    }

    fn excluded(&self, word: &str) -> bool {
        let lower = word.to_lowercase();
        self.exceptions
            .split(|c: char| c == ',' || c == ';' || c.is_whitespace())
            .any(|s| !s.is_empty() && s.to_lowercase().starts_with(&lower))
    }
}

#[tauri::command]
pub fn layout_options(state: tauri::State<'_, Mutex<AppState>>) -> Options {
    state.lock().unwrap().layout.clone()
}

#[tauri::command]
pub fn configure_layout(app: AppHandle, options: Options) -> Result<(), String> {
    if !matches!(options.mode.as_str(), "manual" | "auto")
        || !SUPPORTED_LOCALES.contains(&options.first.as_str())
        || !SUPPORTED_LOCALES.contains(&options.second.as_str())
        || options.first == options.second
        || options.shortcut.len() < 2
        || options.shortcut.len() > 5
        || !options.shortcut.iter().any(|k| modifier(k))
        || options.exceptions.len() > 8000
    {
        return Err("Invalid layout options".into());
    }
    let state = app.state::<Mutex<AppState>>();
    if options.enabled
        && options.mode == "manual"
        && same_keys(&state.lock().unwrap().toggle_shortcut, &options.shortcut)
    {
        return Err("Shortcut conflict".into());
    }
    let store = app.store("store.json").map_err(|e| e.to_string())?;
    store.set("layout_options", serde_json::json!(&options));
    store.save().map_err(|e| e.to_string())?;
    state.lock().unwrap().layout = options;
    Ok(())
}

pub fn modifier(k: &str) -> bool {
    matches!(
        k,
        "ControlLeft"
            | "ControlRight"
            | "Alt"
            | "ShiftLeft"
            | "ShiftRight"
            | "MetaLeft"
            | "MetaRight"
    )
}

pub fn same_keys(keys: &[String], shortcut: &[String]) -> bool {
    fn norm(k: &str) -> &str {
        match k {
            "ControlRight" => "ControlLeft",
            "ShiftRight" => "ShiftLeft",
            "MetaRight" => "MetaLeft",
            _ => k,
        }
    }
    keys.len() == shortcut.len()
        && shortcut
            .iter()
            .all(|s| keys.iter().any(|k| norm(k) == norm(s)))
}

// Corresponding physical positions, unshifted followed by shifted. Chinese input is
// handled at the phonetic stage only. Never infer keystrokes from Han characters.
fn rows(language: &str) -> (&'static str, &'static str) {
    match language {
        "ru-RU" => (
            "ё1234567890-=йцукенгшщзхъ\\фывапролджэячсмитьбю.",
            "Ё!\"№;%:?*()_+ЙЦУКЕНГШЩЗХЪ/ФЫВАПРОЛДЖЭЯЧСМИТЬБЮ,",
        ),
        "fr-FR" => (
            "²&é\"'(-è_çà)=azertyuiop^$*qsdfghjklmùwxcvbn,;:!",
            "²1234567890°+AZERTYUIOP¨£µQSDFGHJKLM%WXCVBN?./§",
        ),
        "es-ES" => (
            "º1234567890'¡qwertyuiop`+çasdfghjklñ´zxcvbnm,.-",
            "ª!\"·$%&/()=?¿QWERTYUIOP^*ÇASDFGHJKLÑ¨ZXCVBNM;:_",
        ),
        "zh-TW" => (
            "`ㄅㄉˇˋㄓˊ˙ㄚㄞㄢㄦ=ㄆㄊㄍㄐㄔㄗㄧㄛㄟㄣ[]\\ㄇㄋㄎㄑㄕㄘㄨㄜㄠㄤ'ㄈㄌㄏㄒㄖㄙㄩㄝㄡㄥ",
            "~!@#$%^&*()_+QWERTYUIOP{}|ASDFGHJKL:\"ZXCVBNM<>?",
        ),
        _ => (
            "`1234567890-=qwertyuiop[]\\asdfghjkl;'zxcvbnm,./",
            "~!@#$%^&*()_+QWERTYUIOP{}|ASDFGHJKL:\"ZXCVBNM<>?",
        ),
    }
}

fn convert(text: &str, from: &str, to: &str) -> String {
    let (a, b) = rows(from);
    let (x, y) = rows(to);
    let map: std::collections::HashMap<_, _> = a
        .chars()
        .chain(b.chars())
        .zip(x.chars().chain(y.chars()))
        .collect();
    text.chars()
        .map(|c| map.get(&c).copied().unwrap_or(c))
        .collect()
}

fn direction<'a>(word: &str, options: &'a Options, current: &str) -> (&'a str, &'a str) {
    let (a, b) = (options.first.as_str(), options.second.as_str());
    let score = |lang: &str| {
        let (lo, hi) = rows(lang);
        word.chars()
            .filter(|c| c.is_alphabetic() && (lo.contains(*c) || hi.contains(*c)))
            .count()
    };
    if score(b) > score(a) || (score(a) == score(b) && current == b) {
        (b, a)
    } else {
        (a, b)
    }
}

#[cfg(target_os = "windows")]
pub mod win;

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn layout_pairs() {
        assert!(!Options::default().enabled);
        for lang in SUPPORTED_LOCALES {
            let (a, b) = rows(lang);
            assert_eq!(a.chars().count(), 47, "{lang}");
            assert_eq!(b.chars().count(), 47, "{lang}");
        }
        assert_eq!(convert("Ghbdtn vbh!", "en-US", "ru-RU"), "Привет мир!");
        assert_eq!(convert("руддщ", "ru-RU", "en-US"), "hello");
        assert_eq!(convert("azerty", "fr-FR", "en-US"), "qwerty");
        assert_eq!(convert("ñ", "es-ES", "en-US"), ";");
        assert_eq!(convert("中文", "zh-CN", "ru-RU"), "中文");
        assert_eq!(convert("1q", "en-US", "zh-TW"), "ㄅㄆ");
        assert!(Options::default().excluded("ЛОЛ"));
    }
}
