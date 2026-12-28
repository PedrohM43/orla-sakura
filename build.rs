fn main() {
    println!("cargo:rerun-if-changed=assets/orla.ico");
    // GNU ld writes the wall-clock time into the PE header by default.
    // Avoid a different file digest on every build of identical sources.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("gnu")
    {
        println!("cargo:rustc-link-arg-bins=-Wl,--no-insert-timestamp");
    }
    #[cfg(windows)]
    if std::path::Path::new("assets/orla.ico").exists() {
        winresource::WindowsResource::new()
            .set_icon("assets/orla.ico")
            .set("ProductName", "Orla")
            .set("FileDescription", "Orla Browser")
            .compile()
            .unwrap();
    }
}
