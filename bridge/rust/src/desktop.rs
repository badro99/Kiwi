//! « Kiwi Imprimante », the installed desktop app around the bridge.
//!
//! Double-clicking the downloaded file is the whole installation: it copies itself
//! to the user's own folder (no administrator password), starts with the session,
//! takes over from an older bridge, and opens its page. From there it updates
//! itself from kiwi-os.com. Everything is per user and undone by `--uninstall`.
//!
//! Linux, tests and anyone passing options or KIWI_* settings keep the plain
//! command-line bridge.
use crate::{App, NAME, VERSION, ms, now, run, string, truth};
use serde_json::{Value, json};
use std::{
    env, fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Arc, atomic::Ordering},
    thread,
};

const TITLE: &str = "Kiwi Imprimante";
const PORTS: std::ops::RangeInclusive<u16> = 9110..=9114;
/// Left by a process that replaced its own file: whoever supervises it starts the new one.
pub const RESTART: i32 = 75;
/// The same program inside the Microsoft Store package, started with the session.
const STARTUP: &str = "kiwi-demarrage";
#[cfg(target_os = "macos")]
const LABEL: &str = "com.kiwi.printer-bridge";

#[derive(PartialEq)]
pub enum Mode {
    Plain,
    Service,
    Done,
}

/// First line of main, before anything touches the network, the spooler or random numbers.
pub fn secure_loading() {
    #[cfg(all(windows, target_vendor = "win7"))]
    win::load_system_libraries();
}
pub fn dispatch(args: &[String]) -> Mode {
    let has = |s: &str| args.iter().any(|a| a == s);
    if has("--uninstall") {
        uninstall();
        return Mode::Done;
    }
    // The Store starts us with the session under this name: its start-up task takes no option.
    let at_startup = env::current_exe().is_ok_and(|p| p.file_stem().is_some_and(|s| s == STARTUP));
    if has("--background") || (at_startup && args.len() == 1) {
        supervise();
        return Mode::Done;
    }
    if has("--service") {
        if !take_over() {
            return Mode::Done;
        }
        if at_home() {
            register();
        }
        return Mode::Service;
    }
    let custom = args.len() > 1
        || [
            "KIWI_BRIDGE_PORT",
            "KIWI_BRIDGE_CONFIG",
            "KIWI_RELAY_URL",
            "KIWI_RELAY_CODE",
        ]
        .iter()
        .any(|k| env::var_os(k).is_some());
    let packaged = cfg!(windows)
        || (cfg!(target_os = "macos")
            && env::current_exe()
                .is_ok_and(|p| p.to_string_lossy().contains(".app/Contents/MacOS/")));
    if custom || !packaged {
        return Mode::Plain;
    }
    launch();
    Mode::Done
}

// ── where it lives ──────────────────────────────────────────────────────────
fn home() -> PathBuf {
    env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map(PathBuf::from)
        .unwrap_or_else(env::temp_dir)
}
/// The folder (Windows) or the application (macOS) we own entirely.
fn root() -> PathBuf {
    if cfg!(windows) {
        env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|| home().join("AppData").join("Local"))
            .join(TITLE)
    } else {
        home().join("Applications").join(format!("{TITLE}.app"))
    }
}
/// Installed from the Microsoft Store: Windows owns the folder, the start-up entry,
/// the updates and the removal. We only print.
fn from_store() -> bool {
    cfg!(windows)
        && env::current_exe().is_ok_and(|p| {
            p.components()
                .any(|c| c.as_os_str().eq_ignore_ascii_case("WindowsApps"))
        })
}
fn installed() -> PathBuf {
    if from_store()
        && let Ok(exe) = env::current_exe()
    {
        return exe.with_file_name("kiwi-imprimante.exe");
    }
    if cfg!(windows) {
        root().join(format!("{TITLE}.exe"))
    } else {
        root().join("Contents/MacOS/kiwi-imprimante")
    }
}
fn at_home() -> bool {
    if from_store() {
        return true;
    }
    let same = |p: &Path| fs::canonicalize(p).ok();
    env::current_exe()
        .ok()
        .and_then(|p| same(&p))
        .is_some_and(|p| Some(p) == same(&installed()))
}

