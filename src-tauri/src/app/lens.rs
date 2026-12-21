use std::{
    sync::mpsc::{channel, RecvTimeoutError, Sender},
    time::Duration,
};
use windows::{
    core::w,
    Win32::{
        Foundation::{HWND, POINT, RECT},
        Graphics::Gdi::*,
        UI::{Magnification::*, WindowsAndMessaging::*},
    },
};

const SIZE: i32 = 264;
fn axis(pos: i32, lo: i32, hi: i32, size: i32) -> i32 {
    (pos - size / 2).clamp(lo, (hi - size).max(lo))
}

pub fn worker() -> Sender<bool> {
    let (tx, rx) = channel::<bool>();
    std::thread::spawn(move || {
        while let Ok(show) = rx.recv() {
            if !show {
                continue;
            }
            // Keep every native resource on this thread, and only while in use.
            unsafe {
                if !MagInitialize().as_bool() {
                    continue;
                }
                let host = CreateWindowExW(
                    WS_EX_LAYERED
                        | WS_EX_TRANSPARENT
                        | WS_EX_NOACTIVATE
                        | WS_EX_TOOLWINDOW
                        | WS_EX_TOPMOST,
                    w!("STATIC"),
                    None,
                    WS_POPUP,
                    0,
                    0,
                    SIZE,
                    SIZE,
                    None,
                    None,
                    None,
                    None,
                );
                if host.0 != 0 {
                    SetLayeredWindowAttributes(
                        host,
                        windows::Win32::Foundation::COLORREF(0),
                        255,
                        LWA_ALPHA,
                    );
                    let mag = CreateWindowExW(
                        WINDOW_EX_STYLE(0),
                        WC_MAGNIFIER,
                        None,
                        WS_CHILD | WS_VISIBLE,
                        0,
                        0,
                        SIZE,
                        SIZE,
                        host,
                        None,
                        None,
                        None,
                    );
                    let mut transform = MAGTRANSFORM {
                        v: [2., 0., 0., 0., 2., 0., 0., 0., 1.],
                    };
                    let mut exclude = host;
                    if mag.0 != 0
                        && MagSetWindowTransform(mag, &mut transform).as_bool()
                        && MagSetWindowFilterList(mag, MW_FILTERMODE_EXCLUDE, 1, &mut exclude)
                            .as_bool()
                    {
                        let region = CreateRoundRectRgn(0, 0, SIZE + 1, SIZE + 1, SIZE, SIZE);
                        if SetWindowRgn(host, region, false) == 0 {
                            DeleteObject(region);
                        }
                        let mut follow = None;
                        while ENABLED.load(Relaxed)
                            && windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(0x11)
                                < 0
                            && position(host, mag, &mut follow)
                        {
                            let mut message = MSG::default();
                            while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                                TranslateMessage(&message);
                                DispatchMessageW(&message);
                            }
                            if !matches!(
                                rx.recv_timeout(Duration::from_millis(16)),
                                Err(RecvTimeoutError::Timeout) | Ok(true)
                            ) {
                                break;
                            }
                        }
                    }
                    DestroyWindow(host);
                }
                MagUninitialize();
            }
        }
    });
    tx
}
unsafe fn position(host: HWND, mag: HWND, follow: &mut Option<(f64, f64, Instant)>) -> bool {
    let mut p = POINT::default();
    if !GetCursorPos(&mut p).as_bool() {
        return false;
    }
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if !GetMonitorInfoW(MonitorFromPoint(p, MONITOR_DEFAULTTONEAREST), &mut info).as_bool() {
        return false;
    }
    let r = info.rcMonitor;
    let now = Instant::now();
    let (x, y, t) = follow.unwrap_or((p.x as f64, p.y as f64, now));
    let lag = (-now.duration_since(t).as_secs_f64() / 0.075).exp();
    let ease = |v: f64, k: i32| k as f64 + ((v - k as f64) * lag).clamp(-64., 64.);
    let (x, y) = (ease(x, p.x), ease(y, p.y));
    *follow = Some((x, y, now));
    let x = axis(x.round() as i32, r.left, r.right, SIZE);
    let y = axis(y.round() as i32, r.top, r.bottom, SIZE);
    // Keep the magnified content over its true hit point, including near screen edges.
    let left = x + (p.x - x) / 2;
    let top = y + (p.y - y) / 2;
    if !MagSetWindowSource(
        mag,
        RECT {
            left,
            top,
            right: left + SIZE / 2,
            bottom: top + SIZE / 2,
        },
    )
    .as_bool()
    {
        return false;
    }
    SetWindowPos(
        host,
        HWND_TOPMOST,
        x,
        y,
        SIZE,
        SIZE,
        SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOSIZE,
    );
    InvalidateRect(mag, None, false);
    true
}
#[test]
fn negative_monitor_coordinates() {
    assert_eq!(axis(-1, -1920, 0, 264), -264);
    assert_eq!(axis(-1920, -1920, 0, 264), -1920);
    assert_eq!(axis(900, 0, 1920, 264), 768);
}

use std::{
    sync::atomic::{AtomicBool, Ordering::Relaxed},
    time::Instant,
};
pub static ENABLED: AtomicBool = AtomicBool::new(false);
#[derive(Default)]
pub struct Gesture {
    first: Option<Instant>,
    held: bool,
    active: bool,
}
impl Gesture {
    pub fn cancel(&mut self) {
        self.first = None;
    }
    pub fn press(&mut self, key: &str, alone: bool, tx: &Sender<bool>) {
        if !ENABLED.load(Relaxed) || !alone || !matches!(key, "ControlLeft" | "ControlRight") {
            self.cancel();
            if self.active {
                let _ = tx.send(false);
                self.active = false;
            }
            return;
        }
        self.held = true;
        if self
            .first
            .take()
            .is_some_and(|t| t.elapsed() < Duration::from_millis(450))
        {
            self.active = true;
            let _ = tx.send(true);
        } else {
            self.first = Some(Instant::now());
        }
    }
    pub fn release(&mut self, key: &str, tx: &Sender<bool>) {
        if self.held && matches!(key, "ControlLeft" | "ControlRight") {
            self.held = false;
            if self.first.is_some() {
                self.first = Some(Instant::now());
            }
            if self.active {
                self.active = false;
                let _ = tx.send(false);
            }
        }
    }
}
#[test]
fn double_ctrl() {
    ENABLED.store(true, Relaxed);
    let (tx, rx) = channel();
    let mut g = Gesture::default();
    for _ in 0..2 {
        g.press("ControlLeft", true, &tx);
        g.release("ControlLeft", &tx);
    }
    assert_eq!(rx.try_iter().collect::<Vec<_>>(), vec![true, false]);
    g.press("ControlLeft", true, &tx);
    g.press("KeyC", false, &tx);
    g.release("ControlLeft", &tx);
    g.press("ControlLeft", true, &tx);
    assert!(rx.try_recv().is_err());
    ENABLED.store(false, Relaxed);
}
