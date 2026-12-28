//! Signed, side-by-side engine and UI releases. No in-place modification of
//! the bootstrap, the running browser or any profile directory.
use ed25519_dalek::{Signature, VerifyingKey};
use flate2::read::GzDecoder;
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashSet},
    env, fs,
    io::{self, Read},
    path::{Path, PathBuf},
};

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
pub const MAX_MANIFEST: u64 = 8192;
const MAX_FILES: usize = 12000;
const MAX_UNPACKED: u64 = 3 * 1024 * 1024 * 1024;
const MAX_PACKAGE: u64 = 1024 * 1024 * 1024;

pub fn bundled_version() -> u64 {
    option_env!("ORLA_BUILD")
        .and_then(|s| s.parse().ok())
        .filter(|n| *n > 0)
        .unwrap_or(1)
}

// Both components are fixed at build time. Runtime environment variables and
// the release directory cannot supply an alternate trust anchor.
pub fn channel() -> Result<Option<(&'static str, VerifyingKey)>> {
    match (
        option_env!("ORLA_RELEASE_URL"),
        option_env!("ORLA_RELEASE_KEY"),
    ) {
        (None, None) => Ok(None),
        (Some(base), Some(key))
            if !cfg!(target_os = "macos")
                && base.starts_with("https://")
                && !base.contains(['?', '#', '@']) =>
        {
            let bytes: [u8; 32] = hex::decode(key)?
                .try_into()
                .map_err(|_| "Invalid public key length")?;
            let key = VerifyingKey::from_bytes(&bytes)?;
            if key.is_weak() {
                return Err("Invalid release key".into());
            }
            Ok(Some((base.trim_end_matches('/'), key)))
        }
        _ => Err("Invalid or unsupported release configuration".into()),
    }
}

#[derive(Debug)]
pub struct Manifest {
    pub build: u64,
    pub size: u64,
    package: [u8; 32],
    tree: [u8; 32],
}

pub fn verify(bytes: &[u8], sig: &[u8], key: &VerifyingKey, current: u64) -> Result<Manifest> {
    if bytes.len() as u64 > MAX_MANIFEST || sig.len() != 64 {
        return Err("Invalid manifest length".into());
    }
    key.verify_strict(bytes, &Signature::from_slice(sig)?)?;
    let doc: serde_json::Value = serde_json::from_slice(bytes)?;
    if doc["format"] != 1
        || doc["product"] != "orla"
        || doc["os"] != env::consts::OS
        || doc["arch"] != env::consts::ARCH
    {
        return Err("Wrong release target or format".into());
    }
    let build = doc["build"]
        .as_u64()
        .filter(|n| *n > current)
        .ok_or("Stale or missing build")?;
    let size = doc["size"]
        .as_u64()
        .filter(|n| (1..=MAX_PACKAGE).contains(n))
        .ok_or("Invalid size")?;
    fn digest(value: &serde_json::Value) -> Result<[u8; 32]> {
        hex::decode(value.as_str().ok_or("Missing hash")?)?
            .try_into()
            .map_err(|_| "Invalid hash length".into())
    }
    Ok(Manifest {
        build,
        size,
        package: digest(&doc["sha256"])?,
        tree: digest(&doc["tree_sha256"])?,
    })
}

fn metadata(p: &Path) -> Result<fs::Metadata> {
    let info = fs::symlink_metadata(p)?;
    if info.is_symlink() {
        return Err("Link not allowed".into());
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if info.file_attributes() & 0x400 != 0 {
            return Err("Reparse point not allowed".into());
        }
    }
    Ok(info)
}
pub fn directory(p: &Path) -> Result<()> {
    if !metadata(p)?.is_dir() {
        return Err("Expected a directory".into());
    }
    Ok(())
}
fn read_small(p: &Path, limit: u64) -> Result<Vec<u8>> {
    let info = metadata(p)?;
    if !info.is_file() || info.len() > limit {
        return Err("Invalid metadata file".into());
    }
    let mut bytes = Vec::new();
    fs::File::open(p)?.take(limit + 1).read_to_end(&mut bytes)?;
    Ok(bytes)
}
pub fn read_manifest(dir: &Path, key: &VerifyingKey, current: u64) -> Result<Manifest> {
    directory(dir)?;
    verify(
        &read_small(&dir.join("manifest.json"), MAX_MANIFEST)?,
        &read_small(&dir.join("manifest.sig"), 64)?,
        key,
        current,
    )
}

fn sha(path: &Path) -> Result<[u8; 32]> {
    let mut input = fs::File::open(path)?;
    let mut digest = Sha256::new();
    io::copy(&mut input, &mut digest)?;
    Ok(digest.finalize().into())
}