// ── the bridge already running on this computer, if any ─────────────────────
pub fn newer(a: &str, b: &str) -> bool {
    let n = |s: &str| {
        let mut it = s.split('.').map(|p| p.parse::<u32>().unwrap_or(0));
        [
            it.next().unwrap_or(0),
            it.next().unwrap_or(0),
            it.next().unwrap_or(0),
        ]
    };
    n(a) > n(b)
}
fn agent(timeout: u64) -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout(ms(timeout))
        .redirects(0)
        .build()
}
/// All ports at once: Windows takes a second to say that a local port is closed.
fn running() -> Option<(u16, String)> {
    let asked: Vec<_> = PORTS
        .map(|p| {
            thread::spawn(move || {
                let j: Value = ureq::AgentBuilder::new()
                    .timeout_connect(ms(400))
                    .timeout(ms(1200))
                    .redirects(0)
                    .build()
                    .get(&format!("http://127.0.0.1:{p}/kiwi/ping"))
                    .call()
                    .ok()?
                    .into_json()
                    .ok()?;
                (truth(&j["ok"]) && j["name"] == NAME).then(|| (p, string(&j["version"])))
            })
        })
        .collect();
    asked
        .into_iter()
        .filter_map(|t| t.join().ok().flatten())
        .next()
}
/// Asks a desktop bridge to stop once its current ticket is out. Older bridges do not know how.
fn ask_to_quit(port: u16) -> bool {
    let cap = fs::read(home().join(".kiwi-printer-bridge.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .map(|c| string(&c["capability"]))
        .unwrap_or_default();
    agent(3000)
        .post(&format!("http://127.0.0.1:{port}/kiwi/quit"))
        .set("X-Kiwi-Bridge-Capability", &cap)
        .send_json(json!({}))
        .is_ok()
}
/// False when a bridge at least as recent already serves this computer.
fn take_over() -> bool {
    for turn in 0..40 {
        let Some((port, version)) = running() else {
            return true;
        };
        if !newer(VERSION, &version) {
            return false;
        }
        if !ask_to_quit(port) && turn % 8 == 0 {
            stop_legacy();
        }
        thread::sleep(ms(400));
    }
    true // it would not stop: serve on the next port rather than not at all
}
/// Windows looks for a bare program name next to the calling program first, and ours is
/// first opened from a downloads folder: always name the system's own copy in full.
fn system_tool(name: &str) -> PathBuf {
    #[cfg(windows)]
    return win::system_dir().join(name);
    #[cfg(not(windows))]
    PathBuf::from(name)
}
/// The Node bridge (1.0 to 1.4) people launched from their downloads, by its own file name.
fn stop_legacy() {
    if cfg!(windows) {
        run(Command::new(system_tool("taskkill.exe")).args([
            "/F",
            "/IM",
            "kiwi-printer-bridge-win*",
        ]));
    } else {
        run(Command::new("/usr/bin/pkill").args(["-f", "kiwi-printer-bridge-macos"]));
    }
}

// ── double click ────────────────────────────────────────────────────────────
fn launch() {
    let current = running();
    let keep = current.as_ref().is_some_and(|(_, v)| !newer(VERSION, v));
    if !keep && !at_home() {
        if let Err(e) = install() {
            alert(&format!(
                "L'installation n'a pas pu se terminer.\n\n{e}\n\nFermez les autres fenêtres Kiwi Imprimante, puis ouvrez à nouveau le fichier téléchargé."
            ));
            return;
        }
    }
    if !keep {
        register();
        start();
    }
    for _ in 0..60 {
        if let Some((port, version)) = running()
            && !newer(VERSION, &version)
        {
            open(&format!("http://127.0.0.1:{port}/?installed=1"));
            #[cfg(windows)]
            shortcut();
            return;
        }
        thread::sleep(ms(200));
    }
    alert(
        "Kiwi Imprimante est installée mais n'a pas démarré.\n\nRedémarrez cet ordinateur. Si le message revient, un antivirus la bloque peut-être : autorisez « Kiwi Imprimante ».",
    );
}

/// Puts `fresh` where `target` is, even while `target` is running.
fn swap(fresh: &Path, target: &Path) -> std::io::Result<()> {
    let old = target.with_extension("old");
    let _ = fs::remove_file(&old);
    let had = target.exists();
    if had {
        fs::rename(target, &old)?;
    }
    if let Err(e) = fs::rename(fresh, target) {
        if had {
            let _ = fs::rename(&old, target);
        }
        return Err(e);
    }
    let _ = fs::remove_file(&old); // refused on Windows while it runs; retried at the next start
    Ok(())
}

#[cfg(windows)]
fn install() -> Result<(), String> {
    let target = installed();
    fs::create_dir_all(root()).map_err(|e| e.to_string())?;
    let fresh = target.with_extension("new");
    fs::copy(env::current_exe().map_err(|e| e.to_string())?, &fresh).map_err(|e| e.to_string())?;
    swap(&fresh, &target).map_err(|e| e.to_string())?;
    // The start-up file our old instructions asked people to write by hand.
    if let Some(dir) = env::var_os("APPDATA") {
        let cmd = PathBuf::from(dir)
            .join("Microsoft\\Windows\\Start Menu\\Programs\\Startup\\kiwi-printer.cmd");
        if fs::read_to_string(&cmd).is_ok_and(|s| s.contains("kiwi-printer-bridge")) {
            let _ = fs::remove_file(cmd);
        }
    }
    Ok(())
}
#[cfg(target_os = "macos")]
fn install() -> Result<(), String> {
    let exe = env::current_exe().map_err(|e| e.to_string())?;
    let bundle = exe.ancestors().nth(3).ok_or("application introuvable")?;
    let target = root();
    fs::create_dir_all(target.parent().unwrap()).map_err(|e| e.to_string())?;
    bootout();
    stop_legacy();
    let fresh = target.with_extension("new");
    let _ = fs::remove_dir_all(&fresh);
    let (ok, _, e) = run(Command::new("/usr/bin/ditto").arg(bundle).arg(&fresh));
    if !ok {
        return Err(e);
    }
    let _ = fs::remove_dir_all(&target);
    fs::rename(&fresh, &target).map_err(|e| e.to_string())
}
#[cfg(not(any(windows, target_os = "macos")))]
fn install() -> Result<(), String> {
    Err("non disponible sur ce système".into())
}

// ── staying alive ───────────────────────────────────────────────────────────
/// Windows has no launchd: a tiny parent restarts the bridge if it ever crashes.
fn supervise() {
    let Ok(exe) = env::current_exe() else { return };
    let mut wait = 1000;
    loop {
        let born = now();
        let Ok(mut child) = detached(&exe, "--service") else {
            return;
        };
        let code = child.wait().ok().and_then(|s| s.code());
        match code {
            Some(0) => return,
            Some(RESTART) => {
                // The file on disk is the new version: let it supervise itself.
                let _ = detached(&installed(), "--background");
                return;
            }
            _ => {}
        }
        if now() - born > 60_000 {
            wait = 1000;
        }
        thread::sleep(ms(wait));
        wait = (wait * 2).min(60_000);
    }
}
fn detached(exe: &Path, arg: &str) -> std::io::Result<std::process::Child> {
    let mut c = Command::new(exe);
    c.arg(arg)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x08000000);
    }
    c.spawn()
}

