//! Staging for Windows' Chromium AppContainer. A ZIP cannot retain NTFS ACLs.
//! Only the capability used by Chromium gets access to pinned, public engine
//! files. No inherited grant, no user-data access and no recursive ACL operation.
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    ffi::c_void,
    fs::{File, OpenOptions},
    io::{self, Error},
    os::windows::{fs::OpenOptionsExt, io::AsRawHandle},
    path::Path,
    ptr::null_mut,
};
use windows_sys::Win32::{
    Foundation::LocalFree,
    Security::{
        ACL,
        Authorization::{
            BuildTrusteeWithSidW, ConvertStringSidToSidW, EXPLICIT_ACCESS_W, GRANT_ACCESS,
            GetExplicitEntriesFromAclW, GetSecurityInfo, SE_FILE_OBJECT, SET_ACCESS,
            SetEntriesInAclW, TRUSTEE_IS_SID,
        },
        DACL_SECURITY_INFORMATION, EqualSid, INHERIT_ONLY_ACE, InitializeSecurityDescriptor,
        NO_INHERITANCE, SECURITY_DESCRIPTOR, SetKernelObjectSecurity, SetSecurityDescriptorDacl,
    },
    Storage::FileSystem::{
        BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT,
        FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_GENERIC_EXECUTE,
        FILE_GENERIC_READ, FILE_READ_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE,
        GetFileInformationByHandle, READ_CONTROL, WRITE_DAC,
    },
};
use windows_sys::core::w;

// DeriveCapabilitySidsFromName(L"lpacChromeInstallFiles"), capability SID.
// sandbox/policy/win/lpac_capability.h in the pinned Chromium source.
const SID: *const u16 = w!(
    "S-1-15-3-1024-2302894289-466761758-1166120688-1039016420-2430351297-4240214049-4028510897-3317428798"
);
const DIRECTORY: u32 = FILE_GENERIC_READ | FILE_GENERIC_EXECUTE;
const INDEX: &str = include_str!("../../core/windows-network.json");

struct Local(*mut c_void);
impl Drop for Local {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: all instances own allocations returned by the LocalFree family.
            unsafe {
                LocalFree(self.0);
            }
        }
    }
}
fn success(code: u32) -> io::Result<()> {
    if code != 0 {
        Err(Error::from_raw_os_error(code as i32))
    } else {
        Ok(())
    }
}
fn capability() -> io::Result<Local> {
    let mut value = null_mut();
    // SAFETY: SID is NUL-terminated. ConvertStringSidToSidW allocates the result.
    if unsafe { ConvertStringSidToSidW(SID, &mut value) } == 0 {
        return Err(Error::last_os_error());
    }
    Ok(Local(value))
}

fn open(path: &Path, directory: bool, change: bool) -> io::Result<File> {
    let mut mode = FILE_READ_ATTRIBUTES | READ_CONTROL;
    if directory {
        mode |= FILE_GENERIC_READ;
    }
    if change {
        mode |= WRITE_DAC;
        if !directory {
            mode |= FILE_GENERIC_READ;
        }
    }
    let file = OpenOptions::new()
        .access_mode(mode)
        .share_mode(if change {
            FILE_SHARE_READ
        } else {
            FILE_SHARE_READ | FILE_SHARE_WRITE
        })
        .custom_flags(
            FILE_FLAG_OPEN_REPARSE_POINT
                | if directory {
                    FILE_FLAG_BACKUP_SEMANTICS
                } else {
                    0
                },
        )
        .open(path)?;
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: the open file outlives the call and the output is writable.
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 {
        return Err(Error::last_os_error());
    }
    if info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT != 0
        || (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY != 0) != directory
        || (!directory && info.nNumberOfLinks != 1)
    {
        return Err(Error::other("Componente vinculado ou de tipo inesperado"));
    }
    Ok(file)
}

