//! Consistency check for the unpacked interface shared by all launchers.
//! A local receipt detects a broken or mixed installation. It cannot establish
//! the publisher's identity if the receipt itself is also replaced.
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{fs, io, path::Path};

fn invalid() -> io::Error {
    io::Error::new(
        io::ErrorKind::InvalidData,
        "Os arquivos da interface não correspondem ao pacote. Extraia o Orla em uma pasta nova ou repare a instalação.",
    )
}

fn metadata(path: &Path) -> io::Result<fs::Metadata> {
    let meta = fs::symlink_metadata(path)?;
    if meta.is_symlink() {
        return Err(invalid());
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return Err(invalid());
        }
    }
    Ok(meta)
}

pub(crate) fn valid_path(name: &str) -> bool {
    name.split('/').all(|part| {
        !part.is_empty()
            && !part.eq_ignore_ascii_case("_metadata")
            && !part.ends_with('.')
            && part
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'-' | b'_'))
    })
}

fn check(root: &Path) -> io::Result<()> {
    let receipt = root.join("BUILD.json");
    let info = metadata(&receipt)?;
    if !info.is_file() || info.len() > 4 * 1024 * 1024 {
        return Err(invalid());
    }
    let mut record: Value = serde_json::from_slice(&fs::read(receipt)?)?;
    let manifest = record["manifestHash"]
        .as_str()
        .ok_or_else(invalid)?
        .to_owned();
    let files = record["extensionFiles"]
        .as_object_mut()
        .ok_or_else(invalid)?;
    if !["manifest.json", "inicio-orla.html", "worker.js", "app.js"]
        .iter()
        .all(|key| files.contains_key(*key))
        || files["manifest.json"] != manifest
    {
        return Err(invalid());
    }
    let base = root.join("extension");
    if !metadata(&base)?.is_dir() {
        return Err(invalid());
    }
    let mut folders = vec![(base, String::new())];
    while let Some((folder, prefix)) = folders.pop() {
        for item in fs::read_dir(folder)? {
            let item = item?;
            let info = metadata(&item.path())?;
            let part = item.file_name().into_string().map_err(|_| invalid())?;
            // Chromium writes and refreshes its own rule indexes here.
            if prefix.is_empty() && part == "_metadata" && info.is_dir() {
                continue;
            }
            let name = format!("{prefix}{part}");
            if !valid_path(&name) {
                return Err(invalid());
            }
            if info.is_dir() {
                folders.push((item.path(), format!("{name}/")));
            } else if info.is_file() {
                let expected = files.remove(&name).ok_or_else(invalid)?;
                let mut digest = Sha256::new();
                io::copy(&mut fs::File::open(item.path())?, &mut digest)?;
                if expected != hex::encode(digest.finalize()) {
                    return Err(invalid());
                }
            } else {
                return Err(invalid());
            }
        }
    }
    if !files.is_empty() {
        return Err(invalid());
    }
    Ok(())
}

pub fn verify(root: &Path) -> io::Result<()> {
    check(root).map_err(|_| invalid())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn receipt_requires_exact_extension_and_ignores_chromium_index() -> io::Result<()> {
        let root = std::env::temp_dir().join(format!(
            "orla-receipt-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&root)?;
        let ext = root.join("extension");
        fs::create_dir_all(ext.join("rules"))?;
        let mut files = serde_json::Map::new();
        for file in [
            "manifest.json",
            "inicio-orla.html",
            "worker.js",
            "app.js",
            "rules/local.json",
        ] {
            fs::write(ext.join(file), file)?;
            files.insert(
                file.into(),
                Value::String(hex::encode(Sha256::digest(file.as_bytes()))),
            );
        }
        assert!(verify(&root).is_err());
        let receipt =
            serde_json::json!({"extensionFiles":files,"manifestHash":files["manifest.json"]});
        fs::write(root.join("BUILD.json"), receipt.to_string())?;
        verify(&root)?;
        fs::create_dir(ext.join("_metadata"))?;
        fs::write(ext.join("_metadata/index"), "generated")?;
        verify(&root)?;
        fs::write(ext.join("extra.js"), "extra")?;
        assert!(verify(&root).is_err());
        fs::remove_file(ext.join("extra.js"))?;
        let worker = ext.join("worker.js");
        fs::write(&worker, "changed")?;
        assert!(verify(&root).is_err());
        fs::remove_file(&worker)?;
        assert!(verify(&root).is_err());
        #[cfg(unix)]
        {
            let outside = root.join("worker.js");
            fs::write(&outside, "worker.js")?;
            std::os::unix::fs::symlink(outside, &worker)?;
            assert!(verify(&root).is_err());
        }
        fs::remove_dir_all(root)
    }
}