#[cfg(windows)]
fn start() {
    let _ = detached(&installed(), "--background");
}
#[cfg(target_os = "macos")]
fn start() {
    let domain = format!("gui/{}", uid());
    run(Command::new("/bin/launchctl")
        .args(["bootstrap", &domain])
        .arg(plist()));
    run(Command::new("/bin/launchctl").args(["kickstart", &format!("{domain}/{LABEL}")]));
}
#[cfg(not(any(windows, target_os = "macos")))]
fn start() {}

#[cfg(target_os = "macos")]
fn uid() -> String {
    run(Command::new("/usr/bin/id").arg("-u"))
        .1
        .trim()
        .to_string()
}
#[cfg(target_os = "macos")]
fn plist() -> PathBuf {
    home()
        .join("Library/LaunchAgents")
        .join(format!("{LABEL}.plist"))
}
#[cfg(target_os = "macos")]
fn bootout() {
    run(Command::new("/bin/launchctl").args(["bootout", &format!("gui/{}/{LABEL}", uid())]));
}
#[cfg(target_os = "macos")]
fn register() {
    let exe = installed()
        .to_string_lossy()
        .replace('&', "&amp;")
        .replace('<', "&lt;");
    let text = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>{LABEL}</string>
<key>ProgramArguments</key><array><string>{exe}</string><string>--service</string></array>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
<key>ProcessType</key><string>Interactive</string>
</dict></plist>
"#
    );
    let file = plist();
    if fs::read_to_string(&file).is_ok_and(|s| s == text) {
        return;
    }
    let _ = fs::create_dir_all(file.parent().unwrap());
    let _ = fs::write(file, text);
}
#[cfg(not(any(windows, target_os = "macos")))]
fn register() {}

