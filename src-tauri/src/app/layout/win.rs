#[path = "corel.rs"]
mod corel;
use super::{convert, modifier, rows, same_keys, Options};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    mpsc::{channel, Sender},
    Arc,
};
use std::time::{Duration, Instant};
use windows::{
    core::{Interface, Result, HSTRING},
    Win32::{
        Foundation::{HWND, S_FALSE},
        Globalization::{ISpellCheckerFactory, SpellCheckerFactory},
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
            COINIT_MULTITHREADED,
        },
        UI::{
            Accessibility::*,
            Input::KeyboardAndMouse::*,
            WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId},
        },
    },
};

pub const MARK: usize = 0x4a4b5936;

struct Request {
    id: u64,
    window: isize,
    options: Options,
    auto: bool,
    when: Instant,
}

pub struct Trigger {
    pending: Option<isize>,
    generation: Arc<AtomicU64>,
    send: Sender<Request>,
}

impl Trigger {
    pub fn new() -> Self {
        let generation = Arc::new(AtomicU64::new(0));
        let current = generation.clone();
        let (send, recv) = channel::<Request>();
        std::thread::spawn(move || unsafe {
            if CoInitializeEx(None, COINIT_MULTITHREADED).is_err() {
                return;
            }
            if let Ok(ui) =
                CoCreateInstance::<_, IUIAutomation>(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
            {
                let dict = CoCreateInstance::<_, ISpellCheckerFactory>(
                    &SpellCheckerFactory,
                    None,
                    CLSCTX_INPROC_SERVER,
                )
                .ok();
                while let Ok(job) = recv.recv() {
                    if job.id != current.load(Ordering::Acquire) {
                        continue;
                    }
                    std::thread::sleep(
                        Duration::from_millis(if job.auto { 105 } else { 30 })
                            .saturating_sub(job.when.elapsed()),
                    );
                    if job.id == current.load(Ordering::Acquire) {
                        let _ = replace(&ui, dict.as_ref(), &job, &current);
                    }
                }
            }
            CoUninitialize();
        });
        Self {
            pending: None,
            generation,
            send,
        }
    }
    pub fn cancel(&mut self) {
        self.pending = None;
        self.generation.fetch_add(1, Ordering::Release);
    }
    pub fn press(&mut self, options: &Options, held: &[String]) {
        self.cancel();
        if !options.enabled {
            return;
        }
        let window = unsafe { GetForegroundWindow() }.0;
        if options.mode == "manual" && same_keys(held, &options.shortcut) {
            self.pending = Some(window);
            return;
        }
        if options.mode != "auto" || held.iter().any(|k| modifier(k) && !k.starts_with("Shift")) {
            return;
        }
        if held.last().is_some_and(|k| {
            k.starts_with("Key")
                || matches!(
                    k.as_str(),
                    "Space"
                        | "SemiColon"
                        | "Quote"
                        | "Comma"
                        | "Dot"
                        | "LeftBracket"
                        | "RightBracket"
                        | "BackQuote"
                )
        }) {
            self.submit(options, window, true);
        }
    }
    pub fn release(&mut self, options: &Options, empty: bool) {
        if empty {
            if let Some(window) = self.pending.take() {
                if options.enabled && options.mode == "manual" {
                    self.submit(options, window, false);
                }
            }
        }
    }
    fn submit(&self, o: &Options, w: isize, auto: bool) {
        let _ = self.send.send(Request {
            id: self.generation.load(Ordering::Acquire),
            window: w,
            options: o.clone(),
            auto,
            when: Instant::now(),
        });
    }
}

fn language(id: isize) -> &'static str {
    match id & 0xffff {
        0x0404 => "zh-TW",
        0x0804 => "zh-CN",
        lang => match lang & 0x3ff {
            25 => "ru-RU",
            12 => "fr-FR",
            10 => "es-ES",
            9 => "en-US",
            _ => "",
        },
    }
}