fn valid(name: &str) -> bool {
    if name.len() > 220 || name.split('/').count() > 14 || !name.is_ascii() {
        return false;
    }
    if !matches!(
        name.split('/').next(),
        Some(
            "runtime"
                | "extension"
                | "licenses"
                | "docs"
                | "BUILD.json"
                | "NOTICE.md"
                | "README.md"
        )
    ) {
        return false;
    }
    name.split('/').all(|s| {
        if s.is_empty()
            || s.ends_with([' ', '.'])
            || s.starts_with(' ')
            || s.eq_ignore_ascii_case("_metadata")
            || !s
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"_-.@() +~".contains(&b))
        {
            return false;
        }
        let base = s
            .split('.')
            .next()
            .unwrap_or("")
            .trim_end()
            .to_ascii_uppercase();
        !matches!(base.as_str(), "CON" | "PRN" | "NUL" | "AUX")
            && !((base.starts_with("COM") || base.starts_with("LPT"))
                && base.len() == 4
                && base.as_bytes()[3].is_ascii_digit())
    })
}

fn check_tree(root: &Path, manifest: &Manifest) -> Result<()> {
    directory(root)?;
    let mut pending = vec![root.to_owned()];
    let mut files = BTreeMap::new();
    let mut names = HashSet::new();
    let mut total = 0u64;
    while let Some(dir) = pending.pop() {
        for entry in fs::read_dir(dir)? {
            let path = entry?.path();
            let rel = path.strip_prefix(root)?.to_str().ok_or("Invalid path")?;
            #[cfg(windows)]
            let normalized = rel.replace('\\', "/");
            #[cfg(windows)]
            let rel = normalized.as_str();
            let info = metadata(&path)?;
            // Chromium generates its own declarative rule cache here on first use.
            if rel == "extension/_metadata" && info.is_dir() {
                continue;
            }
            if !valid(rel) || !names.insert(rel.to_ascii_lowercase()) || names.len() > MAX_FILES * 2
            {
                return Err("Unexpected entry".into());
            }
            if info.is_dir() {
                pending.push(path);
                continue;
            }
            total = total.checked_add(info.len()).ok_or("Size overflow")?;
            if !info.is_file() || files.len() >= MAX_FILES || total > MAX_UNPACKED {
                return Err("File limit exceeded".into());
            }
            #[cfg(unix)]
            let executable = {
                use std::os::unix::fs::PermissionsExt;
                let mode = info.permissions().mode();
                if mode & 0o7022 != 0 {
                    return Err("Unsafe file mode".into());
                }
                u8::from(mode & 0o111 != 0)
            };
            #[cfg(not(unix))]
            let executable = 0u8;
            files.insert(rel.to_owned(), (info.len(), executable, path));
        }
    }
    let engine = if cfg!(windows) {
        "runtime/chrome.exe"
    } else {
        "runtime/chrome"
    };
    if !files.contains_key("extension/manifest.json") || !files.contains_key(engine) {
        return Err("Incomplete browser payload".into());
    }
    #[cfg(unix)]
    if files[engine].1 == 0 {
        return Err("Browser is not executable".into());
    }
    let mut tree = Sha256::new();
    for (name, (size, executable, path)) in files {
        tree.update(name.as_bytes());
        tree.update([0, executable]);
        tree.update(size.to_le_bytes());
        tree.update(sha(&path)?);
    }
    if tree.finalize()[..] != manifest.tree[..] {
        return Err("Installed tree does not match signed metadata".into());
    }
    Ok(())
}

// Only regular files in a fresh directory. No symlinks, ownership, xattrs,
// executable bits from ambient umask or generic archive extraction.
fn expand(package: &Path, root: &Path) -> Result<()> {
    fs::create_dir(root)?;
    let mut archive = tar::Archive::new(GzDecoder::new(fs::File::open(package)?));
    let mut names = HashSet::new();
    let mut total = 0u64;
    for item in archive.entries()? {
        let mut item = item?;
        let name = std::str::from_utf8(&item.path_bytes())?.to_owned();
        if item.header().entry_type() != tar::EntryType::Regular
            || !valid(&name)
            || !names.insert(name.to_ascii_lowercase())
            || names.len() > MAX_FILES
        {
            return Err("Unsafe archive member".into());
        }
        let size = item.size();
        total = total.checked_add(size).ok_or("Size overflow")?;
        if total > MAX_UNPACKED {
            return Err("Uncompressed size limit exceeded".into());
        }
        let path = root.join(&name);
        fs::create_dir_all(path.parent().ok_or("No parent")?)?;
        let mut output = fs::File::create_new(&path)?;
        if io::copy(&mut item, &mut output)? != size {
            return Err("Truncated package".into());
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = if item.header().mode()? & 0o111 != 0 {
                0o755
            } else {
                0o644
            };
            output.set_permissions(fs::Permissions::from_mode(mode))?;
        }
        output.sync_all()?;
    }
    Ok(())
}

