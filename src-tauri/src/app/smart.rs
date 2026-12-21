use std::sync::{
    atomic::{AtomicBool, AtomicIsize, Ordering::SeqCst},
    Mutex, OnceLock,
};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use windows::{
    core::PWSTR,
    Win32::{
        Foundation::{CloseHandle, HWND},
        System::Threading::*,
        UI::{Input::KeyboardAndMouse::GetAsyncKeyState, WindowsAndMessaging::*},
    },
};

static POLICY: Mutex<(String, Vec<String>)> = Mutex::new((String::new(), Vec::new()));
static HANDLE: OnceLock<AppHandle> = OnceLock::new();
static FILTER: AtomicBool = AtomicBool::new(false);
static PERMITTED: AtomicIsize = AtomicIsize::new(0);
static ENABLED: AtomicBool = AtomicBool::new(false);
static ACTIVE: AtomicBool = AtomicBool::new(false);

fn executable(hwnd: HWND) -> Option<String> {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 2048];
        let mut len = buf.len() as u32;
        let ok =
            QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
        CloseHandle(h);
        if !ok.as_bool() {
            return None;
        }
        Some(
            String::from_utf16_lossy(&buf[..len as usize])
                .rsplit('\\')
                .next()?
                .to_lowercase(),
        )
    }
}
fn matches(mode: &str, apps: &[String], name: Option<String>) -> bool {
    mode == "off" || name.is_some_and(|n| apps.contains(&n) == (mode == "only"))
}
pub fn refresh() {
    if !FILTER.load(SeqCst) {
        return;
    }
    let hwnd = unsafe { GetForegroundWindow() };
    let p = POLICY.lock().unwrap();
    let show = matches(&p.0, &p.1, executable(hwnd));
    PERMITTED.store(if show { hwnd.0 } else { 0 }, SeqCst);
    if let Some(app) = HANDLE.get() {
        let _ = app.emit_to("main", "app-visibility", show);
    }
}
pub fn allowed() -> bool {
    if !FILTER.load(SeqCst) {
        return true;
    }
    let hwnd = unsafe { GetForegroundWindow() }.0;
    hwnd != 0 && hwnd == PERMITTED.load(SeqCst)
}
pub fn drawing() -> bool {
    ACTIVE.load(SeqCst)
}
#[tauri::command]
pub fn configure_smart(
    app: AppHandle,
    mode: String,
    apps: Vec<String>,
    presentation: bool,
) -> bool {
    HANDLE.get_or_init(|| app.clone());
    ENABLED.store(presentation, SeqCst);
    let filter = mode == "only" || mode == "except";
    *POLICY.lock().unwrap() = (mode, apps.into_iter().map(|n| n.to_lowercase()).collect());
    FILTER.store(filter, SeqCst);
    refresh();
    allowed()
}
#[derive(Default)]
pub struct Alt {
    tap: Option<Instant>,
    armed: bool,
}
impl Alt {
    pub fn cancel(&mut self) {
        self.tap = None;
        self.armed = false
    }
    pub fn release(&mut self, key: &str) {
        if key == "Alt" {
            if self.armed {
                self.tap = Some(Instant::now());
                self.armed = false
            }
            ACTIVE.store(false, SeqCst);
        }
    }
    pub fn press(&mut self, key: &str, alone: bool, app: &AppHandle) {
        if key != "Alt" || !alone || !ENABLED.load(SeqCst) || !allowed() {
            self.cancel();
            ACTIVE.store(false, SeqCst);
            return;
        }
        if !self
            .tap
            .take()
            .is_some_and(|t| t.elapsed() < Duration::from_millis(450))
        {
            self.armed = true;
            return;
        }
        self.armed = false;
        if ACTIVE.swap(true, SeqCst) {
            return;
        }
        let app = app.clone();
        std::thread::spawn(move || {
            static SESSION: Mutex<()> = Mutex::new(());
            let _guard = SESSION.lock().unwrap();
            let Some(window) = app.get_webview_window("main") else {
                ACTIVE.store(false, SeqCst);
                return;
            };
            super::commands::set_main_window_monitor(app.clone(), "@cursor".into());
            let start = Instant::now();
            if ACTIVE.load(SeqCst) && window.set_ignore_cursor_events(false).is_ok() {
                if let (Ok(p), Ok(origin)) = (app.cursor_position(), window.inner_position()) {
                    let _ = app.emit_to(
                        "main",
                        "presentation-origin",
                        (p.x - origin.x as f64, p.y - origin.y as f64),
                    );
                }
                let _ = app.emit_to("main", "presenting", true);
                while ACTIVE.load(SeqCst) && ENABLED.load(SeqCst) && allowed() {
                    std::thread::sleep(Duration::from_millis(16));
                    if start.elapsed() > Duration::from_millis(80)
                        && unsafe { GetAsyncKeyState(164) } >= 0
                    {
                        break;
                    }
                }
            }
            ACTIVE.store(false, SeqCst);
            let _ = window.set_ignore_cursor_events(true);
            let _ = app.emit_to("main", "presenting", false);
        });
    }
}
#[test]
fn filters() {
    let apps = vec!["demo.exe".to_string()];
    assert!(matches("off", &apps, None));
    assert!(!matches("only", &[], Some("demo.exe".into())));
    assert!(matches("only", &apps, Some("demo.exe".into())));
    assert!(!matches("except", &apps, Some("demo.exe".into())));
    assert!(matches("except", &apps, Some("other.exe".into())));
    assert!(!matches("only", &apps, None));
}
