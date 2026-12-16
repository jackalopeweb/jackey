use super::event::InputEvent;
use std::{
    sync::mpsc::{sync_channel, RecvTimeoutError, SyncSender},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter};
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
                let mut cleared = true;
                let mut last = Instant::now();
                loop {
                    let item = match rx.recv_timeout(
                        if cleared || last.elapsed() > Duration::from_secs(10) {
                            Duration::from_secs(3600)
                        } else {
                            Duration::from_millis(160)
                        },
                    ) {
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
                        if visible(
                            password,
                            key.window == GetForegroundWindow().0,
                            key.at.elapsed(),
                        ) {
                            let _ = app.emit_to("main", key.name, key.event);
                            last = Instant::now();
                            cleared = false;
                            continue;
                        }
                    } else if password == Some(false) {
                        continue;
                    }
                    if !cleared {
                        let _ = app.emit_to("main", "privacy-clear", ());
                    }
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
