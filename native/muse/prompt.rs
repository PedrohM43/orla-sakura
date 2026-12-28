//! The native helper owns the prompt. No key is requested in HTML or received
//! from an extension, environment variable, file or process command line.
use crate::model::{Failure, Key};
use zeroize::Zeroizing;

#[cfg(windows)]
pub fn prompt(parent: usize) -> Result<Key, Failure> {
    #[repr(C)]
    struct Info {
        size: u32,
        hwnd: usize,
        message: *const u16,
        caption: *const u16,
        banner: usize,
    }
    #[link(name = "credui")]
    unsafe extern "system" {
        fn CredUIPromptForCredentialsW(
            ui: *const Info,
            target: *const u16,
            reserved: *const std::ffi::c_void,
            error: u32,
            user: *mut u16,
            user_max: u32,
            password: *mut u16,
            password_max: u32,
            save: *mut i32,
            flags: u32,
        ) -> u32;
    }
    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain([0]).collect()
    }
    let title = wide("Orla · Muse Spark");
    let text = wide(
        "No campo de senha, insira somente a chave da Meta Model API (LLM_…). Ela fica nesta sessão. Não use sua senha pessoal.",
    );
    let target = wide("Orla Muse Spark");
    let info = Info {
        size: std::mem::size_of::<Info>() as u32,
        hwnd: parent,
        message: text.as_ptr(),
        caption: title.as_ptr(),
        banner: 0,
    };
    let mut user = wide("Meta Model API");
    user.resize(514, 0);
    let mut password = Zeroizing::new(vec![0u16; 257]);
    let mut save = 0;
    // GENERIC_CREDENTIALS | KEEP_USERNAME | ALWAYS_SHOW_UI | DO_NOT_PERSIST.
    // SAFETY: all CREDUI_INFOW strings stay live through this synchronous call.
    // The two output buffers have their exact WCHAR capacity passed alongside.
    let result = unsafe {
        CredUIPromptForCredentialsW(
            &info,
            target.as_ptr(),
            std::ptr::null(),
            0,
            user.as_mut_ptr(),
            user.len() as u32,
            password.as_mut_ptr(),
            password.len() as u32,
            &mut save,
            0x40000 | 0x100000 | 0x80 | 0x2,
        )
    };
    match result {
        0 => {
            let n = password.iter().position(|x| *x == 0).ok_or("key")?;
            Ok(Zeroizing::new(
                String::from_utf16(&password[..n]).map_err(|_| "key")?,
            ))
        }
        1223 => Err("cancelled"),
        _ => Err("prompt"),
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
pub fn prompt(_parent: usize) -> Result<Key, Failure> {
    use std::ffi::{CStr, c_char, c_int, c_uint, c_void};
    type Widget = *mut c_void;
    #[link(name = "libgtk-3.so.0", kind = "dylib", modifiers = "+verbatim")]
    unsafe extern "C" {
        fn gtk_init_check(argc: *mut c_int, argv: *mut *mut *mut c_char) -> c_int;
        fn gtk_dialog_new() -> Widget;
        fn gtk_dialog_get_content_area(dialog: Widget) -> Widget;
        fn gtk_dialog_add_button(dialog: Widget, text: *const c_char, code: c_int) -> Widget;
        fn gtk_dialog_set_default_response(dialog: Widget, code: c_int);
        fn gtk_dialog_run(dialog: Widget) -> c_int;
        fn gtk_window_set_title(window: Widget, text: *const c_char);
        fn gtk_container_set_border_width(widget: Widget, width: c_uint);
        fn gtk_box_pack_start(
            widget: Widget,
            child: Widget,
            expand: c_int,
            fill: c_int,
            padding: c_uint,
        );
        fn gtk_label_new_with_mnemonic(text: *const c_char) -> Widget;
        fn gtk_label_set_mnemonic_widget(label: Widget, widget: Widget);
        fn gtk_entry_new() -> Widget;
        fn gtk_entry_set_visibility(entry: Widget, visible: c_int);
        fn gtk_entry_set_activates_default(entry: Widget, active: c_int);
        fn gtk_entry_set_max_length(entry: Widget, length: c_int);
        fn gtk_entry_get_text(entry: Widget) -> *const c_char;
        fn gtk_entry_set_text(entry: Widget, text: *const c_char);
        fn gtk_widget_grab_focus(widget: Widget);
        fn gtk_widget_show_all(widget: Widget);
        fn gtk_widget_destroy(widget: Widget);
    }
    // SAFETY: GTK 3 is called on the main thread only. The dialog owns its
    // contents, the static strings are NUL terminated and the borrowed text is
    // copied before clearing the entry and destroying the widget hierarchy.
    unsafe {
        if gtk_init_check(std::ptr::null_mut(), std::ptr::null_mut()) == 0 {
            return Err("prompt");
        }
        let dialog = gtk_dialog_new();
        gtk_window_set_title(dialog, c"Orla · Muse Spark".as_ptr());
        let body = gtk_dialog_get_content_area(dialog);
        gtk_container_set_border_width(body, 18);
        let label = gtk_label_new_with_mnemonic(
            c"_Chave da Meta Model API (LLM__…)\nUse somente uma chave para esta sessão.".as_ptr(),
        );
        let entry = gtk_entry_new();
        gtk_label_set_mnemonic_widget(label, entry);
        gtk_entry_set_visibility(entry, 0);
        gtk_entry_set_max_length(entry, 512);
        gtk_entry_set_activates_default(entry, 1);
        gtk_box_pack_start(body, label, 0, 1, 5);
        gtk_box_pack_start(body, entry, 0, 1, 8);
        gtk_dialog_add_button(dialog, c"Cancelar".as_ptr(), -6);
        gtk_dialog_add_button(dialog, c"Conectar".as_ptr(), -5);
        gtk_dialog_set_default_response(dialog, -5);
        gtk_widget_show_all(dialog);
        gtk_widget_grab_focus(entry);
        let result = if gtk_dialog_run(dialog) == -5 {
            CStr::from_ptr(gtk_entry_get_text(entry))
                .to_str()
                .map(|s| Zeroizing::new(s.to_owned()))
                .map_err(|_| "key")
        } else {
            Err("cancelled")
        };
        gtk_entry_set_text(entry, c"".as_ptr());
        gtk_widget_destroy(dialog);
        result
    }
}

#[cfg(target_os = "macos")]
pub fn prompt(_parent: usize) -> Result<Key, Failure> {
    use std::process::{Command, Stdio};
    let mut cmd = {
        let mut cmd = Command::new("/usr/bin/osascript");
        cmd.args(["-e", "text returned of (display dialog \"Chave da Meta Model API (LLM_…). Use somente no Orla.\" default answer \"\" with hidden answer with title \"Orla · Muse Spark\")"]);
        cmd
    };
    let out = cmd
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .map_err(|_| "prompt")?;
    let buf = Zeroizing::new(out.stdout);
    if !out.status.success() {
        return Err("cancelled");
    }
    let s = std::str::from_utf8(&buf).map_err(|_| "key")?;
    Ok(Zeroizing::new(s.trim_end_matches(['\n', '\r']).to_owned()))
}