fn access(file: &File, sid: &Local, mask: u32, apply: bool) -> io::Result<bool> {
    let mut acl: *mut ACL = null_mut();
    let mut descriptor = null_mut();
    // SAFETY: all pointers either designate initialized storage or are documented
    // optional NULLs. The returned descriptor owns the borrowed ACL through use.
    unsafe {
        success(GetSecurityInfo(
            file.as_raw_handle(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION,
            null_mut(),
            null_mut(),
            &mut acl,
            null_mut(),
            &mut descriptor,
        ))?;
        let _descriptor = Local(descriptor);
        if acl.is_null() {
            return Err(Error::other("Componente sem lista de controle de acesso"));
        }
        let mut count = 0;
        let mut entries = null_mut();
        success(GetExplicitEntriesFromAclW(acl, &mut count, &mut entries))?;
        let _entries = Local(entries.cast());
        for index in 0..count {
            let entry = &*entries.add(index as usize);
            if entry.Trustee.TrusteeForm == TRUSTEE_IS_SID
                && !entry.Trustee.ptstrName.is_null()
                && EqualSid(entry.Trustee.ptstrName.cast(), sid.0) != 0
            {
                if !matches!(entry.grfAccessMode, GRANT_ACCESS | SET_ACCESS)
                    || entry.grfInheritance & INHERIT_ONLY_ACE != 0
                    || entry.grfAccessPermissions & mask != mask
                {
                    // Respect a more restrictive explicit policy.
                    return Err(Error::other("Permissão gerenciada pelo sistema"));
                }
                return Ok(true);
            }
        }
        if !apply {
            return Ok(false);
        }
        let mut rule = EXPLICIT_ACCESS_W {
            grfAccessPermissions: mask,
            grfAccessMode: GRANT_ACCESS,
            grfInheritance: NO_INHERITANCE,
            ..Default::default()
        };
        BuildTrusteeWithSidW(&mut rule.Trustee, sid.0);
        let mut updated = null_mut();
        success(SetEntriesInAclW(1, &rule, acl, &mut updated))?;
        let _updated = Local(updated.cast());
        if updated.is_null() {
            return Err(Error::other("Sem lista de permissões"));
        }
        // Apply only to this already-open object. Do not propagate inherited
        // permissions to other files in the directory.
        let mut sd = SECURITY_DESCRIPTOR::default();
        let ptr = (&mut sd as *mut SECURITY_DESCRIPTOR).cast();
        if InitializeSecurityDescriptor(ptr, 1) == 0
            || SetSecurityDescriptorDacl(ptr, 1, updated, 0) == 0
            || SetKernelObjectSecurity(file.as_raw_handle(), DACL_SECURITY_INFORMATION, ptr) == 0
        {
            return Err(Error::last_os_error());
        }
    }
    Ok(true)
}

fn rights(name: &str) -> io::Result<u32> {
    match name {
        "chrome.exe" | "chrome.dll" | "chrome_elf.dll" => {
            Ok(FILE_GENERIC_READ | FILE_GENERIC_EXECUTE)
        }
        "icudtl.dat"
        | "locales/pt-BR.pak"
        | "locales/en-US.pak"
        | "resources.pak"
        | "chrome_100_percent.pak"
        | "chrome_200_percent.pak"
        | "v8_context_snapshot.bin"
        | "159.0.8154.112.manifest" => Ok(FILE_GENERIC_READ),
        _ => Err(Error::other("Componente fora da lista permitida")),
    }
}

fn configure(root: &Path, files: &BTreeMap<String, String>) -> io::Result<usize> {
    let sid = capability()?;
    let dir = root.join("runtime");
    // Pin both parent directories while checking the relative component paths.
    let parent = open(&dir, true, false)?;
    let _locales = open(&dir.join("locales"), true, false)?;
    let mut changes = Vec::new();
    for (name, expected) in files {
        let mask = rights(name)?;
        let path = dir.join(name);
        if access(&open(&path, false, false)?, &sid, mask, false)? {
            continue;
        }
        let mut file = open(&path, false, true)?;
        let mut digest = Sha256::new();
        io::copy(&mut file, &mut digest)?;
        if hex::encode(digest.finalize()) != *expected {
            return Err(Error::other("O motor difere da edição portátil verificada"));
        }
        changes.push((file, mask));
    }
    if !access(&parent, &sid, DIRECTORY, false)? {
        changes.push((open(&dir, true, true)?, DIRECTORY));
    }
    for (file, mask) in &changes {
        access(file, &sid, *mask, true)?;
    }
    Ok(changes.len())
}

pub fn prepare(root: &Path) -> io::Result<usize> {
    let files: BTreeMap<String, String> = serde_json::from_str(INDEX)?;
    if files.len() != 11 {
        return Err(Error::other("Inventário do motor incompleto"));
    }
    configure(root, &files)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    #[test]
    fn confined_to_pinned_public_engine_files() {
        let root = std::env::temp_dir().join(format!("orla-cap-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let dir = root.join("runtime");
        fs::create_dir(&dir).unwrap();
        fs::create_dir(dir.join("locales")).unwrap();
        assert!(rights("../cofre").is_err());
        assert!(rights("locales/../chrome.exe").is_err());
        assert!(rights("outro.dll").is_err());
        let first = dir.join("chrome.exe");
        let unrelated = dir.join("privado.txt");
        fs::write(&first, b"teste").unwrap();
        fs::write(&unrelated, b"outro").unwrap();
        let before = capability().unwrap();
        let has = |p: &Path| {
            access(
                &open(p, false, false).unwrap(),
                &before,
                FILE_GENERIC_READ,
                false,
            )
            .unwrap()
        };
        assert!(!has(&unrelated));
        let mut map = BTreeMap::from([(
            "chrome.exe".to_string(),
            hex::encode(Sha256::digest(b"teste")),
        )]);
        map.insert("icudtl.dat".to_string(), "inválido".to_string());
        fs::write(dir.join("icudtl.dat"), b"erro").unwrap();
        assert!(configure(&root, &map).is_err());
        assert!(!has(&first));
        map.remove("icudtl.dat");
        fs::hard_link(&first, dir.join("link")).unwrap();
        assert!(configure(&root, &map).is_err());
        fs::remove_file(dir.join("link")).unwrap();
        assert!(!has(&first));
        assert_eq!(configure(&root, &map).unwrap(), 2);
        assert!(has(&first));
        assert_eq!(configure(&root, &map).unwrap(), 0);
        assert!(!has(&unrelated));
        fs::write(dir.join("novo.txt"), b"novo").unwrap();
        assert!(!has(&dir.join("novo.txt")));
        fs::remove_dir_all(&root).unwrap();
    }
}
