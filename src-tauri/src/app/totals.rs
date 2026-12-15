use super::state::AppState;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{Manager, State};
use tauri_plugin_store::StoreExt;

#[derive(Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct Totals {
    pub shortcuts: u64,
    pub clicks: u64,
}

#[derive(Default)]
pub struct InputCounter {
    pub totals: Totals,
    // Wait for release so Ctrl+Shift+S isn't also counted as Ctrl+Shift.
    pending_modifiers: bool,
}

fn modifier(key: &str) -> bool {
    matches!(
        key,
        "ControlLeft"
            | "ControlRight"
            | "Alt"
            | "AltGr"
            | "MetaLeft"
            | "MetaRight"
            | "ShiftLeft"
            | "ShiftRight"
            | "Function"
    )
}

impl InputCounter {
    pub fn load(app: &tauri::AppHandle) -> Self {
        let totals = app
            .store("usage.json")
            .ok()
            .and_then(|store| store.get("totals"))
            .and_then(|value| serde_json::from_value(value).ok())
            .unwrap_or_default();
        Self {
            totals,
            pending_modifiers: false,
        }
    }

    pub fn press(&mut self, held: &[String], key: &str) {
        let has_modifier = held.iter().any(|k| modifier(k));
        self.pending_modifiers = modifier(key) && has_modifier && held.iter().all(|k| modifier(k));
        let function_key = key
            .strip_prefix('F')
            .and_then(|s| s.parse::<u8>().ok())
            .is_some_and(|n| (1..=24).contains(&n));
        if !modifier(key) && (has_modifier || function_key) {
            self.totals.shortcuts += 1;
        }
    }

    pub fn release(&mut self, key: &str) {
        if self.pending_modifiers && modifier(key) {
            self.pending_modifiers = false;
            self.totals.shortcuts += 1;
        }
    }

    pub fn cancel(&mut self) {
        self.pending_modifiers = false;
    }
}

#[tauri::command]
pub fn input_totals(state: State<'_, Mutex<AppState>>) -> Totals {
    state.lock().unwrap().counter.totals
}

// Keep disk access off the input callback. Only aggregate values leave memory.
pub fn flush(app: &tauri::AppHandle) {
    let totals = input_totals(app.state());
    if let Ok(store) = app.store("usage.json") {
        let value = serde_json::json!(totals);
        if store.get("totals").as_ref() != Some(&value) {
            store.set("totals", value);
            if let Err(error) = store.save() {
                eprintln!("Cannot save totals: {error}");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn count_whole_shortcuts_once() {
        let mut c = InputCounter::default();
        c.press(&[], "KeyA");
        c.press(&[], "ShiftLeft");
        c.release("ShiftLeft");
        assert_eq!(c.totals.shortcuts, 0);
        let ctrl = String::from("ControlLeft");
        c.press(&[ctrl.clone()], "ShiftLeft");
        c.press(&[ctrl.clone(), "ShiftLeft".into()], "KeyS");
        c.release("ShiftLeft");
        assert_eq!(c.totals.shortcuts, 1);
        c.press(&[ctrl.clone()], "Slash");
        c.press(&[ctrl], "ShiftLeft");
        c.release("ControlLeft");
        c.release("ShiftLeft");
        c.press(&[], "F10");
        assert_eq!(c.totals.shortcuts, 4);
        assert_eq!(
            serde_json::json!(c.totals),
            serde_json::json!({"shortcuts":4,"clicks":0})
        );
    }
}
