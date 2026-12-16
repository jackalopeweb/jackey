use super::*;
use std::mem::ManuallyDrop;
use windows::{
    core::{w, BSTR, GUID, PCWSTR, PWSTR},
    Win32::{
        Foundation::CloseHandle,
        System::{Com::*, Ole::VariantClear, Threading::*},
    },
};

pub(super) unsafe fn matches_window(hwnd: HWND) -> bool {
    let mut pid = 0;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
        return false;
    };
    let mut buf = [0u16; 1024];
    let mut len = buf.len() as u32;
    let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
    CloseHandle(h);
    ok.as_bool()
        && String::from_utf16_lossy(&buf[..len as usize])
            .to_ascii_lowercase()
            .ends_with("\\coreldrw.exe")
}

// Each property result owns its BSTR or dispatch reference until VariantClear.
struct Value(VARIANT);
impl Drop for Value {
    fn drop(&mut self) {
        unsafe {
            let _ = VariantClear(&mut self.0);
        }
    }
}
unsafe fn id(o: &IDispatch, name: PCWSTR) -> Option<i32> {
    let mut i = 0;
    o.GetIDsOfNames(&GUID::zeroed(), &name, 1, 0x409, &mut i)
        .ok()?;
    Some(i)
}
unsafe fn get(o: &IDispatch, name: PCWSTR) -> Option<Value> {
    let mut v = Value(VARIANT::default());
    o.Invoke(
        id(o, name)?,
        &GUID::zeroed(),
        0x409,
        DISPATCH_PROPERTYGET,
        &DISPPARAMS::default(),
        Some(&mut v.0),
        None,
        None,
    )
    .ok()?;
    Some(v)
}
impl Value {
    unsafe fn object(&self) -> Option<IDispatch> {
        let v = &*self.0.Anonymous.Anonymous;
        if v.vt == VT_DISPATCH {
            (*v.Anonymous.pdispVal).clone()
        } else {
            None
        }
    }
    unsafe fn number(&self) -> Option<i32> {
        let v = &*self.0.Anonymous.Anonymous;
        match v.vt {
            VT_I4 => Some(v.Anonymous.lVal),
            VT_I2 => Some(v.Anonymous.iVal.into()),
            VT_BOOL => Some(v.Anonymous.boolVal.as_bool() as i32),
            _ => None,
        }
    }
    unsafe fn string(&self) -> Option<String> {
        let v = &*self.0.Anonymous.Anonymous;
        (v.vt == VT_BSTR).then(|| v.Anonymous.bstrVal.to_string())
    }
}
unsafe fn put(range: &IDispatch, text: &str) -> Option<()> {
    let mut arg = Value(VARIANT::default());
    let v = &mut *arg.0.Anonymous.Anonymous;
    v.vt = VT_BSTR;
    v.Anonymous.bstrVal = ManuallyDrop::new(BSTR::from(text));
    let mut named = -3;
    let args = DISPPARAMS {
        rgvarg: &mut arg.0,
        rgdispidNamedArgs: &mut named,
        cArgs: 1,
        cNamedArgs: 1,
    };
    range
        .Invoke(
            id(range, w!("Text"))?,
            &GUID::zeroed(),
            0x409,
            DISPATCH_PROPERTYPUT,
            &args,
            None,
            None,
            None,
        )
        .ok()
}
unsafe fn connect(hwnd: HWND) -> Option<IDispatch> {
    let cls = CLSIDFromProgID(w!("CorelDRAW.Application")).ok()?;
    let app: IDispatch = CoCreateInstance(&cls, None, CLSCTX_LOCAL_SERVER).ok()?;
    let win = get(&app, w!("AppWindow"))?.object()?;
    (get(&win, w!("Handle"))?.number()? == hwnd.0 as i32).then_some(app)
}
unsafe fn selection(app: &IDispatch) -> Option<(IDispatch, String, i32)> {
    let shape = get(app, w!("ActiveShape"))?.object()?;
    if get(&shape, w!("Type"))?.number()? != 6 {
        return None;
    }
    let text = get(&shape, w!("Text"))?.object()?;
    let tool = get(app, w!("ActiveTool"))?.number()?;
    let editing = get(&text, w!("IsEditing"))?.number()? != 0;
    let range = match (tool, editing) {
        (7, true) => get(&text, w!("Selection"))?.object()?,
        (1, false) => {
            let shapes = get(app, w!("ActiveSelectionRange"))?.object()?;
            if get(&shapes, w!("Count"))?.number()? != 1 {
                return None;
            }
            get(&text, w!("Story"))?.object()?
        }
        _ => return None,
    };
    let before = get(&range, w!("Text"))?.string()?;
    (!before.is_empty()).then_some((range, before, tool))
}
pub(super) unsafe fn correct(
    hwnd: HWND,
    dict: Option<&ISpellCheckerFactory>,
    valid: impl Fn() -> bool,
) -> Option<()> {
    let app = connect(hwnd)?;
    let (_, before, tool) = selection(&app)?;
    let lang = language(GetKeyboardLayout(GetWindowThreadProcessId(hwnd, None)).0);
    let (after, target) = resolve(dict, &before, lang, &installed(), None)?;
    if before == after || !valid() {
        return None;
    }
    let (range, current, mode) = selection(&app)?;
    if (mode, current) != (tool, before) || !valid() {
        return None;
    }
    put(&range, &after)?;
    switch_layout(hwnd, lang, target);
    Some(())
}

#[test]
#[ignore = "Requires a running CorelDRAW window"]
fn corel_connection() {
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).unwrap();
        let hwnd = HWND(std::env::var("COREL_TEST_HANDLE").unwrap().parse().unwrap());
        assert!(matches_window(hwnd));
        let app = connect(hwnd).expect("Corel window");
        assert!(get(&app, w!("ActiveTool")).unwrap().number().is_some());
        drop(app);
        CoUninitialize();
    }
}
