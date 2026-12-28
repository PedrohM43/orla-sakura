use ed25519_dalek::{Signer, SigningKey};
use orla_release::{active, bundled_version, highest, install, verify};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};

// This isolated fixture has no URL and never runs an executable.
struct Scratch(PathBuf);
impl Scratch {
    fn new() -> Self {
        let name = format!(
            "orla-release-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        let dir = std::env::temp_dir().join(name);
        fs::create_dir(&dir).unwrap();
        fs::create_dir(dir.join("updates")).unwrap();
        Scratch(dir)
    }
}
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn key() -> SigningKey {
    SigningKey::from_bytes(&[41; 32])
}
fn engine() -> &'static str {
    if cfg!(windows) {
        "runtime/chrome.exe"
    } else {
        "runtime/chrome"
    }
}
fn pack(root: &Path, source: &Path, name: &str, n: u64) -> PathBuf {
    let stage = root.join("updates").join(format!("stage-{name}"));
    let status = Command::new(if cfg!(windows) { "python" } else { "python3" })
        .args(["scripts/release.py", "--app"])
        .arg(source)
        .args(["--build", &n.to_string(), "--out"])
        .arg(&stage)
        .output()
        .unwrap();
    assert!(
        status.status.success(),
        "{}",
        String::from_utf8_lossy(&status.stderr)
    );
    fs::rename(
        stage.join(format!("orla-{n}.tar.gz")),
        stage.join("payload.tar.gz"),
    )
    .unwrap();
    let doc = fs::read(stage.join("manifest.json")).unwrap();
    fs::write(stage.join("manifest.sig"), key().sign(&doc).to_bytes()).unwrap();
    stage
}
fn prepare(root: &Path, name: &str, n: u64) -> PathBuf {
    let source = root.join(name);
    fs::create_dir_all(source.join("runtime")).unwrap();
    fs::create_dir_all(source.join("extension")).unwrap();
    let browser = format!("Synthetic release {n}");
    fs::write(source.join(engine()), &browser).unwrap();
    fs::write(source.join("runtime/engine-data.bin"), b"runtime fixture").unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(source.join(engine()), fs::Permissions::from_mode(0o755)).unwrap();
    }
    fs::write(source.join("extension/manifest.json"), b"{}").unwrap();
    fs::write(source.join("extension/app.js"), b"// Test UI").unwrap();
    let receipt = serde_json::json!({
        "engineHash":hex::encode(Sha256::digest(browser.as_bytes())),
        "runtimeFiles":{
            (engine().strip_prefix("runtime/").unwrap()):hex::encode(Sha256::digest(browser.as_bytes())),
            "engine-data.bin":hex::encode(Sha256::digest(b"runtime fixture"))
        },
        "manifestHash":hex::encode(Sha256::digest(b"{}")),
        "extensionFiles":{
            "manifest.json":hex::encode(Sha256::digest(b"{}")),
            "app.js":hex::encode(Sha256::digest(b"// Test UI"))
        }
    });
    fs::write(source.join("BUILD.json"), receipt.to_string()).unwrap();
    pack(root, &source, name, n)
}
#[cfg(not(target_os = "macos"))]
fn assert_rejected(root: &Path, source: &Path, build: u64, reason: &str) {
    let stage = root.join("updates").join("must-not-exist");
    let result = Command::new(if cfg!(windows) { "python" } else { "python3" })
        .args(["scripts/release.py", "--app"])
        .arg(source)
        .args(["--build", &build.to_string(), "--out"])
        .arg(&stage)
        .output()
        .unwrap();
    assert!(!result.status.success());
    assert!(String::from_utf8_lossy(&result.stderr).contains(reason));
    assert!(!stage.exists());
}

#[test]
#[cfg(not(target_os = "macos"))]
fn reject_changed_ui_before_staging() {
    let sandbox = Scratch::new();
    let root = &sandbox.0;
    let n = bundled_version() + 1;
    prepare(root, "source", n);
    let source = root.join("source");
    let rejected = |reason: &str| assert_rejected(root, &source, n + 1, reason);
    fs::write(source.join("extension/app.js"), b"// Modified UI").unwrap();
    rejected("Modified extension/app.js");
    fs::remove_file(source.join("extension/app.js")).unwrap();
    rejected("Extension inventory changed");
    fs::write(source.join("extension/app.js"), b"// Test UI").unwrap();
    fs::write(source.join("extension/extra.js"), b"// Extra").unwrap();
    rejected("Extension inventory changed");
}

