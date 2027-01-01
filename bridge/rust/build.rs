//! Windows identity: the Kiwi icon, a readable name and « no administrator needed ».
fn main() {
    println!("cargo:rerun-if-changed=icon/kiwi.ico");
    println!("cargo:rerun-if-env-changed=KIWI_UPDATE_KEY");
    // Opened from a downloads folder: load system libraries from System32 only.
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        println!("cargo:rustc-link-arg-bins=/DEPENDENTLOADFLAG:0x800");
        // Windows 7 ignores that flag. There, whatever it does not already guard as a
        // « known » library waits until main has loaded the System32 copy by its full path.
        if std::env::var("CARGO_CFG_TARGET_VENDOR").as_deref() == Ok("win7") {
            for dll in include_str!("late-dlls.txt").split_whitespace() {
                println!("cargo:rustc-link-arg-bins=/DELAYLOAD:{dll}");
            }
            println!("cargo:rustc-link-arg-bins=delayimp.lib");
            println!("cargo:rustc-link-arg-bins=/IGNORE:4199");
        }
    }
    #[cfg(windows)]
    {
        let mut r = winresource::WindowsResource::new();
        r.set_icon("icon/kiwi.ico")
            .set("ProductName", "Kiwi Imprimante")
            .set("FileDescription", "Kiwi Imprimante")
            .set("CompanyName", "Kiwi")
            .set("OriginalFilename", "Kiwi-Imprimante.exe")
            .set_manifest(
                r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
<trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges>
<requestedExecutionLevel level="asInvoker" uiAccess="false"/>
</requestedPrivileges></security></trustInfo>
<application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings>
<dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true</dpiAware>
</windowsSettings></application>
<compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application>
<supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/>
<supportedOS Id="{1f676c76-80e1-4239-95bb-83d0f6d0da78}"/>
<supportedOS Id="{4a2f28e3-53b9-4441-ba9c-d69d4a4a6e38}"/>
<supportedOS Id="{35138b9a-5d96-4fbd-8e2d-a2440225f93a}"/>
</application></compatibility></assembly>"#,
            );
        r.compile().expect("Windows resources");
    }
}
