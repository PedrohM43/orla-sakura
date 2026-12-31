//! One-time Windows setup of Orla's two bundled split-mode components.
//! Use Chromium's own installer. Only the headless setup process has a pair
//! of inherited anonymous pipes. The interactive browser never inherits
//! them, opens a debugging port or takes installation commands.
//! No profile preference writes, browsing targets, page scripts or cookies.
use serde_json::{Value, json};
use std::{
    fs::{self, File},
    io::{self, BufRead, BufReader, Read, Write},
    os::windows::{
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
        process::CommandExt,
    },
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::mpsc::{self, Receiver},
    thread,
    time::{Duration, Instant},
};
use windows_sys::Win32::Foundation::{HANDLE_FLAG_INHERIT, SetHandleInformation};

const PREPARED: &str = "Orla-private-components-v1";
const SETUP_LIMIT: Duration = Duration::from_secs(16);
const NO_REPARSE: u32 = 0x00200000; // FILE_FLAG_OPEN_REPARSE_POINT
const REPARSE: u32 = 0x400;
const MAX_REPLY: u64 = 256 * 1024;

fn invalid() -> io::Error {
    io::Error::other("O Chromium não confirmou o acesso dos componentes do Orla.")
}

fn regular(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| m.file_attributes() & REPARSE == 0)
}

fn preferences(path: &Path) -> io::Result<Value> {
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Value::Null),
        Ok(m)
            if m.is_file() && m.file_attributes() & REPARSE == 0 && m.len() <= 32 * 1024 * 1024 =>
        {
            Ok(serde_json::from_slice(&fs::read(path)?)?)
        }
        _ => Err(invalid()),
    }
}

fn components(default: &Path) -> io::Result<[Value; 2]> {
    Ok([
        preferences(&default.join("Secure Preferences"))?,
        preferences(&default.join("Preferences"))?,
    ])
}

fn entry<'a>(stores: &'a [Value; 2], id: &str) -> Option<&'a Value> {
    stores
        .iter()
        .find_map(|s| s.get("extensions")?.get("settings")?.get(id))
}

fn should_setup(e: Option<&Value>) -> bool {
    let Some(e) = e else { return true };
    // A recorded false is a deliberate opt-out. Disabled, managed, or
    // independently installed copies must not be enabled by an upgrade.
    e.get("incognito").is_none()
        && e.get("location").and_then(Value::as_u64) == Some(8)
        && e.get("state").and_then(Value::as_u64) != Some(0)
        && match e.get("disable_reasons") {
            None => true,
            Some(Value::Array(list)) => list.is_empty(),
            Some(n) => n.as_u64() == Some(0),
        }
}

struct Component {
    id: String,
    path: PathBuf,
}

impl Component {
    fn packaged(path: &Path, identity: &str) -> io::Result<Self> {
        let identity: Value = serde_json::from_str(identity)?;
        let id = identity["id"].as_str().ok_or_else(invalid)?;
        let key = identity["key"].as_str().ok_or_else(invalid)?;
        let manifest: Value = serde_json::from_slice(&fs::read(path.join("manifest.json"))?)?;
        if !path.is_absolute()
            || !regular(path)
            || path.to_str().is_none_or(|p| p.contains(','))
            || !regular(&path.join("prepare-private.html"))
            || !regular(&path.join("prepare-private.js"))
            || manifest["key"] != key
            || manifest["incognito"] != "split"
            || id.len() != 32
            || !id.bytes().all(|c| (b'a'..=b'p').contains(&c))
        {
            return Err(invalid());
        }
        Ok(Self {
            id: id.to_owned(),
            path: path.to_owned(),
        })
    }
}

