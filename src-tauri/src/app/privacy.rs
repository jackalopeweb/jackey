use super::event::InputEvent;
use super::state::AppState;
use std::{collections::HashSet, sync::Mutex};
use std::{
    sync::mpsc::{sync_channel, RecvTimeoutError, SyncSender},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::{
    System::Com::*,
    UI::{Accessibility::*, WindowsAndMessaging::GetForegroundWindow},
};

struct Pending {
    name: &'static str,
    event: InputEvent,
    window: isize,
    at: Instant,
}
pub struct Guard(SyncSender<Pending>);

fn visible(password: Option<bool>, same: bool, age: Duration) -> bool {
    password == Some(false) && same && age < Duration::from_millis(250)
}

impl Guard {
    pub fn send(&self, name: &'static str, event: InputEvent) {
        let _ = self.0.try_send(Pending {
            name,
            event,
            window: unsafe { GetForegroundWindow().0 },
            at: Instant::now(),
        });
    }
    pub fn start(app: AppHandle) -> Self {
        let (tx, rx) = sync_channel::<Pending>(32);
        std::thread::spawn(move || unsafe {
            if CoInitializeEx(None, COINIT_MULTITHREADED).is_err() {
                return;
            }
            if let Ok(ui) =
                CoCreateInstance::<_, IUIAutomation>(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
            {
                let mut shown = HashSet::<String>::new();
                let mut check = Instant::now();
                let mut cleared = true;
                let mut last = Instant::now();
                loop {
                    // Recover a missed key-up without polling any unrelated keys.
                    let tracking = {
                        let state = app.state::<Mutex<AppState>>();
                        let mut st = state.lock().unwrap();
                        if check.elapsed() >= Duration::from_millis(100) {
                            check = Instant::now();
                            let stale:Vec<_>=st.physical.iter().filter(|(_, (vk,at))|at.elapsed()>Duration::from_millis(100) && windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(*vk)>=0).map(|(name,_)|name.clone()).collect();
                            for name in stale {
                                st.physical.remove(&name);
                                st.pressed_keys.retain(|n| n != &name);
                                st.counter.release(&name);
                            }
                        }
                        !st.physical.is_empty() || !shown.is_empty()
                    };
                    let item = match rx.recv_timeout(if tracking {
                        Duration::from_millis(110)
                    } else if cleared || last.elapsed() > Duration::from_secs(10) {
                        Duration::from_secs(3600)
                    } else {
                        Duration::from_millis(160)
                    }) {
                        Ok(item) => Some(item),
                        Err(RecvTimeoutError::Timeout) if cleared => continue,
                        Err(RecvTimeoutError::Timeout) => None,
                        Err(RecvTimeoutError::Disconnected) => break,
                    };
                    let password = ui
                        .GetFocusedElement()
                        .and_then(|el| el.CurrentIsPassword())
                        .ok()
                        .map(|b| b.as_bool());
                    if let Some(key) = item {
                        if super::smart::allowed()
                            && !super::smart::drawing()
                            && visible(
                                password,
                                key.window == GetForegroundWindow().0,
                                key.at.elapsed(),
                            )
                        {
                            if let InputEvent::KeyEvent { name, pressed, .. } = &key.event {
                                if *pressed {
                                    shown.insert(name.clone());
                                } else {
                                    shown.remove(name);
                                }
                            }
                            let _ = app.emit_to("main", key.name, key.event);
                            last = Instant::now();
                            cleared = false;
                            continue;
                        }
                    } else if password == Some(false) {
                        // Only reconcile after the event queue drains. Never expose a hidden press.
                        let down = app
                            .state::<Mutex<AppState>>()
                            .lock()
                            .unwrap()
                            .pressed_keys
                            .clone();
                        shown.retain(|name| {
                            if down.contains(name) {
                                return true;
                            }
                            let _ = app.emit_to(
                                "main",
                                "input-event",
                                InputEvent::KeyEvent {
                                    name: name.clone(),
                                    pressed: false,
                                    label: None,
                                },
                            );
                            false
                        });
                        continue;
                    }
                    if !cleared {
                        let _ = app.emit_to("main", "privacy-clear", ());
                    }
                    shown.clear();
                    cleared = true;
                }
            }
            CoUninitialize();
        });
        Self(tx)
    }
}
#[test]
fn suppress_password_and_uncertain_input() {
    assert!(visible(Some(false), true, Duration::ZERO));
    assert!(!visible(Some(true), true, Duration::ZERO));
    assert!(!visible(None, true, Duration::ZERO));
    assert!(!visible(Some(false), false, Duration::ZERO));
    assert!(!visible(Some(false), true, Duration::from_secs(1)));
}