#[cfg(windows)]
mod win {
    use std::ffi::c_void;
    type Wide = *const u16;
    #[link(name = "advapi32")]
    unsafe extern "system" {
        fn RegSetKeyValueW(
            k: isize,
            sub: Wide,
            name: Wide,
            kind: u32,
            data: *const c_void,
            n: u32,
        ) -> i32;
        fn RegDeleteKeyValueW(k: isize, sub: Wide, name: Wide) -> i32;
        fn RegDeleteTreeW(k: isize, sub: Wide) -> i32;
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetSystemDirectoryW(b: *mut u16, n: u32) -> u32;
        #[cfg(target_vendor = "win7")]
        fn LoadLibraryExW(name: Wide, file: isize, how: u32) -> isize;
        #[cfg(target_vendor = "win7")]
        fn GetModuleHandleW(name: Wide) -> isize;
        #[cfg(target_vendor = "win7")]
        fn GetProcAddress(module: isize, name: *const u8) -> *const core::ffi::c_void;
        #[cfg(target_vendor = "win7")]
        fn SetDllDirectoryW(folder: Wide) -> i32;
    }
    pub fn system_dir() -> std::path::PathBuf {
        let mut b = [0u16; 260];
        let n = unsafe { GetSystemDirectoryW(b.as_mut_ptr(), 260) } as usize;
        if n == 0 || n >= 260 {
            "C:\\Windows\\System32".into()
        } else {
            String::from_utf16_lossy(&b[..n]).into()
        }
    }
    /// Once loaded from its full path, a library is found by name without a search:
    /// nothing planted beside the downloaded file can take its place.
    #[cfg(target_vendor = "win7")]
    pub fn load_system_libraries() {
        unsafe {
            SetDllDirectoryW(wide("").as_ptr()); // never the current folder
            // Windows 7 has this one since its 2011 update KB2533623: System32 and nowhere else.
            let only = GetProcAddress(
                GetModuleHandleW(wide("kernel32.dll").as_ptr()),
                c"SetDefaultDllDirectories".as_ptr().cast(),
            );
            if !only.is_null() {
                let only: extern "system" fn(u32) -> i32 = core::mem::transmute(only);
                only(0x800);
            }
        }
        // Ours, then those Windows itself looks for by name while we run. One that this
        // Windows does not have is simply not loaded.
        let later = "cryptbase.dll uxtheme.dll dwmapi.dll propsys.dll ntmarta.dll apphelp.dll \
                     profapi.dll version.dll mswsock.dll dnsapi.dll rasadhlp.dll linkinfo.dll \
                     ntshrui.dll srvcli.dll cscapi.dll slc.dll netutils.dll wkscli.dll dhcpcsvc.dll";
        for dll in include_str!("../late-dlls.txt")
            .split_whitespace()
            .chain(later.split_whitespace())
        {
            let path = wide(&system_dir().join(dll).to_string_lossy());
            unsafe { LoadLibraryExW(path.as_ptr(), 0, 8) }; // 8: its own needs come from System32 too
        }
    }
    #[link(name = "shell32")]
    unsafe extern "system" {
        fn ShellExecuteW(
            w: isize,
            verb: Wide,
            file: Wide,
            args: Wide,
            dir: Wide,
            show: i32,
        ) -> isize;
    }
    #[link(name = "user32")]
    unsafe extern "system" {
        fn MessageBoxW(w: isize, text: Wide, title: Wide, kind: u32) -> i32;
    }
    const USER: isize = 0x8000_0001u32 as i32 as isize;
    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain([0]).collect()
    }
    pub fn set(key: &str, name: &str, value: &str) {
        let v = wide(value);
        unsafe {
            RegSetKeyValueW(
                USER,
                wide(key).as_ptr(),
                wide(name).as_ptr(),
                1,
                v.as_ptr().cast(),
                v.len() as u32 * 2,
            )
        };
    }
    pub fn set_number(key: &str, name: &str, value: u32) {
        unsafe {
            RegSetKeyValueW(
                USER,
                wide(key).as_ptr(),
                wide(name).as_ptr(),
                4,
                (&raw const value).cast(),
                4,
            )
        };
    }
    pub fn unset(key: &str, name: &str) {
        unsafe { RegDeleteKeyValueW(USER, wide(key).as_ptr(), wide(name).as_ptr()) };
    }
    pub fn drop_tree(key: &str) {
        unsafe { RegDeleteTreeW(USER, wide(key).as_ptr()) };
    }
    pub fn open(what: &str) {
        unsafe {
            ShellExecuteW(
                0,
                wide("open").as_ptr(),
                wide(what).as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                1,
            )
        };
    }
    // ── a Start menu shortcut, by Windows' own objects (an unknown program that starts
    // PowerShell is what antiviruses look for, and it took seconds) ──
    #[repr(C)]
    struct Guid(u32, u16, u16, [u8; 8]);
    const fn com(a: u32) -> Guid {
        Guid(a, 0, 0, [0xC0, 0, 0, 0, 0, 0, 0, 0x46])
    }
    #[link(name = "ole32")]
    unsafe extern "system" {
        fn CoInitializeEx(r: *mut c_void, kind: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            c: *const Guid,
            o: *mut c_void,
            ctx: u32,
            i: *const Guid,
            out: *mut *mut c_void,
        ) -> i32;
    }
    /// Entry `n` of a COM object's table of functions.
    unsafe fn entry(o: *mut c_void, n: usize) -> *const c_void {
        unsafe { *(*(o as *const *const *const c_void)).add(n) }
    }
    pub fn shortcut(link: &std::path::Path, exe: &std::path::Path) {
        type Query = unsafe extern "system" fn(*mut c_void, *const Guid, *mut *mut c_void) -> i32;
        type Release = unsafe extern "system" fn(*mut c_void) -> u32;
        type SetPath = unsafe extern "system" fn(*mut c_void, Wide) -> i32;
        type Save = unsafe extern "system" fn(*mut c_void, Wide, i32) -> i32;
        let (link, exe) = (wide(&link.to_string_lossy()), wide(&exe.to_string_lossy()));
        unsafe {
            if CoInitializeEx(std::ptr::null_mut(), 2) < 0 {
                return;
            }
            let mut shell = std::ptr::null_mut();
            // ShellLink, as IShellLinkW (SetPath is its 21st function), then as IPersistFile (Save, 7th).
            if CoCreateInstance(
                &com(0x21401),
                std::ptr::null_mut(),
                1,
                &com(0x214F9),
                &mut shell,
            ) >= 0
            {
                let mut file = std::ptr::null_mut();
                std::mem::transmute::<*const c_void, SetPath>(entry(shell, 20))(
                    shell,
                    exe.as_ptr(),
                );
                if std::mem::transmute::<*const c_void, Query>(entry(shell, 0))(
                    shell,
                    &com(0x10B),
                    &mut file,
                ) >= 0
                {
                    std::mem::transmute::<*const c_void, Save>(entry(file, 6))(
                        file,
                        link.as_ptr(),
                        1,
                    );
                    std::mem::transmute::<*const c_void, Release>(entry(file, 2))(file);
                }
                std::mem::transmute::<*const c_void, Release>(entry(shell, 2))(shell);
            }
            CoUninitialize();
        }
    }
    pub fn message(text: &str, title: &str) {
        unsafe { MessageBoxW(0, wide(text).as_ptr(), wide(title).as_ptr(), 0x40 | 0x10000) };
    }
}
#[cfg(windows)]
const RUN_KEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
#[cfg(windows)]
const APP_KEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KiwiImprimante";
/// Starts with the session, and appears in Windows' own list of installed apps.
#[cfg(windows)]
fn register() {
    if from_store() {
        return;
    }
    let exe = installed().to_string_lossy().to_string();
    win::set(RUN_KEY, TITLE, &format!("\"{exe}\" --background"));
    win::set(APP_KEY, "DisplayName", TITLE);
    win::set(APP_KEY, "DisplayVersion", VERSION);
    win::set(APP_KEY, "Publisher", "Kiwi");
    win::set(APP_KEY, "DisplayIcon", &exe);
    win::set(APP_KEY, "InstallLocation", &root().to_string_lossy());
    win::set(
        APP_KEY,
        "UninstallString",
        &format!("\"{exe}\" --uninstall"),
    );
    win::set_number(APP_KEY, "NoModify", 1);
    win::set_number(APP_KEY, "NoRepair", 1);
}
#[cfg(windows)]
fn menu_link() -> Option<PathBuf> {
    env::var_os("APPDATA").map(|d| {
        PathBuf::from(d)
            .join("Microsoft\\Windows\\Start Menu\\Programs")
            .join(format!("{TITLE}.lnk"))
    })
}
/// A Start menu entry, so the page can be found again. Nice to have: a failure is ignored.
#[cfg(windows)]
fn shortcut() {
    let Some(link) = menu_link() else { return };
    if from_store() || link.exists() {
        return;
    }
    win::shortcut(&link, &installed());
}

