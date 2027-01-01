//! Direct Windows spooler access (winspool.drv). Replaces the PowerShell + Add-Type
//! route of the Node bridge: no child process, no temporary file, no C# compile,
//! so a ticket leaves in milliseconds instead of seconds.
use std::{ffi::c_void, ptr, thread, time::Duration};

type Handle = *mut c_void;
type Wide = *const u16;

#[repr(C)]
struct PrinterInfo2 {
    server: Wide,
    name: Wide,
    share: Wide,
    port: Wide,
    driver: Wide,
    comment: Wide,
    location: Wide,
    devmode: *const c_void,
    sepfile: Wide,
    processor: Wide,
    datatype: Wide,
    parameters: Wide,
    security: *const c_void,
    attributes: u32,
    priority: u32,
    default_priority: u32,
    start: u32,
    until: u32,
    status: u32,
    jobs: u32,
    ppm: u32,
}
#[repr(C)]
struct DocInfo1 {
    name: Wide,
    output: Wide,
    datatype: Wide,
}
#[repr(C)]
struct JobInfo1 {
    id: u32,
    printer: Wide,
    machine: Wide,
    user: Wide,
    document: Wide,
    datatype: Wide,
    text: Wide,
    status: u32,
    priority: u32,
    position: u32,
    total: u32,
    printed: u32,
    submitted: [u16; 8],
}

#[link(name = "winspool")]
unsafe extern "system" {
    fn EnumPrintersW(f: u32, n: Wide, l: u32, b: *mut u8, s: u32, need: *mut u32, got: *mut u32) -> i32;
    fn GetDefaultPrinterW(b: *mut u16, n: *mut u32) -> i32;
    fn OpenPrinterW(n: Wide, h: *mut Handle, d: *const c_void) -> i32;
    fn ClosePrinter(h: Handle) -> i32;
    fn StartDocPrinterW(h: Handle, l: u32, d: *const DocInfo1) -> u32;
    fn EndDocPrinter(h: Handle) -> i32;
    fn StartPagePrinter(h: Handle) -> i32;
    fn EndPagePrinter(h: Handle) -> i32;
    fn WritePrinter(h: Handle, b: *const u8, n: u32, w: *mut u32) -> i32;
    fn GetJobW(h: Handle, id: u32, l: u32, b: *mut u8, s: u32, need: *mut u32) -> i32;
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
unsafe fn text(p: Wide) -> String {
    if p.is_null() {
        return String::new();
    }
    unsafe {
        let mut n = 0;
        while *p.add(n) != 0 {
            n += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(p, n))
    }
}
fn last(what: &str) -> String {
    let e = std::io::Error::last_os_error();
    format!("{what} : {e}")
}

pub struct Printer {
    pub name: String,
    pub port: String,
    pub driver: String,
    pub offline: bool,
}

/// Local printers and the ones this Windows user is connected to on other computers.
pub fn list() -> Vec<Printer> {
    unsafe {
        let (mut need, mut got) = (0u32, 0u32);
        EnumPrintersW(2 | 4, ptr::null(), 2, ptr::null_mut(), 0, &mut need, &mut got);
        if need == 0 {
            return vec![];
        }
        // u64 storage keeps the returned structures aligned.
        let mut buf = vec![0u64; need as usize / 8 + 64];
        let size = (buf.len() * 8) as u32;
        if EnumPrintersW(2 | 4, ptr::null(), 2, buf.as_mut_ptr().cast(), size, &mut need, &mut got) == 0 {
            return vec![];
        }
        let items = std::slice::from_raw_parts(buf.as_ptr().cast::<PrinterInfo2>(), got as usize);
        items
            .iter()
            .map(|p| Printer {
                name: text(p.name),
                port: text(p.port),
                driver: text(p.driver),
                // WORK_OFFLINE, then OFFLINE and NOT_AVAILABLE in the live status.
                offline: p.attributes & 0x400 != 0 || p.status & (0x80 | 0x1000) != 0,
            })
            .filter(|p| !p.name.is_empty())
            .collect()
    }
}

pub fn default_name() -> String {
    unsafe {
        let mut n = 0u32;
        GetDefaultPrinterW(ptr::null_mut(), &mut n);
        if n == 0 {
            return String::new();
        }
        let mut b = vec![0u16; n as usize + 1];
        n = b.len() as u32;
        if GetDefaultPrinterW(b.as_mut_ptr(), &mut n) == 0 {
            return String::new();
        }
        text(b.as_ptr())
    }
}

/// What the spooler says about the ticket shortly after it was handed over.
fn settle(h: Handle, id: u32) -> &'static str {
    for _ in 0..16 {
        let mut buf = [0u64; 512];
        let mut need = 0u32;
        let ok = unsafe { GetJobW(h, id, 1, buf.as_mut_ptr().cast(), 4096, &mut need) };
        if ok == 0 {
            return "printed"; // the spooler no longer holds it: it went to the printer
        }
        let status = unsafe { (*buf.as_ptr().cast::<JobInfo1>()).status };
        if status & 0x40 != 0 {
            return "paper-out";
        }
        if status & 0x20 != 0 {
            return "offline";
        }
        if status & (0x1 | 0x2 | 0x200 | 0x400) != 0 {
            return "blocked";
        }
        if status & (0x80 | 0x1000) != 0 {
            return "printed";
        }
        thread::sleep(Duration::from_millis(125));
    }
    "waiting"
}

/// Sends raw ESC/POS bytes. `check` also asks the spooler what became of the ticket.
pub fn send(printer: &str, bytes: &[u8], check: bool) -> Result<(usize, &'static str), String> {
    unsafe {
        let name = wide(printer);
        let mut h: Handle = ptr::null_mut();
        if OpenPrinterW(name.as_ptr(), &mut h, ptr::null()) == 0 {
            return Err(last("imprimante inaccessible"));
        }
        let doc = wide("Kiwi");
        let mut job = 0;
        let mut failure = String::new();
        // Version 4 drivers refuse RAW and take the same bytes as XPS_PASS.
        for kind in ["RAW", "XPS_PASS"] {
            let datatype = wide(kind);
            let info = DocInfo1 { name: doc.as_ptr(), output: ptr::null(), datatype: datatype.as_ptr() };
            job = StartDocPrinterW(h, 1, &info);
            if job != 0 {
                break;
            }
            if failure.is_empty() {
                failure = last("Windows a refusé le ticket");
            }
        }
        if job == 0 {
            ClosePrinter(h);
            return Err(failure);
        }
        let mut done = 0usize;
        let mut error = None;
        if StartPagePrinter(h) == 0 {
            error = Some(last("Windows a refusé la page"));
        }
        while error.is_none() && done < bytes.len() {
            let mut wrote = 0u32;
            let left = &bytes[done..];
            if WritePrinter(h, left.as_ptr(), left.len() as u32, &mut wrote) == 0 || wrote == 0 {
                error = Some(last("écriture interrompue"));
            }
            done += wrote as usize;
        }
        EndPagePrinter(h);
        EndDocPrinter(h);
        let state = if error.is_none() && check { settle(h, job) } else { "" };
        ClosePrinter(h);
        match error {
            Some(e) => Err(e),
            None => Ok((done, state)),
        }
    }
}