#[test]
#[cfg(not(target_os = "macos"))]
fn reject_changed_runtime_before_staging() {
    let sandbox = Scratch::new();
    let root = &sandbox.0;
    let n = bundled_version() + 1;
    prepare(root, "source", n);
    let source = root.join("source");
    let rejected = |reason: &str| assert_rejected(root, &source, n + 1, reason);
    let data = source.join("runtime/engine-data.bin");
    fs::write(&data, b"modified fixture").unwrap();
    rejected("Modified runtime/engine-data.bin");
    fs::remove_file(&data).unwrap();
    rejected("Runtime inventory changed");
    fs::write(&data, b"runtime fixture").unwrap();
    fs::write(source.join("runtime/unexpected.dll"), b"extra file").unwrap();
    rejected("Runtime inventory changed");
}

#[test]
#[cfg(not(target_os = "macos"))]
fn signed_activation_and_recovery() {
    let sandbox = Scratch::new();
    let root = &sandbox.0;
    let trust = key().verifying_key();
    let n = bundled_version() + 1;
    let stage = prepare(root, "first", n);
    assert_eq!(active(root, &trust).unwrap(), *root);
    let bytes = fs::read(stage.join("manifest.json")).unwrap();
    let sig = fs::read(stage.join("manifest.sig")).unwrap();
    assert!(verify(&bytes, &sig, &trust, n - 1).is_ok());
    assert!(verify(&bytes, &sig, &trust, n).is_err());
    let mut changed = bytes.clone();
    changed[2] ^= 1;
    assert!(verify(&changed, &sig, &trust, n - 1).is_err());
    assert_eq!(install(&stage, &trust).unwrap(), n);
    let old = active(root, &trust).unwrap();
    assert_ne!(&old, root);
    assert_eq!(
        fs::read_to_string(old.join(engine())).unwrap(),
        format!("Synthetic release {n}")
    );
    let stale = prepare(root, "same", n);
    assert!(install(&stale, &trust).is_err());
    let next = prepare(root, "second", n + 1);
    assert_eq!(install(&next, &trust).unwrap(), n + 1);
    let current = active(root, &trust).unwrap();
    assert_ne!(current, old);
    assert_ne!(&current, root);
    fs::write(current.join("extension/manifest.json"), b"[]").unwrap();
    assert_eq!(active(root, &trust).unwrap(), old);
    fs::write(old.join("runtime/unexpected.dll"), b"no").unwrap();
    assert_eq!(active(root, &trust).unwrap(), *root);
    assert_eq!(highest(&root.join("updates")).unwrap(), n + 1);
}
#[test]
#[cfg(not(target_os = "macos"))]
fn bad_payload_and_signed_wrong_target_never_activate() {
    let sandbox = Scratch::new();
    let root = &sandbox.0;
    let trust = key().verifying_key();
    let n = bundled_version() + 1;
    let stage = prepare(root, "modified", n);
    let mut content = fs::read(stage.join("payload.tar.gz")).unwrap();
    content[2] ^= 1;
    fs::write(stage.join("payload.tar.gz"), &content).unwrap();
    assert!(install(&stage, &trust).is_err());
    assert!(!stage.join("app").exists());
    let mut data: serde_json::Value =
        serde_json::from_slice(&fs::read(stage.join("manifest.json")).unwrap()).unwrap();
    data["os"] = serde_json::json!("wrong-os");
    let bytes = data.to_string();
    let sig = key().sign(bytes.as_bytes()).to_bytes();
    assert!(verify(bytes.as_bytes(), &sig, &trust, n - 1).is_err());
    assert_eq!(active(root, &trust).unwrap(), *root);
}

// Opt-in interoperability check for the full locally built distribution.
// It signs only ephemeral copies with a test-only key, outside release/.
#[test]
#[cfg(not(target_os = "macos"))]
#[ignore]
fn complete_portable_payload() {
    let sandbox = Scratch::new();
    let root = &sandbox.0;
    let trust = key().verifying_key();
    let n = bundled_version() + 1;
    let source = if std::env::var("ORLA_TEST_FORK").as_deref() == Ok("1") {
        Path::new("release/Orla-fork")
    } else if std::env::var("ORLA_TEST_DISTRIBUTION").as_deref() == Ok("1") {
        Path::new("release/Orla-Windows-x64")
    } else if std::env::var("ORLA_TEST_SAKURA").as_deref() == Ok("1") {
        Path::new("release/Orla-Sakura")
    } else {
        Path::new("release/Orla")
    };
    let stage = pack(root, source, "full", n);
    assert_eq!(install(&stage, &trust).unwrap(), n);
    let app = active(root, &trust).unwrap();
    assert_ne!(app, *root);
    assert!(app.join(engine()).is_file());
    assert!(app.join("extension/manifest.json").is_file());
    for file in ["rail.html", "panel.html", "sakura.png", "luar.png"] {
        let relative = Path::new("extension").join(file);
        assert_eq!(
            fs::read(app.join(&relative)).unwrap(),
            fs::read(source.join(&relative)).unwrap()
        );
    }
}