fn known(dict: Option<&ISpellCheckerFactory>, lang: &str, s: &str) -> bool {
    let lower = s.to_lowercase();
    let common = match lang {
        "ru-RU" => "привет спасибо доброе утро приветствую здравствуйте пока работа текст как дела хорошо тест пример мир приветик приветики настройка настройки раскладка клавиатура сегодня завтра компьютер",
        "en-US" => "hello world thanks thank morning good friend example welcome keyboard layout testing text settings please windows computer",
        "fr-FR" => "bonjour merci salut monde clavier français bientôt",
        "es-ES" => "hola gracias mundo teclado buenos días español",
        "zh-CN" => "nihao xiexie zaijian zhongguo pengyou shijie",
        "zh-TW" => "ㄋㄧˇㄏㄠˇ ㄒㄧㄝˋㄒㄧㄝˋ",
        _ => ""
    };
    if common.split_whitespace().any(|w| w == lower) {
        return true;
    }
    if lang.starts_with("zh")
        || !s.chars().all(|c| {
            c.is_alphabetic()
                && if lang == "ru-RU" {
                    matches!(c, 'а'..='я'|'А'..='Я'|'ё'|'Ё')
                } else {
                    (c as u32) < 0x250
                }
        })
    {
        return false;
    }
    unsafe {
        let Some(factory) = dict else { return false };
        let Ok(checker) = factory.CreateSpellChecker(&HSTRING::from(lang)) else {
            return false;
        };
        let Ok(errors) = checker.Check(&HSTRING::from(lower)) else {
            return false;
        };
        let mut error = std::ptr::null_mut();
        // S_FALSE means the enumerator contains no spelling error.
        let hr = (Interface::vtable(&errors).Next)(Interface::as_raw(&errors), &mut error);
        if !error.is_null() {
            drop(windows::core::IUnknown::from_raw(error));
        }
        hr == S_FALSE
    }
}

fn installed() -> Vec<&'static str> {
    let mut ids = [windows::Win32::UI::TextServices::HKL::default(); 64];
    let count = unsafe { GetKeyboardLayoutList(Some(&mut ids)) };
    let mut result = Vec::new();
    for id in ids.iter().take(count.max(0) as usize) {
        let lang = language(id.0);
        if !lang.is_empty() && !result.contains(&lang) {
            result.push(lang);
        }
    }
    result
}

fn last_layout(text: &str) -> &'static str {
    text.chars()
        .rev()
        .find_map(|c| match c {
            'а'..='я' | 'А'..='Я' | 'ё' | 'Ё' => Some("ru-RU"),
            'a'..='z' | 'A'..='Z' => Some("en-US"),
            _ => None,
        })
        .unwrap_or("")
}

fn correction(
    dict: Option<&ISpellCheckerFactory>,
    text: &str,
    current: &str,
    layouts: &[&str],
    auto: Option<&Options>,
) -> Option<String> {
    resolve(dict, text, current, layouts, auto).map(|p| p.0)
}

