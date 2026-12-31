#![cfg_attr(windows, windows_subsystem = "windows")]
// Deliberately accepts no arbitrary Chromium switches or executable names.
mod integrity;
#[cfg(windows)]
mod network;
#[cfg(windows)]
mod private_start;
#[cfg(windows)]
mod profile_extension;
#[cfg(any(windows, target_os = "linux", test))]
mod startup;
use serde_json::{Value, json};
use std::{
    env, fs,
    io::{self, Write},
    path::{Path, PathBuf},
    process::Command,
};
fn profile_name(arg: &str) -> io::Result<&str> {
    match arg {
        "pessoal" | "trabalho" | "estudo" => Ok(arg),
        _ => Err(io::Error::other("Perfil inválido")),
    }
}
fn initial(path: &Path, data: Value) -> io::Result<()> {
    if path.exists() {
        return Ok(());
    }
    let mut tmp = path.to_path_buf();
    tmp.set_extension(format!("{}.new", std::process::id()));
    let mut f = fs::File::create_new(&tmp)?;
    f.write_all(data.to_string().as_bytes())?;
    f.sync_all()?;
    drop(f);
    // Never replace an existing profile, even when two launchers race.
    let result = fs::hard_link(&tmp, path);
    fs::remove_file(&tmp)?;
    match result {
        Err(e) if e.kind() != io::ErrorKind::AlreadyExists => Err(e),
        _ => Ok(()),
    }
}
// Chrome themes are independent, declarative extensions. Chromium writes
// Cached Theme.pak alongside their manifest, so keep it outside the immutable
// application files. Seed once per profile and respect later theme changes.
fn initial_frame(user: &Path) -> io::Result<Option<PathBuf>> {
    let first = user.join("Orla-Sakura-Frame");
    let upgraded = user.join("Orla-Sakura-Frame-1.1");
    if first.to_string_lossy().contains(',') || upgraded.try_exists()? {
        return Ok(None);
    }
    let prefs: Value = serde_json::from_slice(&fs::read(user.join("Default/Preferences"))?)?;
    let id = prefs
        .pointer("/extensions/theme/id")
        .and_then(Value::as_str);
    let dir = if first.try_exists()? {
        // Only an unchanged, currently selected, built-in 1.0 frame gets
        // the accent. Never modify Preferences, a theme pack or its cache.
        let active = prefs
            .pointer("/extensions/theme/pack")
            .and_then(Value::as_str);
        if active.map(Path::new) != Some(first.as_path())
            || !matches!(id, Some(s) if s.len()==32 && s.bytes().all(|v| (b'a'..=b'p').contains(&v)))
        {
            return Ok(None);
        }
        let old = first.join("manifest.json");
        if !fs::symlink_metadata(&old)?.is_file() || fs::metadata(&old)?.len() > 8192 {
            return Ok(None);
        }
        let previous: Value = serde_json::from_slice(&fs::read(&old)?)?;
        use sha2::{Digest, Sha256};
        if hex::encode(Sha256::digest(serde_json::to_vec(&previous)?))
            != "11ffa202c60ce5600133f420e8b235d794c92a57c80d0e63b78136f5f0bafb07"
        {
            return Ok(None);
        }
        upgraded
    } else if matches!(id, None | Some("") | Some("user_color_theme_id")) {
        first
    } else {
        return Ok(None);
    };
    let manifest: Value = serde_json::from_str(include_str!("../../assets/sakura-frame.json"))?;
    fs::create_dir(&dir)?;
    let mut tab = fs::File::create_new(dir.join("tab.png"))?;
    tab.write_all(include_bytes!("../../assets/sakura-tab.png"))?;
    tab.sync_all()?;
    initial(&dir.join("manifest.json"), manifest)?;
    Ok(Some(dir))
}
fn data_home() -> io::Result<PathBuf> {
    let var = if cfg!(windows) {
        "LOCALAPPDATA"
    } else {
        "HOME"
    };
    let root =
        PathBuf::from(env::var_os(var).ok_or_else(|| io::Error::other("Sem pasta do usuário"))?);
    #[cfg(windows)]
    return Ok(root.join(startup::windows_root(cfg!(feature = "spaces-preview"))?));
    #[cfg(not(windows))]
    if cfg!(target_os = "macos") {
        Ok(root.join("Library/Application Support/Orla"))
    } else {
        Ok(root.join(".config/orla"))
    }
}
fn run() -> io::Result<()> {
    #[cfg(target_os = "linux")]
    {
        unsafe extern "C" {
            fn geteuid() -> u32;
        }
        // SAFETY: geteuid takes no arguments and only reads process identity.
        if unsafe { geteuid() } == 0 {
            return Err(io::Error::other(
                "Abra o Orla com uma conta comum do Linux, sem sudo. O isolamento do Chromium precisa estar ativo.",
            ));
        }
    }
    let exe = env::current_exe()?;
    let bootstrap = exe
        .parent()
        .ok_or_else(|| io::Error::other("Instalação sem pasta"))?;
    let channel = orla_release::channel().map_err(|e| io::Error::other(e.to_string()))?;
    let active = match &channel {
        Some((_, key)) => {
            orla_release::active(bootstrap, key).map_err(|e| io::Error::other(e.to_string()))?
        }
        None => bootstrap.to_owned(),
    };
    let root = active.as_path();
    let engine = if cfg!(windows) {
        "runtime/chrome.exe"
    } else if cfg!(target_os = "macos") {
        if root.join("runtime/Orla.app/Contents/MacOS/Orla").is_file() {
            "runtime/Orla.app/Contents/MacOS/Orla"
        } else {
            "runtime/Chromium.app/Contents/MacOS/Chromium"
        }
    } else {
        "runtime/chrome"
    };
    let ext = root.join("extension");
    if !ext.join("manifest.json").is_file()
        || !root.join(engine).is_file()
        || ext.to_string_lossy().contains(',')
    {
        return Err(io::Error::other(
            "Instalação incompleta ou caminho com vírgula. Extraia a pasta inteira.",
        ));
    }
    integrity::verify(root)?;
    let arg = env::args().nth(1).unwrap_or_else(|| "pessoal".into());
    #[cfg(windows)]
    if arg == "--preparar-rede" {
        return network::prepare(root).map(|_| ());
    }
    let profile = profile_name(&arg)?;
    #[cfg(windows)]
    if let Err(error) = network::prepare(root) {
        // Chromium still applies the feature and its own platform checks on
        // read-only media, other engine builds and managed installations.
        eprintln!("Orla: {error}");
    }
    let user = data_home()?.join(profile);
    #[cfg(windows)]
    let ext = if profile == "pessoal" {
        ext
    } else {
        profile_extension::prepare(root, &user)?
    };
    let default = user.join("Default");
    fs::create_dir_all(&default)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&user, fs::Permissions::from_mode(0o700))?;
    }
    let mut prefs: Value = serde_json::from_str(include_str!("../../core/preferences.json"))?;
    if profile == "trabalho" {
        prefs["vertical_tabs"]["enabled"] = json!(true);
    }
    prefs["profile"]["name"] = json!(match profile {
        "trabalho" => "Trabalho",
        "estudo" => "Estudo",
        _ => "Pessoal",
    });
    initial(&default.join("Preferences"), prefs)?;
    initial(
        &user.join("Local State"),
        serde_json::from_str(include_str!("../../core/local-state.json"))?,
    )?;
    let mut extensions = ext.display().to_string();
    // The extension inventory above covers both manifests and all code.
    // Use the verified tree for the independent uBO extension, including
    // secondary profiles where the Orla UI is copied for DNR indexing.
    let origin = root.join("extension").join("ublock");
    #[cfg(any(windows, target_os = "linux"))]
    let use_landing = startup::use_landing(&default);
    #[cfg(windows)]
    let _prepare = private_start::prepare(root, &user, &ext, &origin);
    if origin.join("manifest.json").is_file() {
        extensions.push(',');
        extensions.push_str(&origin.display().to_string());
    }
    if let Ok(Some(frame)) = initial_frame(&user) {
        extensions.push(',');
        extensions.push_str(&frame.display().to_string());
    }
    let mut cmd = Command::new(root.join(engine));
    cmd.current_dir(root.join("runtime"))
        .arg(format!("--user-data-dir={}", user.display()))
        .arg(format!("--load-extension={extensions}"))
        .args(serde_json::from_str::<Vec<String>>(include_str!(
            "../../core/flags.json"
        ))?);
    // During startup the engine can navigate before --load-extension has
    // finished. Use one ordinary local document and let the ready extension
    // replace it. Never request a privileged URL from the command line.
    #[cfg(any(windows, target_os = "linux"))]
    {
        let landing = ext.join("inicio-orla.html");
        if landing.is_file() && use_landing {
            cmd.arg(landing);
        }
    }
    #[cfg(not(target_os = "linux"))]
    cmd.spawn()?;
    #[cfg(target_os = "linux")]
    {
        let mut child = cmd.spawn()?;
        std::thread::sleep(std::time::Duration::from_millis(400));
        if child.try_wait()?.is_some_and(|status| !status.success()) {
            return Err(io::Error::other(
                "O Chromium encerrou ao iniciar. Confira a mensagem acima, a sessão gráfica, as bibliotecas e o suporte ao sandbox da distribuição.",
            ));
        }
    }
    // Disabled in builds without a pinned release channel. Never block startup
    // or pass profile information to the verifier.
    if channel.is_some() {
        let path = bootstrap.join(if cfg!(windows) {
            "orla-update.exe"
        } else {
            "orla-update"
        });
        let mut check = Command::new(path);
        check.current_dir(bootstrap).arg("--daily");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            check.creation_flags(0x08000000);
        }
        let _ = check.spawn();
    }
    Ok(())
}
fn main() {
    if let Err(e) = run() {
        eprintln!("Orla: {e}");
        #[cfg(windows)]
        {
            #[link(name = "user32")]
            unsafe extern "system" {
                fn MessageBoxW(
                    hwnd: usize,
                    text: *const u16,
                    caption: *const u16,
                    kind: u32,
                ) -> i32;
            }
            let msg: Vec<_> = format!("Não foi possível iniciar o Orla.\n{e}\0")
                .encode_utf16()
                .collect();
            let title: Vec<_> = "Orla\0".encode_utf16().collect();
            unsafe {
                MessageBoxW(0, msg.as_ptr(), title.as_ptr(), 16);
            }
        }
        std::process::exit(1);
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_upgrade_the_active_unmodified_default_frame() {
        let root = env::temp_dir().join(format!("orla-frame-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        fs::create_dir(root.join("Default")).unwrap();
        let file = root.join("Default/Preferences");
        fs::write(&file, "{}").unwrap();
        let old = initial_frame(&root).unwrap().unwrap();
        assert!(old.join("tab.png").is_file());
        assert!(initial_frame(&root).unwrap().is_none());
        let prefs = json!({"extensions":{"theme":{"id":"a".repeat(32),"pack":old}}});
        let old_manifest = old.join("manifest.json");
        fs::write(&file, prefs.to_string()).unwrap();
        assert!(initial_frame(&root).unwrap().is_none());
        fs::write(
            &old_manifest,
            include_bytes!("../../tests/fixtures/sakura-frame-1.0.json"),
        )
        .unwrap();
        fs::write(&file, "{}").unwrap(); // user returned to the system theme
        assert!(initial_frame(&root).unwrap().is_none());
        fs::write(&file, prefs.to_string()).unwrap();
        let new = initial_frame(&root).unwrap().unwrap();
        assert_ne!(new, old);
        assert_eq!(fs::read_to_string(&file).unwrap(), prefs.to_string());
        assert!(initial_frame(&root).unwrap().is_none());
        assert!(new.join("tab.png").is_file());
        fs::remove_dir_all(&root).unwrap();
    }
    #[test]
    fn profiles_do_not_escape() {
        assert!(profile_name("../").is_err());
        assert!(profile_name("--no-sandbox").is_err());
        assert!(profile_name("pessoal").is_ok());
    }
    #[test]
    fn never_overwrite() {
        let dir = env::temp_dir().join(format!("orla-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let f = dir.join("Preferences");
        initial(&f, json!(1)).unwrap();
        initial(&f, json!(2)).unwrap();
        assert_eq!(fs::read_to_string(&f).unwrap(), "1");
        fs::remove_file(f).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
