use crate::{
    rdev::{Event, ListenError},
    windows::common::{convert, get_scan_code, set_key_hook, set_mouse_hook, HookError},
};
use std::{os::raw::c_int, ptr::null_mut, time::SystemTime};
use winapi::{
    shared::{
        basetsd::ULONG_PTR,
        minwindef::{LPARAM, LRESULT, WPARAM},
    },
    um::winuser::{CallNextHookEx, HC_ACTION, PKBDLLHOOKSTRUCT, PMOUSEHOOKSTRUCT},
};

use crate::windows::common::{KEYBOARD_HOOK, MOUSE_HOOK};
use std::{
    cell::RefCell,
    sync::atomic::{AtomicU32, Ordering},
};
use winapi::{
    shared::windef::{HWINEVENTHOOK, HWND},
    um::{processthreadsapi::GetCurrentThreadId, winuser::*},
};
thread_local! {static CALLBACK:RefCell<Option<Box<dyn FnMut(Event)>>> = RefCell::new(None);}
static THREAD: AtomicU32 = AtomicU32::new(0);
const REFRESH: u32 = WM_APP + 37;
pub fn refresh_listener() {
    let id = THREAD.load(Ordering::Acquire);
    if id != 0 {
        unsafe {
            PostThreadMessageW(id, REFRESH, 0, 0);
        }
    }
}
unsafe extern "system" fn desktop(
    _: HWINEVENTHOOK,
    _: u32,
    _: HWND,
    _: i32,
    _: i32,
    _: u32,
    _: u32,
) {
    refresh_listener();
}
unsafe fn detach() {
    if !KEYBOARD_HOOK.is_null() {
        UnhookWindowsHookEx(KEYBOARD_HOOK);
        KEYBOARD_HOOK = null_mut();
    }
    if !MOUSE_HOOK.is_null() {
        UnhookWindowsHookEx(MOUSE_HOOK);
        MOUSE_HOOK = null_mut();
    }
}
unsafe fn attach() -> Result<(), HookError> {
    set_key_hook(raw_callback_keyboard)?;
    if !crate::keyboard_only() {
        if let Err(e) = set_mouse_hook(raw_callback_mouse) {
            detach();
            return Err(e);
        }
    }
    Ok(())
}

impl From<HookError> for ListenError {
    fn from(error: HookError) -> Self {
        match error {
            HookError::Mouse(code) => ListenError::MouseHookError(code),
            HookError::Key(code) => ListenError::KeyHookError(code),
        }
    }
}

unsafe fn raw_callback(
    code: c_int,
    param: WPARAM,
    lpdata: LPARAM,
    f_get_extra_data: impl FnOnce(isize) -> ULONG_PTR,
) -> LRESULT {
    if code == HC_ACTION {
        let (opt, code) = convert(param, lpdata);
        if let Some(event_type) = opt {
            let event = Event {
                event_type,
                time: SystemTime::now(),
                unicode: None,
                platform_code: code as _,
                position_code: get_scan_code(lpdata),
                usb_hid: 0,
                extra_data: f_get_extra_data(lpdata),
            };
            CALLBACK.with(|slot| {
                if let Ok(mut cb) = slot.try_borrow_mut() {
                    if let Some(f) = cb.as_mut() {
                        f(event)
                    }
                }
            });
        }
    }
    CallNextHookEx(null_mut(), code, param, lpdata)
}

unsafe extern "system" fn raw_callback_mouse(code: i32, param: usize, lpdata: isize) -> isize {
    raw_callback(code, param, lpdata, |data: isize| unsafe {
        (*(data as PMOUSEHOOKSTRUCT)).dwExtraInfo
    })
}

unsafe extern "system" fn raw_callback_keyboard(code: i32, param: usize, lpdata: isize) -> isize {
    raw_callback(code, param, lpdata, |data: isize| unsafe {
        (*(data as PKBDLLHOOKSTRUCT)).dwExtraInfo
    })
}

pub fn listen<T>(callback: T) -> Result<(), ListenError>
where
    T: FnMut(Event) + 'static,
{
    listen_with_reset(callback, || {})
}
pub fn listen_with_reset<T: FnMut(Event) + 'static>(
    callback: T,
    mut reset: impl FnMut(),
) -> Result<(), ListenError> {
    unsafe {
        let mut msg: MSG = std::mem::zeroed();
        PeekMessageW(&mut msg, null_mut(), 0, 0, PM_NOREMOVE);
        CALLBACK.with(|slot| *slot.borrow_mut() = Some(Box::new(callback)));
        THREAD.store(GetCurrentThreadId(), Ordering::Release);
        let desktop_hook = SetWinEventHook(
            EVENT_SYSTEM_DESKTOPSWITCH,
            EVENT_SYSTEM_DESKTOPSWITCH,
            null_mut(),
            Some(desktop),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        let mut retry = 0;
        if attach().is_err() {
            retry = SetTimer(null_mut(), 0, 1000, None);
        }
        loop {
            let status = GetMessageW(&mut msg, null_mut(), 0, 0);
            if status <= 0 {
                break;
            }
            if msg.message == REFRESH
                || (retry != 0 && msg.message == WM_TIMER && msg.wParam == retry)
            {
                if retry != 0 {
                    KillTimer(null_mut(), retry);
                    retry = 0;
                }
                detach();
                reset();
                if attach().is_err() {
                    retry = SetTimer(null_mut(), 0, 1000, None);
                }
            } else {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
        THREAD.store(0, Ordering::Release);
        if retry != 0 {
            KillTimer(null_mut(), retry);
        }
        if !desktop_hook.is_null() {
            UnhookWinEvent(desktop_hook);
        }
        detach();
        CALLBACK.with(|slot| *slot.borrow_mut() = None);
    }
    Ok(())
}