fn resolve<'a>(
    dict: Option<&ISpellCheckerFactory>,
    text: &str,
    current: &str,
    layouts: &[&'a str],
    auto: Option<&Options>,
) -> Option<(String, &'a str)> {
    if layouts.len() < 2 || auto.is_some_and(|o| text.chars().count() < 4 || o.excluded(text)) {
        return None;
    }
    // A drive path has structural separators. Convert each component separately
    // so punctuation produced by a Russian letter can be decoded on return.
    if auto.is_none()
        && layouts.contains(&"ru-RU")
        && layouts.contains(&"en-US")
        && text.as_bytes().first().is_some_and(u8::is_ascii_alphabetic)
        && text.get(1..3) == Some(":\\")
    {
        let mut path = text[..3].to_owned();
        for (index, part) in text[3..].split('\\').enumerate() {
            if index != 0 {
                path.push('\\');
            }
            let ru = part
                .chars()
                .any(|c| matches!(c, 'а'..='я'|'А'..='Я'|'ё'|'Ё'));
            let en = part.chars().any(|c| c.is_ascii_alphabetic());
            let mapped = match (ru, en) {
                (true, true) => {
                    correction(dict, part, current, layouts, None).unwrap_or_else(|| part.into())
                }
                (true, false) => convert(part, "ru-RU", "en-US"),
                (false, true) => convert(part, "en-US", "ru-RU"),
                _ => part.into(),
            };
            path.push_str(&mapped);
        }
        let target = last_layout(&path);
        return Some((path, target));
    }
    // Explicit conversion of mixed Russian and English is bidirectional.
    // Keep separators untouched, even when they share a key with a letter.
    let russian = |c: char| matches!(c, 'а'..='я'|'А'..='Я'|'ё'|'Ё');
    if auto.is_none()
        && layouts.contains(&"ru-RU")
        && layouts.contains(&"en-US")
        && text.chars().any(russian)
        && text.chars().any(|c| c.is_ascii_alphabetic())
    {
        let english = convert(text, "ru-RU", "en-US");
        let cyrillic = convert(text, "en-US", "ru-RU");
        let mixed: String = text
            .chars()
            .zip(english.chars())
            .zip(cyrillic.chars())
            .map(|((c, en), ru)| {
                if russian(c) {
                    en
                } else if c.is_ascii_alphabetic() {
                    ru
                } else {
                    c
                }
            })
            .collect();
        let target = last_layout(&mixed);
        return Some((mixed, target));
    }
    // A user may already have switched layouts before selecting the typo.
    let coverage = |lang: &str| {
        let (lo, hi) = rows(lang);
        text.chars()
            .filter(|c| c.is_alphabetic() && (lo.contains(*c) || hi.contains(*c)))
            .count()
    };
    let best = layouts.iter().map(|l| coverage(l)).max()?;
    if best == 0 && text.chars().any(char::is_alphabetic) {
        return None;
    }
    let sources: Vec<_> = layouts
        .iter()
        .copied()
        .filter(|l| coverage(l) == best)
        .collect();
    if auto.is_some() && sources.iter().any(|l| known(dict, l, text)) {
        return None;
    }
    let mut winner = None;
    let mut rank = (0, false, false, 0);
    let mut tied = false;
    for from in sources {
        for &to in layouts {
            if from == to {
                continue;
            }
            let candidate = convert(text, from, to);
            if candidate == text {
                continue;
            }
            let score = if let Some(o) = auto {
                if o.excluded(&candidate) || !known(dict, to, &candidate) {
                    continue;
                }
                1
            } else if layouts.len() == 2 && from == current {
                return Some((candidate, to));
            } else {
                candidate
                    .split_whitespace()
                    .take(5)
                    .filter(|word| {
                        let token = word.trim_matches(|c: char| !c.is_alphabetic());
                        !token.is_empty() && known(dict, to, token)
                    })
                    .count()
            };
            // Never guess between distinct recognized corrections in automatic mode.
            // Prefer a manual reading that keeps the original punctuation.
            let punctuation = if auto.is_none() {
                text.chars()
                    .zip(candidate.chars())
                    .filter(|(a, b)| a == b && a.is_ascii_punctuation())
                    .count()
            } else {
                0
            };
            let priority = (
                score,
                auto.is_none() && from == current,
                auto.is_none() && to == current,
                punctuation,
            );
            if winner.is_none() || priority > rank {
                winner = Some((candidate, to));
                rank = priority;
                tied = false;
            } else if priority == rank && winner.as_ref().map(|p| &p.0) != Some(&candidate) {
                tied = true;
            }
        }
    }
    if tied {
        None
    } else {
        winner
    }
}

unsafe fn selected(pattern: &IUIAutomationTextPattern) -> Result<IUIAutomationTextRange> {
    let selections = pattern.GetSelection()?;
    if selections.Length()? != 1 {
        return Err(windows::core::Error::from(
            windows::Win32::Foundation::E_FAIL,
        ));
    }
    selections.GetElement(0)
}

