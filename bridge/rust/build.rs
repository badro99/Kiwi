//! Windows identity: the Kiwi icon, a readable name and « no administrator needed ».
fn main() {
    println!("cargo:rerun-if-changed=icon/kiwi.ico");
    println!("cargo:rerun-if-env-changed=KIWI_UPDATE_KEY");
    // Opened from a downloads folder: load system libraries from System32 only.
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        println!("cargo:rustc-link-arg-bins=/DEPENDENTLOADFLAG:0x800");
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
</application></compatibility></assembly>"#,
            );
        r.compile().expect("Windows resources");
    }
}