fn open(what: &str) {
    #[cfg(windows)]
    win::open(what);
    #[cfg(not(windows))]
    run(Command::new("/usr/bin/open").arg(what));
}
fn alert(text: &str) {
    #[cfg(windows)]
    win::message(text, TITLE);
    #[cfg(not(windows))]
    run(Command::new("/usr/bin/osascript").args([
        "-e",
        "on run argv",
        "-e",
        "display dialog (item 1 of argv) with title (item 2 of argv) buttons {\"OK\"} default button 1",
        "-e",
        "end run",
        text,
        TITLE,
    ]));
}

// ── removal ─────────────────────────────────────────────────────────────────
/// Removes the app and its start-up entry. The pairing file stays, so a
/// reinstallation finds its shop and its printers again.
pub fn uninstall() {
    if from_store() {
        return;
    }
    #[cfg(windows)]
    {
        win::unset(RUN_KEY, TITLE);
        if let Some((port, _)) = running() {
            ask_to_quit(port);
            for _ in 0..25 {
                if running().is_none() {
                    break;
                }
                thread::sleep(ms(300));
            }
        }
        if let Some(link) = menu_link() {
            let _ = fs::remove_file(link);
        }
        win::drop_tree(APP_KEY);
        // A running program cannot delete its own file: hand the last step to cmd, after we exit.
        use std::os::windows::process::CommandExt;
        let _ = Command::new(system_tool("cmd.exe"))
            .raw_arg("/c %KIWI_PING% -n 3 127.0.0.1 >nul & del /q \"%KIWI_DIR%\\Kiwi Imprimante.*\" & rd \"%KIWI_DIR%\"")
            .env("KIWI_DIR", root())
            .env("KIWI_PING", system_tool("ping.exe"))
            .current_dir(env::temp_dir())
            .creation_flags(0x08000000)
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = fs::remove_file(plist());
        let _ = fs::remove_dir_all(root());
        bootout(); // last: it may stop this very process
    }
}

