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

fn read_chunks(
    mut reader: impl Read,
    max: u64,
    total: Option<u64>,
    mut report: impl FnMut(f64),
) -> Result<Vec<u8>, String> {
    let mut data = Vec::new();
    let mut chunk = [0u8; 32768];
    let mut last = 0;
    loop {
        let n = reader.read(&mut chunk).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        if (data.len() + n) as u64 > max {
            return Err("size".into());
        }
        data.extend_from_slice(&chunk[..n]);
        if let Some(size) = total.filter(|s| *s > 0) {
            let step = data.len() as u64 * 100 / size;
            if step > last && step < 100 {
                report(step as f64 / 100.0);
                last = step;
            }
        }
    }
    if total.is_some_and(|size| size != data.len() as u64) {
        return Err("incomplete".into());
    }
    report(1.0);
    Ok(data)
}
fn download(tag: &str, file: &str, max: u64, report: impl FnMut(f64)) -> Result<Vec<u8>, String> {
    let url = format!("https://github.com/jackalopeweb/jackey/releases/download/v{tag}/{file}");
    let response = ureq::get(&url)
        .timeout(Duration::from_secs(120))
        .call()
        .map_err(|e| e.to_string())?;
    let total = response
        .header("Content-Length")
        .and_then(|v| v.parse().ok());
    read_chunks(response.into_reader(), max, total, report)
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
fn install(tag: &str, progress: tauri::ipc::Channel<f64>) -> Result<(), String> {
    if version(tag) <= version(env!("CARGO_PKG_VERSION")) {
        return Err("version".into());
    }
    let sig = download(tag, "jackey.exe.sig", 64, |_| {})?;
    let data = download(tag, "jackey.exe", 64 * 1024 * 1024, |value| {
        let _ = progress.send(value);
    })?;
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
    progress: tauri::ipc::Channel<f64>,
) -> Result<(), String> {
    if window.label() != "settings" || BUSY.swap(true, Ordering::AcqRel) {
        return Err("busy".into());
    }
    let result = tauri::async_runtime::spawn_blocking(move || install(&tag, progress))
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
    fn progress_tracks_received_bytes() {
        let bytes = vec![0; 65536];
        let mut steps = Vec::new();
        read_chunks(&bytes[..], 65536, Some(65536), |p| steps.push(p)).unwrap();
        assert_eq!(steps, vec![0.5, 1.0]);
        assert!(read_chunks(&bytes[..], 65535, None, |_| {}).is_err());
        assert!(read_chunks(&bytes[..], 70000, Some(70000), |_| {}).is_err());
    }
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
