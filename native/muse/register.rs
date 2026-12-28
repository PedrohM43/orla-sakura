//! Per-user activation, only from the standalone helper. Browser startup and
//! native messaging never call this installer. Refuse to replace other copies.
use crate::ORIGIN;
use std::env;
use std::fs;
use std::io::{self, IsTerminal, Write};
use std::path::{Path, PathBuf};

const HOST: &str = "org.orla.muse";
const PROFILES: [&str; 3] = ["pessoal", "trabalho", "estudo"];

fn profile_dir(root: &Path, profile: &str) -> io::Result<PathBuf> {
    if !PROFILES.contains(&profile) || !root.is_absolute() {
        return Err(io::Error::other("Perfil ou diretório inválido."));
    }
    let data = if cfg!(windows) {
        root.join("Orla")
    } else if cfg!(target_os = "macos") {
        root.join("Library/Application Support/Orla").join(profile)
    } else {
        root.join(".config/orla").join(profile)
    };
    Ok(data.join("NativeMessagingHosts"))
}

fn manifest(exe: &Path) -> io::Result<String> {
    let exe = exe
        .to_str()
        .ok_or_else(|| io::Error::other("O caminho precisa estar em UTF-8."))?;
    Ok(serde_json::json!({
        "name":HOST, "description":"Orla · Muse Spark", "type":"stdio",
        "path":exe, "allowed_origins":[ORIGIN]
    })
    .to_string())
}

#[cfg(windows)]
fn registry(path: &Path, add: bool) -> io::Result<()> {
    let system =
        env::var_os("SystemRoot").ok_or_else(|| io::Error::other("SystemRoot ausente."))?;
    let ps = PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    if !ps.is_absolute() {
        return Err(io::Error::other("SystemRoot inválido."));
    }
    // No user input is interpolated as a command. No elevation or global key.
    let ok = std::process::Command::new(ps)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            include_str!("register.ps1"),
        ])
        .env("ORLA_MUSE_MANIFEST", path)
        .env("ORLA_MUSE_MODE", if add { "add" } else { "remove" })
        .stdin(std::process::Stdio::null())
        .status()?
        .success();
    if !ok {
        return Err(io::Error::other(
            "Registro indisponível ou em uso por outra instalação.",
        ));
    }
    Ok(())
}

fn change(
    dir: &Path,
    exe: &Path,
    add: bool,
    registry: impl FnOnce(&Path, bool) -> io::Result<()>,
) -> io::Result<()> {
    let file = dir.join(format!("{HOST}.json"));
    let data = manifest(exe)?;
    if dir.is_symlink() || file.is_symlink() {
        return Err(io::Error::other("Não use links na configuração do Muse."));
    }
    let exists = file.try_exists()?;
    if exists
        && (fs::metadata(&file)?.len() != data.len() as u64 || fs::read_to_string(&file)? != data)
    {
        return Err(io::Error::other(
            "Outra instalação está ativa. Desative-a pela pasta original.",
        ));
    }
    if add && !exists {
        fs::create_dir_all(dir)?;
        let mut writer = fs::File::create_new(&file)?;
        writer.write_all(data.as_bytes())?;
        writer.sync_all()?;
    }
    if let Err(e) = registry(&file, add) {
        if add && !exists {
            let _ = fs::remove_file(&file);
        }
        return Err(e);
    }
    if !add && exists {
        fs::remove_file(file)?;
    }
    Ok(())
}

fn install(add: bool, profile: &str) -> io::Result<()> {
    let root = env::var_os(if cfg!(windows) {
        "LOCALAPPDATA"
    } else {
        "HOME"
    })
    .ok_or_else(|| io::Error::other("Diretório do usuário ausente."))?;
    let dir = profile_dir(Path::new(&root), profile)?;
    #[cfg(unix)]
    let registry = |_: &Path, _: bool| Ok(());
    change(&dir, &env::current_exe()?, add, registry)?;
    println!(
        "{}",
        if add {
            "Canal ativado. No painel Muse, escolha API e conecte."
        } else {
            "Canal desativado. Feche qualquer sessão já aberta no painel."
        }
    );
    Ok(())
}

pub fn cli(args: &[String]) -> io::Result<()> {
    let interactive = args.is_empty() && io::stdin().is_terminal();
    if interactive {
        println!(
            "Orla · Muse Spark\n\nAtive o canal do seu usuário para receber respostas no painel.\nO serviço é opcional e a Meta pode cobrar pelo uso da API.\nNenhuma chave é solicitada durante a instalação.\n"
        );
        #[cfg(unix)]
        println!(
            "O menu afeta apenas o perfil pessoal. Para outro perfil, use --ativar trabalho ou --ativar estudo."
        );
        println!("1   Ativar\n2   Desativar\nEnter   Sair");
        let mut input = String::new();
        io::stdin().read_line(&mut input)?;
        let result = match input.trim() {
            "1" => install(true, "pessoal"),
            "2" => install(false, "pessoal"),
            _ => return Ok(()),
        };
        if let Err(e) = &result {
            eprintln!("Orla: {e}");
        }
        println!("\nPressione Enter para fechar.");
        io::stdin().read_line(&mut input)?;
        return result;
    }
    match args.first().map(String::as_str) {
        Some("--ativar" | "--desativar") if args.len() <= 2 => install(
            args[0] == "--ativar",
            args.get(1).map_or("pessoal", String::as_str),
        ),
        _ => {
            println!("Uso: orla-muse --ativar | --desativar [pessoal | trabalho | estudo]");
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scoped_registration_and_refusal_to_overwrite() {
        let root = env::temp_dir().join(format!("orla-muse-test-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        assert!(profile_dir(&root, "../").is_err());
        let dir = profile_dir(&root, "estudo").unwrap();
        let exe = root.join("orla-muse");
        let ok = |_: &Path, _: bool| Ok(());
        let path = dir.join("org.orla.muse.json");
        assert!(change(&dir, &exe, true, |_, _| Err(io::Error::other("blocked"))).is_err());
        assert!(!path.exists());
        change(&dir, &exe, true, ok).unwrap();
        change(&dir, &exe, true, ok).unwrap();
        let v: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(v["allowed_origins"], serde_json::json!([ORIGIN]));
        assert!(change(&dir, &root.join("other"), false, ok).is_err());
        assert!(change(&dir, &root.join("other"), true, ok).is_err());
        change(&dir, &exe, false, ok).unwrap();
        assert!(!path.exists());
        fs::remove_dir_all(root).unwrap();
    }
}
