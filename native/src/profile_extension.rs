//! Chromium indexes unpacked network rules inside the extension directory.
//! Two separate profile processes must not rewrite the same _metadata folder.
//! Keep the original location for Pessoal. Give each other profile a stable,
//! private extension path, retaining the packaged key and extension ID.
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, Error, ErrorKind, Write},
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
};
const REPARSE: u32 = 0x400;
fn invalid() -> Error {
    Error::new(
        ErrorKind::InvalidData,
        "Módulo de interface inválido. Confira a instalação do Orla.",
    )
}
fn checked_directory(dir: &Path) -> io::Result<()> {
    match fs::create_dir(dir) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == ErrorKind::AlreadyExists => {
            let meta = fs::symlink_metadata(dir)?;
            if !meta.is_dir() || meta.file_attributes() & REPARSE != 0 {
                return Err(invalid());
            }
            Ok(())
        }
        Err(e) => Err(e),
    }
}
fn valid_path(name: &str) -> bool {
    name.split('/').all(|part| {
        !part.is_empty()
            && part != "."
            && part != ".."
            && part != "_metadata"
            && !part.ends_with('.')
            && part
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'-' | b'_'))
    })
}
fn install(src: &Path, dest: &Path, hash: &str) -> io::Result<()> {
    match fs::symlink_metadata(dest) {
        Ok(meta) => {
            if !meta.is_file() || meta.file_attributes() & REPARSE != 0 {
                return Err(invalid());
            }
            if meta.len() == fs::metadata(src)?.len()
                && hex::encode(Sha256::digest(fs::read(dest)?)) == hash
            {
                return Ok(());
            }
        }
        Err(e) if e.kind() == ErrorKind::NotFound => (),
        Err(e) => return Err(e),
    }
    let bytes = fs::read(src)?;
    if hex::encode(Sha256::digest(&bytes)) != hash {
        return Err(invalid());
    }
    let tmp = dest.with_extension(format!("{}.new", std::process::id()));
    let mut out = fs::File::create_new(&tmp)?;
    let result = (|| {
        out.write_all(&bytes)?;
        out.sync_all()?;
        drop(out);
        fs::rename(&tmp, dest)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}
pub fn prepare(root: &Path, user: &Path) -> io::Result<PathBuf> {
    let src = root.join("extension");
    // Development builds without a release receipt have no trusted file list.
    if !root.join("BUILD.json").try_exists()? {
        return Ok(src);
    }
    let receipt: Value = serde_json::from_slice(&fs::read(root.join("BUILD.json"))?)?;
    let files = receipt["extensionFiles"].as_object().ok_or_else(invalid)?;
    let manifest = files
        .get("manifest.json")
        .and_then(Value::as_str)
        .ok_or_else(invalid)?;
    if files.keys().any(|s| !valid_path(s)) || !files.contains_key("inicio-orla.html") {
        return Err(invalid());
    }
    let dest = user.join("OrlaUI").join("extension");
    if dest.to_string_lossy().contains(',') {
        return Err(Error::other(
            "Escolha um caminho sem vírgulas para o perfil.",
        ));
    }
    fs::create_dir_all(user)?;
    let parent = dest.parent().ok_or_else(invalid)?;
    checked_directory(parent)?;
    checked_directory(&dest)?;
    let guard = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(parent.join("install.lock"))?;
    guard.lock()?;
    for (name, hash) in files {
        if name == "manifest.json" {
            continue;
        }
        let mut folder = dest.clone();
        if let Some((dirs, _)) = name.rsplit_once('/') {
            for part in dirs.split('/') {
                folder.push(part);
                checked_directory(&folder)?;
            }
        }
        install(
            &src.join(name),
            &dest.join(name),
            hash.as_str().ok_or_else(invalid)?,
        )?;
    }
    install(
        &src.join("manifest.json"),
        &dest.join("manifest.json"),
        manifest,
    )?;
    Ok(dest)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn paths_are_relative_and_exclude_browser_metadata() {
        for path in [
            "app.js",
            "rules/ads.json",
            "model/vocab.en-pt.spm",
            "orla-worker-0.4.1-983b.js",
        ] {
            assert!(valid_path(path))
        }
        for path in [
            "",
            "/absolute",
            "C:/file",
            "../outside",
            "scripts//script.js",
            "foo./file",
            "file:stream",
            "_metadata/auto",
            "a\\b",
        ] {
            assert!(!valid_path(path))
        }
    }
    #[test]
    fn profiles_keep_independent_rule_indexes() -> io::Result<()> {
        let root = std::env::temp_dir().join(format!(
            "orla-fresh-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&root)?;
        let src = root.join("extension");
        fs::create_dir_all(src.join("rules"))?;
        let mut index = serde_json::Map::new();
        for file in ["manifest.json", "inicio-orla.html", "rules/base.json"] {
            fs::write(src.join(file), file)?;
            index.insert(
                file.into(),
                Value::String(hex::encode(Sha256::digest(file.as_bytes()))),
            );
        }
        fs::create_dir(src.join("_metadata"))?;
        fs::write(src.join("_metadata/shared"), "personal")?;
        fs::write(
            root.join("BUILD.json"),
            serde_json::json!({"extensionFiles":index}).to_string(),
        )?;
        let study = prepare(&root, &root.join("estudo"))?;
        let work = prepare(&root, &root.join("trabalho"))?;
        assert_ne!(work, study);
        assert!(!study.join("_metadata").exists());
        fs::write(study.join("rules/base.json"), "bad")?;
        assert_eq!(prepare(&root, &root.join("estudo"))?, study);
        for dir in [study, work, src] {
            assert_eq!(
                fs::read_to_string(dir.join("rules/base.json"))?,
                "rules/base.json"
            );
        }
        fs::remove_dir_all(root)?;
        Ok(())
    }
}
