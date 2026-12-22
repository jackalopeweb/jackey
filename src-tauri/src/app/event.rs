use std::{sync::Mutex, thread};

use rdev::{Button, EventType};
use serde::Serialize;
use tauri::{menu::MenuItem, AppHandle, Emitter, Manager, Wry};

use crate::app::shake::ShakeDetector;
use crate::app::state::AppState;

// Only the legend changes. Filters and shortcuts continue to use physical key names.
#[cfg(target_os = "windows")]
fn layout_label(code: u32, scan: u32) -> Option<char> {
    use windows::Win32::UI::{
        Input::KeyboardAndMouse::GetKeyboardLayout,
        WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId},
    };
    if !matches!(code, 0x41..=0x5a | 0xba..=0xc0 | 0xdb..=0xde | 0xe2) {
        return None;
    }
    let layout = unsafe {
        let thread = GetWindowThreadProcessId(GetForegroundWindow(), None);
        GetKeyboardLayout(thread)
    };
    translate_legend(code, scan, layout)
}

#[cfg(target_os = "windows")]
fn translate_legend(
    code: u32,
    scan: u32,
    layout: windows::Win32::UI::TextServices::HKL,
) -> Option<char> {
    use windows::Win32::UI::Input::KeyboardAndMouse::ToUnicodeEx;

    // Translate the base legend independently of Ctrl, Alt and Shift. Flag 4 keeps
    // the foreground application's dead-key buffer intact.
    let mut buffer = [0u16; 8];
    let count = unsafe { ToUnicodeEx(code, scan, &[0; 256], &mut buffer, 4, layout) };
    if count != 1 {
        return None;
    }
    char::from_u32(buffer[0] as u32)
        .filter(|ch| ch.is_alphabetic())
        .and_then(|ch| ch.to_uppercase().next())
}

#[cfg(not(target_os = "windows"))]
fn layout_label(_: u32, _: u32) -> Option<char> {
    None
}