unsafe fn inject(hwnd: HWND, after: &str, lang: &str, target: &str) -> usize {
    let mut inputs = Vec::new();
    for unit in after.encode_utf16() {
        for flags in [KEYEVENTF_UNICODE, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP] {
            inputs.push(INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wScan: unit,
                        dwFlags: flags,
                        dwExtraInfo: MARK,
                        ..Default::default()
                    },
                },
            });
        }
    }
    let sent = SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) as usize;
    if sent == inputs.len() {
        switch_layout(hwnd, lang, target);
    }
    sent
}
unsafe fn switch_layout(hwnd: HWND, lang: &str, target: &str) {
    if !target.is_empty() && target != lang && GetForegroundWindow() == hwnd {
        use windows::Win32::{
            Foundation::{LPARAM, WPARAM},
            UI::{
                TextServices::HKL,
                WindowsAndMessaging::{PostMessageW, WM_INPUTLANGCHANGEREQUEST},
            },
        };
        let mut ids = [HKL::default(); 64];
        let count = GetKeyboardLayoutList(Some(&mut ids)).max(0) as usize;
        if let Some(id) = ids.iter().take(count).find(|id| language(id.0) == target) {
            if GetForegroundWindow() == hwnd {
                let _ = PostMessageW(hwnd, WM_INPUTLANGCHANGEREQUEST, WPARAM(0), LPARAM(id.0));
            }
        }
    }
}

// Explorer's inline rename control may not expose UIA TextPattern.
unsafe fn explorer_selection(hwnd: HWND) -> Option<(HWND, usize, String)> {
    use windows::Win32::{
        Foundation::{LPARAM, WPARAM},
        UI::WindowsAndMessaging::*,
    };
    let class = |w| {
        let mut buf = [0u16; 64];
        let n = GetClassNameW(w, &mut buf);
        String::from_utf16_lossy(&buf[..n as usize])
    };
    let top_class = class(hwnd);
    if !matches!(
        top_class.as_str(),
        "CabinetWClass" | "ExploreWClass" | "Progman" | "WorkerW" | "#32770"
    ) {
        return None;
    }
    let thread = GetWindowThreadProcessId(hwnd, None);
    let mut info = GUITHREADINFO {
        cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
        ..Default::default()
    };
    if !GetGUIThreadInfo(thread, &mut info).as_bool() {
        return None;
    }
    let edit = info.hwndFocus;
    if edit.0 == 0
        || !class(edit).eq_ignore_ascii_case("Edit")
        || GetWindowLongW(edit, GWL_STYLE) & (ES_PASSWORD | ES_READONLY) != 0
    {
        return None;
    }
    // File dialogs share #32770 with unrelated dialogs. Limit this path to
    // the standard file-name edit or its combo inside the shell dialog.
    if top_class == "#32770" {
        let parent = GetParent(edit);
        let combo = class(parent).eq_ignore_ascii_case("ComboBox");
        let modern_name = GetDlgCtrlID(edit) == 0x3e9
            && class(GetParent(parent)) == "FloatNotifySink"
            && class(GetParent(GetParent(parent))) == "DirectUIHWND";
        if GetDlgCtrlID(edit) != 0x480 && !(combo && (GetDlgCtrlID(parent) == 0x47c || modern_name))
        {
            return None;
        }
    }
    let message = |msg, w, l| {
        let mut result = 0;
        (SendMessageTimeoutW(
            edit,
            msg,
            WPARAM(w),
            LPARAM(l),
            SMTO_ABORTIFHUNG,
            100,
            Some(&mut result),
        )
        .0 != 0)
            .then_some(result)
    };
    const EM_GETSEL: u32 = 0x00B0;
    let selection = message(EM_GETSEL, 0, 0)?;
    let start = selection & 0xffff;
    let end = selection >> 16;
    if start >= end || end > 4096 {
        return None;
    }
    let mut buf = [0u16; 4097];
    let len = message(WM_GETTEXT, buf.len(), buf.as_mut_ptr() as isize)?;
    if end > len {
        return None;
    }
    Some((edit, selection, String::from_utf16(&buf[start..end]).ok()?))
}