pub fn highest(updates: &Path) -> Result<u64> {
    Ok(candidates(updates)?
        .into_iter()
        .max()
        .unwrap_or_else(bundled_version))
}
fn candidates(updates: &Path) -> Result<Vec<u64>> {
    if !updates.try_exists()? {
        return Ok(Vec::new());
    }
    directory(updates)?;
    let mut builds = vec![];
    for item in fs::read_dir(updates)? {
        let name = item?.file_name();
        if let Some(n) = name
            .to_str()
            .and_then(|s| s.strip_prefix("release-"))
            .and_then(|s| s.parse::<u64>().ok())
        {
            if n > bundled_version() && name.to_str() == Some(&format!("release-{n}")) {
                builds.push(n);
            }
        }
    }
    builds.sort_unstable_by(|a, b| b.cmp(a));
    Ok(builds)
}

// The atomic directory rename is the only commit. A failed download,
// extraction or verification remains outside the candidate namespace.
pub fn install(stage: &Path, key: &VerifyingKey) -> Result<u64> {
    let updates = stage.parent().ok_or("Missing updates directory")?;
    if !stage
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|s| s.starts_with("stage-"))
    {
        return Err("Wrong installation stage".into());
    }
    let manifest = read_manifest(stage, key, highest(updates)?)?;
    let package = stage.join("payload.tar.gz");
    let info = metadata(&package)?;
    if !info.is_file() || info.len() != manifest.size || sha(&package)? != manifest.package {
        return Err("Invalid signed payload".into());
    }
    let app = stage.join("app");
    expand(&package, &app)?;
    check_tree(&app, &manifest)?;
    fs::remove_file(package)?;
    if manifest.build <= highest(updates)? {
        return Err("Release superseded".into());
    }
    fs::rename(stage, updates.join(format!("release-{}", manifest.build)))?;
    #[cfg(unix)]
    fs::File::open(updates)?.sync_all()?;
    Ok(manifest.build)
}

pub fn active(bootstrap: &Path, key: &VerifyingKey) -> Result<PathBuf> {
    let updates = bootstrap.join("updates");
    for n in candidates(&updates)? {
        let dir = updates.join(format!("release-{n}"));
        if let Ok(manifest) = read_manifest(&dir, key, bundled_version()) {
            let app = dir.join("app");
            if manifest.build == n && check_tree(&app, &manifest).is_ok() {
                return Ok(app);
            }
        }
    }
    Ok(bootstrap.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_portable_payload_names() {
        assert!(valid("extension/model/EN-PT/a.0.bin"));
        assert!(valid("runtime/chrome.exe"));
        assert!(valid("runtime/locales/pt-BR.pak"));
        for path in [
            "",
            "../app",
            "runtime/../Orla",
            "runtime/CON.txt",
            "runtime/.",
            "runtime/. /A",
            "/runtime/a",
            "runtime/aux.DLL",
            "runtime/a:",
            "runtime/invalid.",
            "runtime//a",
            "extension/_metadata/cache",
            "Orla.exe",
            "profiles/user",
            "updates/latest",
        ] {
            assert!(!valid(path), "{path}");
        }
    }

    #[test]
    fn signed_metadata_still_requires_recognized_fields() {
        use ed25519_dalek::{Signer, SigningKey};
        let sk = SigningKey::from_bytes(&[27; 32]);
        let key = sk.verifying_key();
        let good = serde_json::json!({"format":1,"product":"orla","os":env::consts::OS,"arch":env::consts::ARCH,"size":55,"build":2,"sha256":"00".repeat(32),"tree_sha256":"33".repeat(32)});
        for name in [
            "format",
            "product",
            "os",
            "arch",
            "size",
            "build",
            "sha256",
            "tree_sha256",
        ] {
            let mut doc = good.clone();
            doc.as_object_mut().unwrap().remove(name);
            let bytes = doc.to_string();
            assert!(
                verify(
                    bytes.as_bytes(),
                    &sk.sign(bytes.as_bytes()).to_bytes(),
                    &key,
                    1
                )
                .is_err()
            );
        }
    }
}
