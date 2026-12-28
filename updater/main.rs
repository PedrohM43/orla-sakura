//! The signed channel is absent unless pinned by the release build.
use orla_release::{MAX_MANIFEST, Result, channel, directory, highest, install, read_manifest};
use std::{
    fs, io,
    path::{Path, PathBuf},
    process::Command,
};
fn fetch(url: &str, path: &Path, size: u64) -> Result<()> {
    if !url.starts_with("https://") || url.contains(['?', '#', '@']) {
        return Err("HTTPS release endpoint required".into());
    }
    let dest = fs::File::create_new(path)?;
    let curl = if cfg!(windows) {
        PathBuf::from(std::env::var_os("SystemRoot").ok_or("No system path")?)
            .join("System32/curl.exe")
    } else {
        PathBuf::from("/usr/bin/curl")
    };
    let mut command = Command::new(curl);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let status = command
        .args([
            "-q",
            "--fail",
            "--silent",
            "--show-error",
            "--proto",
            "=https",
            "--max-time",
            "600",
            "--max-filesize",
            &size.to_string(),
            "--url",
            url,
        ])
        .stdout(dest)
        .status()?;
    if !status.success() {
        return Err("Download failed".into());
    }
    Ok(())
}

fn run() -> Result<()> {
    let Some((base, key)) = channel()? else {
        return Err("Canal não configurado. Nenhuma conexão realizada.".into());
    };
    let dir = std::env::current_exe()?
        .parent()
        .ok_or("No install directory")?
        .join("updates");
    fs::create_dir_all(&dir)?;
    directory(&dir)?;
    if std::env::args().nth(1).as_deref() == Some("--daily") {
        let stamp = dir.join("last-check");
        if let Ok(meta) = fs::symlink_metadata(&stamp) {
            if !meta.is_file()
                || meta
                    .modified()?
                    .elapsed()
                    .map_or(true, |d| d.as_secs() < 86400)
            {
                return Ok(());
            }
            fs::remove_file(&stamp)?;
        }
        match fs::File::create_new(&stamp) {
            Ok(_) => (),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => return Ok(()),
            Err(e) => return Err(e.into()),
        }
    }

    let tmp = dir.join(format!(
        "stage-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)?
            .as_nanos()
    ));
    fs::create_dir(&tmp)?;
    let result = (|| -> Result<()> {
        for (name, limit) in [("manifest.json", MAX_MANIFEST), ("manifest.sig", 64)] {
            fetch(&format!("{base}/{name}"), &tmp.join(name), limit)?;
        }
        let manifest = read_manifest(&tmp, &key, highest(&dir)?)?;
        let url = format!("{base}/orla-{}.tar.gz", manifest.build);
        fetch(&url, &tmp.join("payload.tar.gz"), manifest.size)?;
        let version = install(&tmp, &key)?;
        println!("Versão {version} verificada. Feche todas as janelas e abra o Orla novamente.");
        Ok(())
    })();
    if result.is_err() && tmp.parent() == Some(dir.as_path()) && directory(&tmp).is_ok() {
        let _ = fs::remove_dir_all(&tmp);
    }
    result
}
fn main() {
    if let Err(e) = run() {
        eprintln!("{e}");
        std::process::exit(1);
    }
}