fn editable_control(kind: UIA_CONTROLTYPE_ID, read_only: Option<bool>) -> bool {
    if kind == UIA_ComboBoxControlTypeId {
        // Search fields with suggestions and non-editable pickers share a UIA type.
        return read_only == Some(false);
    }
    [UIA_EditControlTypeId, UIA_DocumentControlTypeId].contains(&kind) && read_only != Some(true)
}

fn resolve_filename<'a>(
    dict: Option<&ISpellCheckerFactory>,
    name: &str,
    lang: &str,
    layouts: &[&'a str],
) -> Option<(String, &'a str)> {
    let (stem, suffix) = match name.rsplit_once('.') {
        Some((stem, ext)) if !ext.is_empty() && ext.chars().all(|c| c.is_ascii_alphanumeric()) => {
            (stem, &name[stem.len()..])
        }
        _ => (name, ""),
    };
    if !stem.chars().any(char::is_alphabetic) {
        return None;
    }
    let (mut after, target) = resolve(dict, stem, lang, layouts, None)?;
    after.push_str(suffix);
    Some((after, target))
}

unsafe fn replace(
    ui: &IUIAutomation,
    dict: Option<&ISpellCheckerFactory>,
    job: &Request,
    current: &AtomicU64,
) -> Result<()> {
    let hwnd = HWND(job.window);
    let valid = || {
        GetForegroundWindow() == hwnd
            && job.id == current.load(Ordering::Acquire)
            && job.when.elapsed() < Duration::from_secs(2)
            && [VK_CONTROL, VK_MENU, VK_SHIFT, VK_LWIN, VK_RWIN]
                .iter()
                .all(|v| GetAsyncKeyState(v.0 as i32) >= 0)
    };
    if !valid() {
        return Ok(());
    }
    if !job.auto {
        if corel::matches_window(hwnd) {
            let _ = corel::correct(hwnd, dict, valid);
            return Ok(());
        }
        if let Some(selection) = explorer_selection(hwnd) {
            let lang = language(GetKeyboardLayout(GetWindowThreadProcessId(hwnd, None)).0);
            let layouts = installed();
            if let Some((after, target)) = resolve_filename(dict, &selection.2, lang, &layouts) {
                if after != selection.2
                    && !after
                        .chars()
                        .any(|c| r#"<>:"/\|?*"#.contains(c) || c.is_control())
                    && explorer_selection(hwnd).as_ref() == Some(&selection)
                    && valid()
                {
                    inject(hwnd, &after, lang, target);
                }
            }
            return Ok(());
        }
    }
    let element = ui.GetFocusedElement()?;
    if element.CurrentProcessId()? as u32 == std::process::id()
        || element.CurrentIsPassword()?.as_bool()
        || !element.CurrentIsEnabled()?.as_bool()
        || !element.CurrentHasKeyboardFocus()?.as_bool()
    {
        return Ok(());
    }
    let kind = element.CurrentControlType()?;
    let read_only =
        match element.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId) {
            Ok(value) => Some(value.CurrentIsReadOnly()?.as_bool()),
            Err(_) => None,
        };
    if !editable_control(kind, read_only) {
        return Ok(());
    }
    let pattern = element.GetCurrentPatternAs::<IUIAutomationTextPattern>(UIA_TextPatternId)?;
    let original = selected(&pattern)?;
    let range = original.Clone()?;
    let lang = language(GetKeyboardLayout(GetWindowThreadProcessId(hwnd, None)).0);
    let options = &job.options;
    let layouts = installed();
    let (before, after, target) = if job.auto {
        if range.CompareEndpoints(
            TextPatternRangeEndpoint_Start,
            &range,
            TextPatternRangeEndpoint_End,
        )? != 0
        {
            return Ok(());
        }
        let following = range.Clone()?;
        following.MoveEndpointByUnit(TextPatternRangeEndpoint_End, TextUnit_Character, 1)?;
        if following
            .GetText(2)?
            .to_string()
            .chars()
            .next()
            .is_some_and(char::is_alphanumeric)
        {
            return Ok(());
        }
        let prefix = range.Clone()?;
        prefix.MoveEndpointByUnit(TextPatternRangeEndpoint_Start, TextUnit_Character, -36)?;
        let text = prefix.GetText(72)?.to_string();
        let raw = text.strip_suffix(' ').unwrap_or(&text);
        let suffix = &text[raw.len()..];
        let word = raw.split_whitespace().last().unwrap_or("");
        if word.is_empty() || !raw.ends_with(word) || word.chars().count() > 32 {
            return Ok(());
        }
        let Some((corrected, target)) = resolve(dict, word, lang, &layouts, Some(options)) else {
            return Ok(());
        };
        let before = format!("{word}{suffix}");
        range.MoveEndpointByUnit(
            TextPatternRangeEndpoint_Start,
            TextUnit_Character,
            -(before.chars().count() as i32),
        )?;
        (before, format!("{corrected}{suffix}"), target)
    } else {
        let text = range.GetText(4097)?.to_string();
        if text.is_empty()
            || text.encode_utf16().count() > 4096
            || text.chars().any(char::is_control)
        {
            return Ok(());
        }
        let Some((after, target)) = resolve(dict, &text, lang, &layouts, None) else {
            return Ok(());
        };
        (text, after, target)
    };
    if before == after
        || !valid()
        || !ui
            .CompareElements(&element, &ui.GetFocusedElement()?)?
            .as_bool()
        || !original.Compare(&selected(&pattern)?)?.as_bool()
        || range.GetText(4097)?.to_string() != before
    {
        return Ok(());
    }
    if job.auto {
        range.Select()?;
    }
    if !valid()
        || !ui
            .CompareElements(&element, &ui.GetFocusedElement()?)?
            .as_bool()
        || selected(&pattern)?.GetText(4097)?.to_string() != before
    {
        return Ok(());
    }
    if inject(hwnd, &after, lang, target) == 0 && job.auto {
        original.Select()?;
    }
    Ok(())
}