#[cfg(all(test, target_os = "windows"))]
#[test]
fn keyboard_layout_legends() {
    use windows::Win32::UI::{Input::KeyboardAndMouse::GetKeyboardLayoutList, TextServices::HKL};
    let mut layouts = [HKL::default(); 64];
    let count = unsafe { GetKeyboardLayoutList(Some(&mut layouts)) };
    assert!(count > 0);
    for &layout in &layouts[..count as usize] {
        let lang = layout.0 & 0xffff;
        if lang == 0x0419 || lang == 0x0409 {
            let legends = [(0x4f, 0x18), (0x51, 0x10), (0x41, 0x1e)]
                .map(|(key, scan)| translate_legend(key, scan, layout).unwrap());
            println!("Layout {lang:04x} — {legends:?}");
            assert_eq!(
                legends,
                if lang == 0x0419 {
                    ['Щ', 'Й', 'Ф']
                } else {
                    ['O', 'Q', 'A']
                }
            );
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type")]
pub enum InputEvent {
    KeyEvent {
        pressed: bool,
        name: String,
        label: Option<char>,
    },
    MouseButtonEvent {
        pressed: bool,
        button: MouseButton,
    },
    MouseMoveEvent {
        x: f64,
        y: f64,
        shake: bool,
    },
    MouseWheelEvent {
        delta_x: i64,
        delta_y: i64,
    },
}

#[derive(Debug, Clone, Serialize)]
pub enum MouseButton {
    Left,
    Right,
    Middle,
    Back,
    Forward,
    Other,
}

pub fn map_mouse_button(button: Button) -> MouseButton {
    match button {
        Button::Left => MouseButton::Left,
        Button::Right => MouseButton::Right,
        Button::Middle => MouseButton::Middle,
        // Common side-button codes across Windows, macOS, and Linux/X11.
        Button::Unknown(code) if matches!(code, 1 | 3 | 8) => MouseButton::Back,
        Button::Unknown(code) if matches!(code, 2 | 4 | 9) => MouseButton::Forward,
        _ => MouseButton::Other,
    }
}

pub fn start_listener(app_handle: AppHandle, toggle_menu_item: MenuItem<Wry>) {
    thread::spawn(move || {
        println!("Starting global input listener...");
        #[cfg(target_os = "windows")]
        let mut correction = super::layout::win::Trigger::new();
        #[cfg(windows)]
        let privacy = super::privacy::Guard::start(app_handle.clone());
        #[cfg(windows)]
        let (mut gesture, lens) = (super::lens::Gesture::default(), super::lens::worker());
        #[cfg(windows)]
        let mut alt = super::smart::Alt::default();
        let mut detector = ShakeDetector::default();

        #[allow(unused_mut)]
        let mut process = move |event: Option<rdev::Event>| {
            let Some(event) = event else {
                #[cfg(windows)]
                {
                    correction.cancel();
                    detector = ShakeDetector::default();
                    gesture = super::lens::Gesture::default();
                    let _ = lens.send(false);
                    alt.release("Alt");
                    alt = super::smart::Alt::default();
                    let state = app_handle.state::<Mutex<AppState>>();
                    {
                        let mut st = state.lock().unwrap();
                        st.physical.clear();
                        st.pressed_keys.clear();
                        st.counter.cancel();
                    }
                    super::smart::refresh();
                    let _ = app_handle.emit_to("main", "input-reset", ());
                }
                return;
            };
            #[cfg(target_os = "windows")]
            if event.extra_data == super::layout::win::MARK {
                return;
            }
            #[cfg(target_os = "windows")]
            if matches!(event.event_type, EventType::ButtonPress(_)) {
                correction.cancel();
                gesture.cancel();
                alt.cancel();
            }
            // get app state
            let state = app_handle.state::<Mutex<AppState>>();
            let mut app_state = state.lock().unwrap();

            #[cfg(windows)]
            let visible = super::smart::allowed() && !super::smart::drawing();
            #[cfg(not(windows))]
            let visible = true;
            // track pressed keys
            if let EventType::KeyPress(key) = event.event_type {
                let key_name = format!("{:?}", key);
                // If the name contains parenthesis (like "RawKey(123)", "Unknown()"), ignore it.
                if key_name.contains('(') {
                    return;
                }
                // Repeats only affect the visualization, never shortcuts or statistics.
                if app_state.pressed_keys.contains(&key_name) {
                    if app_state.listening && visible {
                        let repeat = InputEvent::KeyEvent {
                            pressed: true,
                            name: key_name,
                            label: layout_label(event.platform_code, event.position_code),
                        };
                        #[cfg(windows)]
                        privacy.send("input-repeat", repeat);
                        #[cfg(not(windows))]
                        let _ = app_handle.emit_to("main", "input-repeat", repeat);
                    }
                    return;
                }
                #[cfg(windows)]
                {
                    alt.press(&key_name, app_state.pressed_keys.is_empty(), &app_handle);
                    gesture.press(&key_name, app_state.pressed_keys.is_empty(), &lens);
                    if (1..=254).contains(&event.platform_code) {
                        app_state.physical.insert(
                            key_name.clone(),
                            (event.platform_code as i32, std::time::Instant::now()),
                        );
                    }
                }
                if app_state.listening {
                    let state = &mut *app_state;
                    state.counter.press(&state.pressed_keys, &key_name);
                }
                // record key as pressed
                app_state.pressed_keys.push(key_name);
                #[cfg(target_os = "windows")]
                correction.press(&app_state.layout, &app_state.pressed_keys);
                // check if toggle shortcut is pressed
                if app_state.toggle_shortcut == app_state.pressed_keys {
                    app_state.toggle_listener(&app_handle, &toggle_menu_item);

                    if !app_state.listening {
                        // emit key releases for all pressed keys
                        for key_name in &app_state.pressed_keys {
                            let _ = app_handle.emit_to(
                                "main",
                                "input-event",
                                InputEvent::KeyEvent {
                                    pressed: false,
                                    name: key_name.clone(),
                                    label: None,
                                },
                            );
                        }
                    }
                }
            } else if let EventType::KeyRelease(key) = event.event_type {
                let key_name = format!("{:?}", key);
                if key_name.contains('(') {
                    return;
                }
                if app_state.listening {
                    app_state.counter.release(&key_name);
                }
                // remove key from pressed keys
                #[cfg(windows)]
                {
                    alt.release(&key_name);
                    gesture.release(&key_name, &lens);
                    app_state.physical.remove(&key_name);
                }
                app_state.pressed_keys.retain(|k| k != &key_name);
                #[cfg(target_os = "windows")]
                correction.release(&app_state.layout, app_state.pressed_keys.is_empty());
            }

            // emit event if listening
            if !app_state.listening || !visible {
                return;
            }
            if matches!(event.event_type, EventType::ButtonPress(_)) {
                app_state.counter.totals.clicks += 1;
            }
            let input_event = match event.event_type {
                EventType::KeyPress(key) => Some(InputEvent::KeyEvent {
                    pressed: true,
                    name: format!("{:?}", key),
                    label: layout_label(event.platform_code, event.position_code),
                }),
                EventType::KeyRelease(key) => Some(InputEvent::KeyEvent {
                    pressed: false,
                    name: format!("{:?}", key),
                    label: None,
                }),
                EventType::ButtonPress(button) => Some(InputEvent::MouseButtonEvent {
                    pressed: true,
                    button: map_mouse_button(button),
                }),
                EventType::ButtonRelease(button) => Some(InputEvent::MouseButtonEvent {
                    button: map_mouse_button(button),
                    pressed: false,
                }),
                EventType::MouseMove { x, y } => {
                    // Convert Physical -> Logical
                    #[cfg(target_os = "macos")]
                    let (logical_x, logical_y) = (
                        x - app_state.monitor_position.0 as f64,
                        y - app_state.monitor_position.1 as f64,
                    );

                    #[cfg(not(target_os = "macos"))]
                    let (logical_x, logical_y) = {
                        let (offset_x, offset_y) = app_state.monitor_position;
                        (x - offset_x as f64, y - offset_y as f64)
                    };

                    Some(InputEvent::MouseMoveEvent {
                        x: logical_x,
                        y: logical_y,
                        shake: detector.update(x, y, std::time::Instant::now()),
                    })
                }
                EventType::Wheel { delta_x, delta_y } => {
                    Some(InputEvent::MouseWheelEvent { delta_x, delta_y })
                }
            };

            #[cfg(windows)]
            if let Some(key @ InputEvent::KeyEvent { .. }) = input_event {
                privacy.send("input-event", key);
                return;
            }
            drop(app_state);
            let _ = app_handle.emit("input-event", input_event);
        };
        #[cfg(not(windows))]
        if let Err(err) = rdev::listen(move |event| process(Some(event))) {
            eprintln!("rdev listen failed: {:?}", err);
        }
        #[cfg(windows)]
        {
            // Keep the OS hook free of locks, UI calls and slow layout lookups.
            let (send, recv) = std::sync::mpsc::sync_channel::<Option<rdev::Event>>(512);
            let reset = send.clone();
            thread::spawn(move || loop {
                let tx = send.clone();
                let _ = rdev::listen_with_reset(
                    move |event| {
                        let _ = tx.try_send(Some(event));
                    },
                    || {
                        let _ = reset.try_send(None);
                    },
                );
                let _ = reset.try_send(None);
                thread::sleep(std::time::Duration::from_secs(1));
            });
            for event in recv {
                process(event)
            }
        }
    });
}

#[cfg(all(test, windows))]
#[test]
#[ignore = "uses a Windows desktop message loop"]
fn refresh_input_loop() {
    use std::{sync::mpsc, time::Duration};
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let _ = rdev::listen_with_reset(
            |_| {},
            || {
                let _ = tx.send(());
            },
        );
    });
    for _ in 0..30 {
        rdev::refresh_listener();
        if rx.recv_timeout(Duration::from_millis(100)).is_ok() {
            break;
        }
    }
    for _ in 0..10 {
        rdev::refresh_listener();
        rx.recv_timeout(Duration::from_secs(2))
            .expect("listener stopped");
    }
}