fn inherit(pipe: &impl AsRawHandle) -> io::Result<usize> {
    let h = pipe.as_raw_handle();
    // SAFETY: the caller owns the handle until spawning the setup process.
    if unsafe { SetHandleInformation(h, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(h as usize)
}

struct Setup {
    child: Child,
    pipe: io::PipeWriter,
    messages: Receiver<Value>,
    serial: u32,
    until: Instant,
}

impl Setup {
    fn start(root: &Path, profile: &Path, items: &[Component]) -> io::Result<Self> {
        let (input, pipe) = io::pipe()?;
        let (reader, output) = io::pipe()?;
        let in_fd = inherit(&input)?;
        let out_fd = inherit(&output)?;
        let folders = items
            .iter()
            .map(|c| c.path.to_string_lossy())
            .collect::<Vec<_>>()
            .join(",");
        // A closed profile is prepared off-line with no startup pages.
        // Never forward profile switches to an already running instance.
        let child = Command::new(root.join("runtime/chrome.exe"))
            .current_dir(root.join("runtime"))
            .arg(format!("--user-data-dir={}", profile.display()))
            .args(serde_json::from_str::<Vec<String>>(include_str!(
                "../../core/flags.json"
            ))?)
            .args([
                "--headless=new",
                "--no-startup-window",
                "--disable-component-update",
                "--host-resolver-rules=MAP * ~NOTFOUND",
                "--proxy-server=http://127.0.0.1:1",
                "--proxy-bypass-list=<-loopback>",
                "--remote-debugging-pipe",
            ])
            .arg(format!("--remote-debugging-io-pipes={in_fd},{out_fd}"))
            .arg(format!("--disable-extensions-except={folders}"))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(0x08000000)
            .spawn()?;
        drop((input, output));
        let (tx, messages) = mpsc::sync_channel(2);
        thread::spawn(move || {
            let mut reader = BufReader::new(reader);
            loop {
                let mut bytes = Vec::new();
                if reader
                    .by_ref()
                    .take(MAX_REPLY)
                    .read_until(0, &mut bytes)
                    .is_err()
                    || bytes.pop() != Some(0)
                {
                    break;
                }
                let Ok(reply) = serde_json::from_slice::<Value>(&bytes) else {
                    break;
                };
                if reply.get("id").is_some() && tx.send(reply).is_err() {
                    break;
                }
            }
        });
        Ok(Self {
            child,
            pipe,
            messages,
            serial: 0,
            until: Instant::now() + SETUP_LIMIT,
        })
    }

    fn send(&mut self, method: &'static str, params: Value) -> io::Result<Value> {
        if Instant::now() >= self.until {
            return Err(invalid());
        }
        self.serial += 1;
        let mut wire =
            serde_json::to_vec(&json!({"id":self.serial, "method":method, "params":params}))?;
        wire.push(0);
        self.pipe.write_all(&wire)?;
        let mut reply = self
            .messages
            .recv_timeout(self.until.saturating_duration_since(Instant::now()))
            .map_err(|_| invalid())?;
        if reply["id"] != self.serial {
            return Err(invalid());
        }
        // On an existing profile the extension installer may finish before
        // Chromium initializes its hidden target delegate. Only this specific
        // failure says that no document was created and is safe to retry.
        if method == "Target.createTarget"
            && reply["error"]["code"] == -32000
            && reply["error"]["message"]
                == "Hidden target can be created only when remote debugging is enabled"
        {
            return Err(io::ErrorKind::WouldBlock.into());
        }
        if !reply["result"].is_object() {
            return Err(invalid());
        }
        Ok(reply["result"].take())
    }

    fn install(&mut self, items: &[Component]) -> io::Result<()> {
        for c in items {
            let reply = self.send(
                "Extensions.loadUnpacked",
                json!({
                    "path": c.path, "enableInIncognito": true
                }),
            )?;
            if reply["id"] != c.id {
                return Err(invalid());
            }
            // Only a packaged, non-web-accessible document. It requests
            // its own reload so Chromium retains the setting next boot.
            let page = json!({
                "url": format!("chrome-extension://{}/prepare-private.html", c.id),
                "background":true, "hidden":true
            });
            let deadline = Instant::now() + Duration::from_secs(3);
            loop {
                match self.send("Target.createTarget", page.clone()) {
                    Ok(target) if target["targetId"].is_string() => break,
                    Err(e)
                        if e.kind() == io::ErrorKind::WouldBlock && Instant::now() < deadline =>
                    {
                        thread::sleep(Duration::from_millis(150));
                    }
                    _ => return Err(invalid()),
                }
            }
        }
        loop {
            thread::sleep(Duration::from_millis(100));
            let answer = self.send("Extensions.getExtensions", json!({}))?;
            let entries = answer["extensions"].as_array().ok_or_else(invalid)?;
            if items.iter().all(|c| {
                entries
                    .iter()
                    .any(|e| e["id"] == c.id && e["enabled"] == false)
            }) {
                // The registry first reports a disabled extension while
                // its reload is still in flight. Give the installer a turn
                // to finish before asking the browser to flush and exit.
                thread::sleep(Duration::from_millis(1600));
                return Ok(());
            }
        }
    }

    fn close(mut self) -> io::Result<()> {
        self.until = Instant::now() + Duration::from_secs(2);
        let _ = self.send("Browser.close", json!({}));
        drop(self.pipe);
        let end = Instant::now() + Duration::from_secs(6);
        while Instant::now() < end {
            if let Some(s) = self.child.try_wait()? {
                return if s.success() { Ok(()) } else { Err(invalid()) };
            }
            thread::sleep(Duration::from_millis(50));
        }
        Err(invalid())
    }
}

fn initialize(root: &Path, user: &Path, shell: &Path, shield: &Path) -> io::Result<()> {
    let default = user.join("Default");
    if !regular(user) || !regular(&default) || user.join("lockfile").try_exists()? {
        return Err(invalid());
    }
    let stores = components(&default)?;
    let mut items = Vec::new();
    let identities = [
        (shell, include_str!("../../extensions/identity.json")),
        (
            shield,
            include_str!("../../extensions/ublock/identity.json"),
        ),
    ];
    for (folder, identity) in identities {
        if folder == shield && !shield.join("manifest.json").try_exists()? {
            continue;
        }
        let component = Component::packaged(folder, identity)?;
        if should_setup(entry(&stores, &component.id)) {
            items.push(component);
        }
    }
    if !items.is_empty() {
        let mut setup = Setup::start(root, user, &items)?;
        let result = setup.install(&items);
        setup.close()?;
        result?;
        let after = components(&default)?;
        if !items.iter().all(|c| {
            entry(&after, &c.id).is_some_and(|e| {
                e["incognito"] == true
                    && !e["disable_reasons"]
                        .as_array()
                        .is_some_and(|reasons| reasons.iter().any(|v| v == 4))
            })
        }) {
            return Err(invalid());
        }
    }
    File::create_new(user.join(PREPARED))?.sync_all()
}

// Serialize first launch per Orla profile, even on double-click. An unsupported
// engine or a denied installation leaves the browser's permission UI available.
pub fn prepare(root: &Path, user: &Path, shell: &Path, shield: &Path) -> Option<File> {
    if user.join(PREPARED).try_exists().unwrap_or(true) || !regular(user) {
        return None;
    }
    let guard = File::options()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .custom_flags(NO_REPARSE)
        .open(user.join("Orla-prepare.lock"))
        .ok()?;
    if guard.metadata().ok()?.file_attributes() & REPARSE != 0 {
        return None;
    }
    guard.lock().ok()?;
    if !user.join(PREPARED).try_exists().ok()? && initialize(root, user, shell, shield).is_err() {
        eprintln!("Orla: a preparação anônima não foi confirmada.");
    }
    Some(guard)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn respect_permissions_and_installs() {
        assert!(should_setup(None));
        assert!(should_setup(Some(
            &json!({"location":8,"disable_reasons":[]})
        )));
        for e in [
            json!({"location":8,"incognito":false}),
            json!({"location":8,"incognito":true}),
            json!({"location":8,"disable_reasons":[1]}),
            json!({"location":8,"state":0}),
            json!({"location":4}),
            json!({"location":6}),
            json!({"location":8,"disable_reasons":1}),
        ] {
            assert!(!should_setup(Some(&e)), "{e}");
        }
    }
}
