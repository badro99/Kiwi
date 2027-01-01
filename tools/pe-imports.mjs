#!/usr/bin/env node
/* pe-imports · which Windows functions a program needs before its first line runs.
 *
 *   node tools/pe-imports.mjs <file.exe> [--windows-7]
 *
 * A single function Windows 7 does not have and the program never opens there: the
 * shop only sees « point d'entrée introuvable ». No CI machine runs Windows 7, so the
 * file itself is read. --windows-7 fails on a library or a function newer than it. */
import fs from 'node:fs';

const b = fs.readFileSync(process.argv[2]), pe = b.readUInt32LE(0x3c), opt = pe + 24;
if (b.toString('latin1', pe, pe + 2) !== 'PE') throw new Error('not a Windows program');
const wide = b.readUInt16LE(opt) === 0x20b, dirs = opt + (wide ? 112 : 96);
const sections = Array.from({ length: b.readUInt16LE(pe + 6) }, (_, i) => opt + b.readUInt16LE(pe + 20) + i * 40)
  .map((s) => ({ va: b.readUInt32LE(s + 12), size: Math.max(b.readUInt32LE(s + 8), b.readUInt32LE(s + 16)), raw: b.readUInt32LE(s + 20) }));
const at = (rva) => { const s = sections.find((x) => rva >= x.va && rva < x.va + x.size); return rva - s.va + s.raw; };
const text = (rva) => { const o = at(rva); return b.toString('latin1', o, b.indexOf(0, o)); };
function names(rva) {
  const out = [];
  for (let o = at(rva); ; o += wide ? 8 : 4) {
    const v = b.readUInt32LE(o), ordinal = wide ? b.readUInt32LE(o + 4) >>> 31 : v >>> 31;
    if (!v && !ordinal) return out;
    out.push(ordinal ? '#' + (v & 0xffff) : text(v + 2));
  }
}
const found = {};
const imports = b.readUInt32LE(dirs + 8), delayed = b.readUInt32LE(dirs + 13 * 8);
if (imports) for (let o = at(imports); b.readUInt32LE(o + 12); o += 20) found[text(b.readUInt32LE(o + 12)).toLowerCase()] = names(b.readUInt32LE(o) || b.readUInt32LE(o + 16));
const atStart = Object.keys(found);
if (delayed) for (let o = at(delayed); b.readUInt32LE(o + 4); o += 32) found[text(b.readUInt32LE(o + 4)).toLowerCase()] = names(b.readUInt32LE(o + 16));
const system = b.readUInt16LE(opt + 48) + '.' + String(b.readUInt16LE(opt + 50)).padStart(2, '0');
console.log('needs Windows ' + system + ' or newer' + (wide ? ', 64-bit' : ''));
for (const [dll, f] of Object.entries(found)) console.log((atStart.includes(dll) ? '' : '(later) ') + dll + ' · ' + f.sort().join(' '));

if (process.argv[3] === '--windows-7') {
  const DLL = new Set(['advapi32', 'bcrypt', 'crypt32', 'iphlpapi', 'kernel32', 'ntdll', 'ole32', 'shell32', 'user32', 'userenv', 'winspool.drv', 'ws2_32'].map((d) => (d.includes('.') ? d : d + '.dll')));
  /* Windows 8 and later, per Microsoft's documentation. */
  const NEW = /^(GetSystemTimePreciseAsFileTime|WaitOnAddress|WakeByAddress(Single|All)|ProcessPrng|SetThreadDescription|GetThreadDescription|GetHostNameW|CreateFile2|CopyFile2|GetTempPath2[AW]|GetCurrentPackage\w*|PathCch\w*|PrefetchVirtualMemory|GetOverlappedResultEx|SetProcessMitigationPolicy|GetProcessMitigationPolicy|MapViewOfFile[23]|VirtualAlloc2|IsWow64Process2|GetDpiFor\w*|SetProcessDpiAwareness\w*|GetCurrentThreadStackLimits|WSASocketW2|ProcessSocketNotifications|BCryptProcessMultipleOperations|NtCreateWaitCompletionPacket|NtAssociateWaitCompletionPacket|NtCancelWaitCompletionPacket)$/;
  /* The libraries Windows 7 always takes from its own folder. Any other one must be
   * delayed until main has loaded it by its full path (bridge/rust/late-dlls.txt). */
  const KNOWN = /^(advapi32|gdi32|kernel32|ntdll|ole32|oleaut32|psapi|rpcrt4|setupapi|shell32|shlwapi|user32|ws2_32)\.dll$/;
  const late = fs.readFileSync(new URL('../bridge/rust/late-dlls.txt', import.meta.url), 'utf8').split(/\s+/);
  const bad = [];
  for (const dll of atStart) if (!KNOWN.test(dll)) bad.push(dll + ' is loaded before main');
  for (const dll of Object.keys(found)) if (!atStart.includes(dll) && !late.includes(dll)) bad.push(dll + ' is delayed but not in late-dlls.txt');
  if (+system > 6.01) bad.push('system ' + system);
  for (const [dll, f] of Object.entries(found)) { if (!DLL.has(dll)) bad.push(dll); bad.push(...f.filter((x) => NEW.test(x)).map((x) => dll + '!' + x)); }
  if (bad.length) { console.error('✗ not for Windows 7: ' + bad.join(', ')); process.exit(1); }
  console.log('✓ nothing newer than Windows 7');
}
