use std::path::Path;
fn registered_path(value: &str) -> Option<&Path> {
    let path = value.strip_prefix('"')?.strip_suffix("\" --autostart")?;
    (!path.contains('"') && !path.is_empty()).then(|| Path::new(path))
}

// Only repair an existing jackey registration whose target disappeared.
// Preserve Windows StartupApproved and any other working installation.
pub fn repair() {
    if cfg!(debug_assertions) {
        return;
    }
    let Ok(run) = windows_registry::CURRENT_USER
        .options()
        .read()
        .write()
        .open(r"Software\Microsoft\Windows\CurrentVersion\Run")
    else {
        return;
    };
    let Ok(old) = run.get_string("jackey") else {
        return;
    };
    let Some(path) = registered_path(&old) else {
        return;
    };
    if !matches!(path.try_exists(), Ok(false)) {
        return;
    }
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let Some(name) = exe.to_str() else { return };
    let _ = run.set_string("jackey", format!("\"{name}\" --autostart"));
}
#[test]
fn only_standard_registration() {
    assert_eq!(
        registered_path(r#""C:\New folder\jackey.exe" --autostart"#),
        Some(Path::new(r"C:\New folder\jackey.exe"))
    );
    assert!(registered_path("other.exe").is_none());
}