#[test]
fn search_fields() {
    assert!(editable_control(UIA_ComboBoxControlTypeId, Some(false)));
    assert!(!editable_control(UIA_ComboBoxControlTypeId, Some(true)));
    assert!(!editable_control(UIA_ComboBoxControlTypeId, None));
    assert!(!editable_control(UIA_EditControlTypeId, Some(true)));
    assert!(!editable_control(UIA_ButtonControlTypeId, Some(false)));
    assert!(editable_control(UIA_DocumentControlTypeId, None));
}
#[cfg(test)]
#[test]
fn filename_extension() {
    let langs = ["en-US", "ru-RU"];
    assert_eq!(
        resolve_filename(None, "ghbdtn.png", "en-US", &langs)
            .unwrap()
            .0,
        "привет.png"
    );
    assert_eq!(
        resolve_filename(None, "руддщ.PDF", "ru-RU", &langs)
            .unwrap()
            .0,
        "hello.PDF"
    );
    assert!(resolve_filename(None, "12.png", "en-US", &langs).is_none());
    assert!(resolve_filename(None, ".png", "en-US", &langs).is_none());
}
#[test]
fn rename_selection() {
    assert_eq!(
        correction(None, "Yf 1 uj", "en-US", &["en-US", "ru-RU"], None).as_deref(),
        Some("На 1 го")
    );
}
#[test]
fn target_layout() {
    let o = Options::default();
    for (word, lang) in [("ghbdtn", "ru-RU"), ("руддщ", "en-US")] {
        for mode in [None, Some(&o)] {
            assert_eq!(
                resolve(None, word, "en-US", &["en-US", "ru-RU"], mode)
                    .unwrap()
                    .1,
                lang
            );
        }
    }
    assert_eq!(
        resolve(None, "руддщ ghbdtn!", "en-US", &["en-US", "ru-RU"], None)
            .unwrap()
            .1,
        "ru-RU"
    );
}
#[test]
fn path_round_trip() {
    let path = r"C:\Users\Серёжа\Downloads\keyviz-main";
    let swap = |text: &str| correction(None, text, "ru-RU", &["en-US", "ru-RU"], None).unwrap();
    let result = swap(path);
    assert!(result.contains("Cth`;f"));
    assert_eq!(swap(&result), path);
}

