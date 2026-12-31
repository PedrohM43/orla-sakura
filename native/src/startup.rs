//! A channel owns its data directory across versions. Chromium is the sole
//! author of the user's new-tab choice. This module never writes preferences.
use serde_json::Value;
use std::{fs, path::Path};

#[cfg(any(windows, test))]
pub fn windows_root(preview: bool) -> std::io::Result<String> {
    // "Orla-Cenas-080" is the existing on-disk preview ID, not a version
    // template. The Windows panel reads the same embedded channel map.
    let channels: Value = serde_json::from_str(include_str!("../../core/windows-profiles.json"))?;
    let channel = if preview { "preview" } else { "stable" };
    channels[channel]
        .as_str()
        .filter(|name| {
            name.starts_with("Orla") && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
        .map(str::to_owned)
        .ok_or_else(|| std::io::Error::other("Canal de perfil inválido."))
}

fn preferences(path: &Path) -> Option<Value> {
    let bytes = fs::read(path).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn disabled(settings: &Value, id: &str) -> Option<bool> {
    let entry = settings.get("extensions")?.get("settings")?.get(id)?;
    // Chromium stores a list now. Some profiles still have a bit mask.
    let inactive = match entry.get("disable_reasons") {
        Some(Value::Array(list)) => list.iter().any(|v| v.as_u64().is_some_and(|n| n != 0)),
        Some(value) => value.as_u64().is_some_and(|n| n != 0),
        None => false,
    };
    Some(inactive || entry.get("state").and_then(Value::as_u64) == Some(0))
}

pub fn use_landing(default: &Path) -> bool {
    let prefs = preferences(&default.join("Preferences"));
    let mode = prefs
        .as_ref()
        .and_then(|p| p.pointer("/session/restore_on_startup"))
        .and_then(Value::as_i64);
    if !matches!(mode, None | Some(5)) {
        return false;
    }
    // Reverting the NTP in Chromium can disable Orla. In that case no worker
    // will ever claim inicio-orla.html. Let the browser open its selected NTP.
    let identity: Value = serde_json::from_str(include_str!("../../extensions/identity.json"))
        .expect("valid Orla extension identity");
    let id = identity["id"].as_str().expect("missing Orla ID");
    !preferences(&default.join("Secure Preferences"))
        .and_then(|p| disabled(&p, id))
        .or_else(|| prefs.as_ref().and_then(|p| disabled(p, id)))
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn profile_names_must_survive_version_changes() {
        assert_eq!(windows_root(true).unwrap(), "Orla-Cenas-080");
        assert_eq!(windows_root(false).unwrap(), "Orla");
    }

    #[test]
    fn respect_new_tab_choice_without_writing_browser_preferences() {
        let identity: Value =
            serde_json::from_str(include_str!("../../extensions/identity.json")).unwrap();
        let id = identity["id"].as_str().unwrap();
        let profile = std::env::temp_dir().join(format!(
            "orla-ntp-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&profile).unwrap();
        let plain = profile.join("Preferences");
        let secure = profile.join("Secure Preferences");
        let entry = |reason: Value| {
            json!({
                "extensions": {"settings": {
                    (id): {"disable_reasons":reason},
                    "other": {"disable_reasons":[1]}
                }},
                "session": {"restore_on_startup":5}
            })
        };
        assert!(use_landing(&profile));
        assert!(!plain.exists() && !secure.exists());
        fs::write(&plain, entry(json!([1])).to_string()).unwrap();
        assert!(!use_landing(&profile));
        for (reason, expected) in [
            (json!([]), true),
            (json!([1]), false),
            (json!([4, 1]), false),
            (json!(0), true),
            (json!(1), false),
        ] {
            let original = entry(reason).to_string();
            fs::write(&secure, &original).unwrap();
            assert_eq!(use_landing(&profile), expected);
            assert_eq!(fs::read_to_string(&secure).unwrap(), original);
        }
        let legacy = json!({"extensions":{"settings":{(id):{"state":0}}}});
        fs::write(&secure, legacy.to_string()).unwrap();
        assert!(!use_landing(&profile));
        // A partial secure file must not override a known disabled state in
        // Preferences, or prevent recovery when neither file can be read.
        fs::write(&secure, "{").unwrap();
        assert!(!use_landing(&profile));
        fs::write(&plain, "{").unwrap();
        assert!(use_landing(&profile));
        assert_eq!(fs::read_to_string(&plain).unwrap(), "{");
        assert_eq!(fs::read_to_string(&secure).unwrap(), "{");
        fs::write(&secure, entry(json!([])).to_string()).unwrap();
        for mode in [1, 4] {
            let original = json!({"session":{"restore_on_startup":mode}}).to_string();
            fs::write(&plain, &original).unwrap();
            assert!(!use_landing(&profile));
            assert_eq!(fs::read_to_string(&plain).unwrap(), original);
        }
        fs::remove_file(plain).unwrap();
        fs::remove_file(secure).unwrap();
        fs::remove_dir(profile).unwrap();
    }
}