/// The page's « Désinstaller » runs inside the bridge itself. On Windows a second
/// process does the work, since this one must be gone before its file can be.
pub fn uninstall_from_page() {
    #[cfg(windows)]
    if from_store() {
        win::open("ms-settings:appsfeatures"); // only Windows can remove a Store app
    } else {
        let _ = detached(&installed(), "--uninstall");
    }
    #[cfg(not(windows))]
    uninstall();
}

// ── updates ─────────────────────────────────────────────────────────────────
#[derive(Debug, PartialEq)]
pub struct Offer {
    pub version: String,
    pub path: String,
    pub sha256: String,
    pub size: u64,
}
fn build_key() -> &'static str {
    if cfg!(target_os = "macos") {
        "mac"
    } else if cfg!(target_vendor = "win7") {
        "win7"
    } else if cfg!(target_arch = "x86") {
        "win-x86"
    } else {
        "win-x64"
    }
}
/// Only the holder of the signing key (never on the website) can offer an update:
/// a hijacked site or network can at worst stop updates, not push a program.
/// A CI build replaces the key to rehearse an update.
const UPDATE_KEY: &str = match option_env!("KIWI_UPDATE_KEY") {
    Some(k) => k,
    None => include_str!("../update-key.txt"),
};
fn unhex(s: &str) -> Option<Vec<u8>> {
    let s = s.trim();
    (s.len() % 2 == 0 && s.is_ascii()).then(|| {
        (0..s.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&s[i..i + 2], 16).ok())
            .collect()
    })?
}
/// /downloads/kiwi-imprimante.json is {"signed": "<the manifest, as text>", "signature": "<hex>"}.
pub fn signed(envelope: &[u8], key: &str) -> Option<Value> {
    let e: Value = serde_json::from_slice(envelope).ok()?;
    let text = e["signed"].as_str()?;
    ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, unhex(key)?)
        .verify(text.as_bytes(), &unhex(e["signature"].as_str()?)?)
        .ok()?;
    serde_json::from_str(text).ok()
}
/// Anything odd in the manifest is no offer at all.
pub fn offer(manifest: &Value, key: &str, current: &str) -> Option<Offer> {
    let version = manifest["version"].as_str()?;
    let digits = |s: &str| !s.is_empty() && s.len() < 4 && s.bytes().all(|b| b.is_ascii_digit());
    if version.split('.').count() != 3
        || !version.split('.').all(digits)
        || !newer(version, current)
    {
        return None;
    }
    let f = &manifest["files"][key];
    let path = f["path"].as_str()?;
    let name = path.strip_prefix("/downloads/")?;
    if name.is_empty()
        || !name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
        || name.contains("..")
    {
        return None;
    }
    let sha = f["sha256"].as_str()?;
    if sha.len() != 64
        || !sha
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return None;
    }
    let size = f["size"]
        .as_u64()
        .filter(|n| *n > 100_000 && *n < 25_000_000)?;
    Some(Offer {
        version: version.into(),
        path: path.into(),
        sha256: sha.into(),
        size,
    })
}
pub fn matches(body: &[u8], o: &Offer) -> bool {
    let sum = ring::digest::digest(&ring::digest::SHA256, body);
    body.len() as u64 == o.size
        && sum
            .as_ref()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>()
            == o.sha256
}
fn fetch(url: &str, max: u64, timeout: u64) -> Option<Vec<u8>> {
    use std::io::Read;
    let mut body = Vec::new();
    agent(timeout)
        .get(url)
        .call()
        .ok()?
        .into_reader()
        .take(max + 1)
        .read_to_end(&mut body)
        .ok()?;
    (body.len() as u64 <= max).then_some(body)
}
fn update(a: &App) -> Option<()> {
    let manifest = fetch(
        &format!("{}/downloads/kiwi-imprimante.json", a.url),
        20_000,
        15_000,
    )?;
    let o = offer(&signed(&manifest, UPDATE_KEY)?, build_key(), VERSION)?;
    let body = fetch(&format!("{}{}", a.url, o.path), o.size, 180_000)?;
    if !matches(&body, &o) {
        return None;
    }
    let target = installed();
    let fresh = target.with_extension(if cfg!(windows) { "new.exe" } else { "new" });
    fs::write(&fresh, &body).ok()?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&fresh, fs::Permissions::from_mode(0o755)).ok()?;
    }
    // It must start on this very computer before it may replace anything.
    if run(Command::new(&fresh).arg("--version")).1.trim() != o.version {
        let _ = fs::remove_file(&fresh);
        return None;
    }
    // Never under a ticket: a quiet minute first.
    let quiet = setting("KIWI_UPDATE_QUIET_MS", 60_000);
    while a.busy.load(Ordering::SeqCst) > 0
        || now().saturating_sub(a.last_print.load(Ordering::SeqCst)) < quiet
    {
        thread::sleep(ms(2000));
    }
    swap(&fresh, &target).ok()?;
    #[cfg(target_os = "macos")]
    run(Command::new("/usr/bin/codesign")
        .args(["--force", "--sign", "-"])
        .arg(root()));
    std::process::exit(RESTART)
}
fn setting(name: &str, default: u64) -> u64 {
    env::var(name)
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(default)
}
pub fn update_loop(a: Arc<App>) {
    if !at_home() || from_store() {
        return;
    }
    let _ = fs::remove_file(installed().with_extension("old"));
    thread::sleep(ms(setting("KIWI_UPDATE_DELAY_MS", 90_000)));
    loop {
        update(&a);
        thread::sleep(ms(6 * 60 * 60 * 1000));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn good() -> Value {
        json!({"version":"9.0.1","files":{"mac":{"path":"/downloads/kiwi-imprimante-mac","sha256":"a".repeat(64),"size":1_500_000}}})
    }
    #[test]
    fn versions() {
        assert!(newer("1.6.0", "1.4.8") && newer("1.10.0", "1.9.9") && newer("2.0.0", "1.9.9"));
        assert!(!newer("1.6.0", "1.6.0") && !newer("1.4.8", "1.6.0") && !newer("x", "1.0.0"));
    }
    #[test]
    fn offers() {
        assert_eq!(offer(&good(), "mac", "1.6.0").unwrap().version, "9.0.1");
        assert!(offer(&good(), "mac", "9.0.1").is_none(), "same version");
        assert!(
            offer(&good(), "win-x64", "1.6.0").is_none(),
            "no file for this system"
        );
        for (field, bad) in [
            ("path", json!("https://elsewhere.example/x")),
            ("path", json!("/downloads/../api/x")),
            ("path", json!("/other/x")),
            ("sha256", json!("A".repeat(64))),
            ("sha256", json!("ab")),
            ("size", json!(12)),
            ("size", json!(90_000_000)),
        ] {
            let mut m = good();
            m["files"]["mac"][field] = bad.clone();
            assert!(offer(&m, "mac", "1.6.0").is_none(), "{field} {bad}");
        }
        for v in ["9.0", "9.0.1-beta", "9.0.x", ""] {
            let mut m = good();
            m["version"] = json!(v);
            assert!(offer(&m, "mac", "1.6.0").is_none(), "version {v}");
        }
    }
    #[test]
    fn signatures() {
        use ring::signature::{Ed25519KeyPair, KeyPair};
        let hex = |b: &[u8]| b.iter().map(|b| format!("{b:02x}")).collect::<String>();
        let pair = Ed25519KeyPair::from_seed_unchecked(&[7; 32]).unwrap();
        let key = hex(pair.public_key().as_ref());
        let text = good().to_string();
        let wrap =
            |t: &str, sig: &str| json!({"signed":t,"signature":sig}).to_string().into_bytes();
        let sig = hex(pair.sign(text.as_bytes()).as_ref());
        assert_eq!(signed(&wrap(&text, &sig), &key).unwrap(), good());
        assert!(
            signed(&wrap(&text.replace("9.0.1", "9.0.2"), &sig), &key).is_none(),
            "changed text"
        );
        assert!(signed(&wrap(&text, ""), &key).is_none(), "no signature");
        assert!(
            signed(good().to_string().as_bytes(), &key).is_none(),
            "bare manifest"
        );
        assert!(
            signed(&wrap(&text, &sig), UPDATE_KEY).is_none(),
            "another key"
        );
        assert_eq!(
            unhex(UPDATE_KEY).unwrap().len(),
            32,
            "the built-in key is an Ed25519 key"
        );
    }
    #[test]
    fn digest() {
        let body = b"kiwi";
        let sum = ring::digest::digest(&ring::digest::SHA256, body);
        let sha: String = sum.as_ref().iter().map(|b| format!("{b:02x}")).collect();
        let o = |sha: &str, size| Offer {
            version: "9.0.0".into(),
            path: "/downloads/x".into(),
            sha256: sha.into(),
            size,
        };
        assert!(matches(body, &o(&sha, 4)));
        assert!(!matches(body, &o(&sha, 5)) && !matches(b"kiwo", &o(&sha, 4)));
    }
    #[test]
    fn swapping() {
        let d = tempfile::tempdir().unwrap();
        let (a, b) = (d.path().join("app.exe"), d.path().join("app.new"));
        fs::write(&b, "1").unwrap();
        swap(&b, &a).unwrap();
        fs::write(&b, "2").unwrap();
        swap(&b, &a).unwrap();
        assert_eq!(fs::read_to_string(&a).unwrap(), "2");
        assert!(swap(&d.path().join("missing"), &a).is_err());
        assert_eq!(
            fs::read_to_string(&a).unwrap(),
            "2",
            "a failed swap puts the old file back"
        );
    }
}