#[cfg(test)]
#[test]
fn mixed_selection() {
    for active in ["ru-RU", "en-US", "fr-FR"] {
        let layouts = ["en-US", "fr-FR", "ru-RU"];
        assert_eq!(
            correction(None, "Руддщ,  ghbdtn! цщкдв 🙂", active, &layouts, None).as_deref(),
            Some("Hello,  привет! world 🙂")
        );
        assert_eq!(
            correction(None, "Привет hello мир", active, &layouts, None).as_deref(),
            Some("Ghbdtn руддщ vbh")
        );
        assert_eq!(
            correction(None, "ghbdtnРУДДЩ", active, &layouts, None).as_deref(),
            Some("приветHELLO")
        );
    }
}

#[cfg(test)]
#[test]
fn infer_installed_layouts() {
    let o = Options::default();
    let langs = ["fr-FR", "ru-RU", "en-US", "es-ES"];
    assert_eq!(
        correction(None, "руддщ", "en-US", &langs, Some(&o)).as_deref(),
        Some("hello")
    );
    assert_eq!(
        correction(None, "Ghbdtn vbh!", "ru-RU", &langs, None).as_deref(),
        Some("Привет мир!")
    );
    assert_eq!(
        correction(None, "рщдф", "ru-RU", &langs, Some(&o)).as_deref(),
        Some("hola")
    );
    assert!(correction(None, "ghbdtn", "en-US", &["en-US", "es-ES"], Some(&o)).is_none());
    assert!(correction(None, "ghbdtn", "en-US", &["en-US"], None).is_none());
    assert!(correction(None, "hello", "en-US", &langs, Some(&o)).is_none());
    assert!(correction(None, "中文", "zh-CN", &langs, None).is_none());
}

#[cfg(test)]
#[test]
fn confident_words_only() {
    let automatic = |dict: Option<&ISpellCheckerFactory>, o: &Options, word: &str, lang: &str| {
        correction(dict, word, lang, &["en-US", "ru-RU"], Some(o))
    };
    let o = Options::default();
    assert_eq!(
        automatic(None, &o, "ghbdtn", "en-US").as_deref(),
        Some("привет")
    );
    assert_eq!(
        automatic(None, &o, "руддщ", "ru-RU").as_deref(),
        Some("hello")
    );
    assert!(automatic(None, &o, "ghb", "en-US").is_none());
    assert!(automatic(
        None,
        &Options {
            exceptions: "Привет".into(),
            ..o
        },
        "ghbdtn",
        "en-US"
    )
    .is_none());
}

#[cfg(test)]
#[test]
#[ignore = "requires an isolated Windows edit control owned by the test fixture"]
fn focused_edit_fixture() {
    let pid: u32 = std::env::var("JACKEY_TEST_PID").unwrap().parse().unwrap();
    unsafe {
        let hwnd = GetForegroundWindow();
        let mut active = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut active));
        assert_eq!(pid, active);
        CoInitializeEx(None, COINIT_MULTITHREADED).unwrap();
        let ui: IUIAutomation =
            CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).unwrap();
        let dict: Option<ISpellCheckerFactory> =
            CoCreateInstance(&SpellCheckerFactory, None, CLSCTX_INPROC_SERVER).ok();
        let auto = std::env::var("JACKEY_AUTO").is_ok();
        let options = Options::default();
        let job = Request {
            id: 0,
            window: hwnd.0,
            options,
            auto,
            when: Instant::now(),
        };
        replace(&ui, dict.as_ref(), &job, &AtomicU64::new(0)).unwrap();
        drop(dict);
        drop(ui);
        CoUninitialize();
    }
}
