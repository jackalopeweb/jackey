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
static ACTIVE: AtomicIsize = AtomicIsize::new(0);
static NEXT: AtomicIsize = AtomicIsize::new(1);
fn finish(active: &AtomicIsize, id: isize) {
    let _ = active.compare_exchange(id, 0, SeqCst, SeqCst);
}
#[test]
fn old_release_cannot_cancel_next_gesture() {
    let active = AtomicIsize::new(2);
    finish(&active, 1);
    assert_eq!(active.load(SeqCst), 2);
    finish(&active, 2);
    assert_eq!(active.load(SeqCst), 0);
}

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
    ACTIVE.load(SeqCst) != 0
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
            ACTIVE.store(0, SeqCst);
        }
    }
    pub fn press(&mut self, key: &str, alone: bool, app: &AppHandle) {
        if key != "Alt" || !alone || !ENABLED.load(SeqCst) || !allowed() {
            self.cancel();
            ACTIVE.store(0, SeqCst);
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
        let id = NEXT.fetch_add(1, SeqCst);
        ACTIVE.store(id, SeqCst);
        let app = app.clone();
        std::thread::spawn(move || {
            static SESSION: Mutex<()> = Mutex::new(());
            let _guard = SESSION.lock().unwrap();
            if ACTIVE.load(SeqCst) != id {
                return;
            }
            let Some(window) = app.get_webview_window("main") else {
                finish(&ACTIVE, id);
                return;
            };
            super::commands::set_main_window_monitor(app.clone(), "@cursor".into());
            let start = Instant::now();
            if ACTIVE.load(SeqCst) == id && window.set_ignore_cursor_events(false).is_ok() {
                let _ = app.emit_to("main", "presenting", true);
                while ACTIVE.load(SeqCst) == id && ENABLED.load(SeqCst) && allowed() {
                    std::thread::sleep(Duration::from_millis(5));
                    if start.elapsed() > Duration::from_millis(80)
                        && unsafe { GetAsyncKeyState(164) } >= 0
                    {
                        break;
                    }
                }
            }
            finish(&ACTIVE, id);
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

#[derive(serde::Serialize)]
pub struct Application {
    name: String,
    exe: String,
    running: bool,
}

fn installed_exe(name: &str, location: &str, icon: &str) -> Option<String> {
    // Some installers register their updater as the display icon.
    let folder = std::path::Path::new(location.trim_matches('"'));
    if folder.is_absolute()
        && location.as_bytes().get(1) == Some(&b':')
        && !name.contains(['\\', '/', ':'])
    {
        for stem in [name.to_owned(), name.replace(' ', "")] {
            let file = format!("{stem}.exe");
            if folder.join(&file).is_file() {
                return Some(file.to_lowercase());
            }
        }
    }
    let raw = icon
        .rsplit_once(',')
        .filter(|(_, n)| n.trim().parse::<i32>().is_ok())
        .map_or(icon, |(p, _)| p);
    let exe = std::path::Path::new(raw.trim().trim_matches('"'))
        .file_name()?
        .to_str()?
        .to_lowercase();
    (exe.ends_with(".exe")
        && !exe.starts_with("unins")
        && !matches!(
            exe.as_str(),
            "update.exe" | "updater.exe" | "setup.exe" | "msiexec.exe"
        ))
    .then_some(exe)
}

fn collect_apps() -> Vec<Application> {
    use std::collections::{BTreeMap, BTreeSet};
    use windows::Win32::Foundation::{BOOL, LPARAM};
    use windows_registry::{CURRENT_USER, LOCAL_MACHINE};
    unsafe extern "system" fn visit(hwnd: HWND, param: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd).as_bool() && GetWindow(hwnd, GW_OWNER).0 == 0 {
            if let Some(exe) = executable(hwnd) {
                (*(param.0 as *mut BTreeSet<String>)).insert(exe);
            }
        }
        BOOL(1)
    }
    let mut running = BTreeSet::<String>::new();
    unsafe {
        let _ = EnumWindows(Some(visit), LPARAM(&mut running as *mut _ as isize));
    }
    let mut apps = BTreeMap::<String, String>::new();
    for exe in &running {
        apps.insert(exe.clone(), String::new());
    }
    for root in [CURRENT_USER, LOCAL_MACHINE] {
        for prefix in [
            r"Software\Microsoft\Windows\CurrentVersion",
            r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion",
        ] {
            for kind in ["Uninstall", "App Paths"] {
                let Ok(base) = root.open(format!(r"{prefix}\{kind}")) else {
                    continue;
                };
                let Ok(keys) = base.keys() else { continue };
                for key in keys {
                    let Ok(entry) = base.open(&key) else { continue };
                    if kind == "App Paths" {
                        if let Ok(path) = entry.get_string("") {
                            if let Some(exe) = installed_exe("", "", &path) {
                                apps.entry(exe).or_default();
                            }
                        }
                        continue;
                    }
                    let Ok(name) = entry.get_string("DisplayName") else {
                        continue;
                    };
                    if name.trim().is_empty() {
                        continue;
                    }
                    if let Some(exe) = installed_exe(
                        &name,
                        &entry.get_string("InstallLocation").unwrap_or_default(),
                        &entry.get_string("DisplayIcon").unwrap_or_default(),
                    ) {
                        let label = apps.entry(exe).or_default();
                        if label.is_empty() || name.len() < label.len() {
                            *label = name
                        }
                    }
                }
            }
        }
    }
    apps.into_iter()
        .map(|(exe, name)| Application {
            running: running.contains(&exe),
            name: if name.is_empty() {
                exe.trim_end_matches(".exe").to_owned()
            } else {
                name
            },
            exe,
        })
        .collect()
}
#[tauri::command]
pub async fn application_list() -> Result<Vec<Application>, String> {
    tauri::async_runtime::spawn_blocking(collect_apps)
        .await
        .map_err(|e| e.to_string())
}
#[test]
fn application_catalog() {
    assert_eq!(
        installed_exe("", "", r#""C:\Apps\Test.exe",0"#).as_deref(),
        Some("test.exe")
    );
    assert!(installed_exe("", "", r"C:\Apps\Update.exe").is_none());
    let apps = collect_apps();
    assert!(apps
        .iter()
        .all(|a| a.exe.ends_with(".exe") && !a.exe.contains('\\')));
    println!(
        "{} apps, {} running",
        apps.len(),
        apps.iter().filter(|a| a.running).count()
    );
}
