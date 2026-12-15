use ed25519_dalek::{Signature, VerifyingKey};
use std::{
    fs,
    io::{Read, Write},
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};
static BUSY: AtomicBool = AtomicBool::new(false);

fn version(s: &str) -> Option<[u32; 3]> {
    let mut parts = s.split('.');
    let nums = [
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
    ];
    (parts.next().is_none()
        && nums
            .iter()
            .map(u32::to_string)
            .collect::<Vec<_>>()
            .join(".")
            == s)
        .then_some(nums)
}

fn download(tag: &str, file: &str, max: u64) -> Result<Vec<u8>, String> {
    let url = format!("https://github.com/jackalopeweb/jackey/releases/download/v{tag}/{file}");
    let response = ureq::get(&url)
        .timeout(Duration::from_secs(120))
        .call()
        .map_err(|e| e.to_string())?;
    let mut data = Vec::new();
    response
        .into_reader()
        .take(max + 1)
        .read_to_end(&mut data)
        .map_err(|e| e.to_string())?;
    if data.len() as u64 > max {
        return Err("size".into());
    }
    Ok(data)
}
fn verify(key: &[u8; 32], tag: &str, data: &[u8], sig: &[u8]) -> bool {
    let Ok(public) = VerifyingKey::from_bytes(key) else {
        return false;
    };
    let Ok(signature) = Signature::from_slice(sig) else {
        return false;
    };
    let mut message = format!("jackey-v{tag}\n").into_bytes();
    message.extend_from_slice(data);
    public.verify_strict(&message, &signature).is_ok()
}
fn install(tag: &str) -> Result<(), String> {
    if version(tag) <= version(env!("CARGO_PKG_VERSION")) {
        return Err("version".into());
    }
    let sig = download(tag, "jackey.exe.sig", 64)?;
    let data = download(tag, "jackey.exe", 64 * 1024 * 1024)?;
    if !data.starts_with(b"MZ") || !verify(include_bytes!("release.pub"), tag, &data, &sig) {
        return Err("signature".into());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    swap(&exe, &data).map_err(|e| e.to_string())
}
fn swap(exe: &std::path::Path, data: &[u8]) -> std::io::Result<()> {
    let temp = exe.with_extension(format!("{}.new", std::process::id()));
    let backup = exe.with_extension(format!("{}.previous", env!("CARGO_PKG_VERSION")));
    let mut f = fs::File::create_new(&temp)?;
    let result = (|| {
        f.write_all(data)?;
        f.sync_all()?;
        drop(f);
        if backup.exists() {
            return Err(std::io::ErrorKind::AlreadyExists.into());
        }
        fs::rename(exe, &backup)?;
        if let Err(e) = fs::rename(&temp, exe) {
            fs::rename(&backup, exe)?;
            return Err(e);
        }
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}
#[tauri::command]
pub async fn install_update(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    tag: String,
) -> Result<(), String> {
    if window.label() != "settings" || BUSY.swap(true, Ordering::AcqRel) {
        return Err("busy".into());
    }
    let result = tauri::async_runtime::spawn_blocking(move || install(&tag))
        .await
        .map_err(|e| e.to_string())
        .and_then(|r| r);
    if result.is_ok() {
        app.request_restart();
    } else {
        BUSY.store(false, Ordering::Release);
    }
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn signed_release() {
        use ed25519_dalek::{Signer, SigningKey};
        let k = SigningKey::from_bytes(&[8; 32]);
        let sig = k.sign(b"jackey-v2.1.10\nMZtest").to_bytes();
        let pk = k.verifying_key().to_bytes();
        assert!(verify(&pk, "2.1.10", b"MZtest", &sig));
        assert!(!verify(&pk, "2.1.11", b"MZtest", &sig));
        assert!(!verify(&pk, "2.1.10", b"MZbad", &sig));
        assert!(version("2.1.10") > version("2.1.9"));
        assert!(version("2.1.10/..").is_none());
    }
    #[test]
    fn replace_fixture() {
        let dir = std::env::temp_dir().join(format!("jackey-test-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let file = dir.join("fixture.bin");
        fs::write(&file, b"old").unwrap();
        swap(&file, b"new").unwrap();
        assert_eq!(fs::read(&file).unwrap(), b"new");
        assert!(swap(&file, b"other").is_err());
        assert_eq!(fs::read(&file).unwrap(), b"new");
        fs::remove_dir_all(dir).unwrap();
    }
}
