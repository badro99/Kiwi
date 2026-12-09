#!/usr/bin/env node
/* tools/printer-socket-jvm-test.mjs · the Kiwi Pro app's direct printer socket on Android
 * (app/plugins/kiwi-printer-socket, SocketSend.java), compiled as shipped and run on the JVM
 * against real TCP "printers" on loopback.
 *
 * Until 9 Dec 2026 the plugin wrote the ticket with no deadline: setSoTimeout bounds reads
 * only, so a printer that stopped reading held the plugin thread, and the till's promise,
 * forever. And any failure, even after bytes had left, came back as a plain failure, which
 * the till answers by sending the same ticket through the bridge or the relay: two tickets.
 *
 *   · healthy printer                         → ok, exact bytes
 *   · refused connection                      → « refused », not uncertain, at once
 *   · printer that accepts and never reads     → « send-timeout », uncertain, at the 8 s deadline
 *   · printer that drops the line mid-ticket   → « send-failed », uncertain
 *
 * Needs a JDK (javac + java), found like android-bridge-jvm-test. Without one it prints
 * « ○ skip: jdk unavailable » and check.js fails the run.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'app/plugins/kiwi-printer-socket/android/src/main/java/com/kiwios/printersocket/SocketSend.java');

function findJdk() {
  const homes = [process.env.JAVA_HOME,
    '/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home', '/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home',
    '/usr/local/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home', '/usr/local/opt/openjdk/libexec/openjdk.jdk/Contents/Home'].filter(Boolean);
  for (const h of homes) {
    const javac = path.join(h, 'bin', 'javac'), java = path.join(h, 'bin', 'java');
    if (fs.existsSync(javac) && fs.existsSync(java)) return { javac, java };
  }
  const probe = spawnSync('javac', ['-version'], { encoding: 'utf8' });
  if (probe.status === 0) return { javac: 'javac', java: 'java' };
  return null;
}
const jdk = findJdk();
if (!jdk) {
  console.log('○ skip: jdk unavailable · install a JDK (brew install openjdk@21) or set JAVA_HOME');
  process.exit(0);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-socket-jvm-'));
const put = (rel, text) => { const p = path.join(work, 'src', rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
try {
  fs.mkdirSync(path.join(work, 'src/com/kiwios/printersocket'), { recursive: true });
  fs.copyFileSync(SRC, path.join(work, 'src/com/kiwios/printersocket/SocketSend.java'));
  put('com/kiwios/printersocket/Harness.java', `package com.kiwios.printersocket;
import java.io.*; import java.net.*; import java.util.*;
public class Harness {
  static int pass = 0, fail = 0;
  static void ok(boolean v, String label) { if (v) pass++; else { fail++; System.out.println("  \\u2717 " + label); } }
  static String show(SocketSend.Result r) { return r.ok + " " + r.code + " uncertain=" + r.uncertain + " " + r.ms + "ms"; }
  public static void main(String[] a) throws Exception {
    ServerSocket good = new ServerSocket(0);
    final ByteArrayOutputStream got = new ByteArrayOutputStream();
    Thread g = new Thread(() -> { try { while (true) { Socket s = good.accept(); new Thread(() -> { try { InputStream in = s.getInputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) >= 0) synchronized (got) { got.write(b, 0, n); } } catch (Exception e) {} }).start(); } } catch (Exception e) {} });
    g.setDaemon(true); g.start();
    byte[] receipt = new byte[9131]; for (int i = 0; i < receipt.length; i++) receipt[i] = (byte) (i * 31);
    SocketSend.Result r = SocketSend.send("127.0.0.1", good.getLocalPort(), receipt, 4000);
    Thread.sleep(200);
    ok(r.ok && r.bytes == 9131 && !r.uncertain, "a healthy printer prints the 9 KB receipt (" + show(r) + ")");
    synchronized (got) { ok(Arrays.equals(got.toByteArray(), receipt), "the printer receives the exact bytes"); }

    ServerSocket closed = new ServerSocket(0); int cp = closed.getLocalPort(); closed.close();
    r = SocketSend.send("127.0.0.1", cp, new byte[] { 27, 64 }, 4000);
    ok(!r.ok && "refused".equals(r.code) && !r.uncertain, "a refused printer is a plain failure, nothing sent (" + show(r) + ")");
    ok(r.ms < 3000, "and it fails at once (" + r.ms + " ms)");

    ServerSocket stuck = new ServerSocket(0);
    Thread st = new Thread(() -> { List<Socket> keep = new ArrayList<>(); try { while (true) keep.add(stuck.accept()); } catch (Exception e) {} });
    st.setDaemon(true); st.start();
    byte[] big = new byte[8_000_000];
    r = SocketSend.send("127.0.0.1", stuck.getLocalPort(), big, 4000);
    ok(!r.ok && "send-timeout".equals(r.code) && r.uncertain, "a printer that never reads gives an uncertain send-timeout, not a hang (" + show(r) + ")");
    ok(r.ms >= 7500 && r.ms < 12000, "the write gives up at its 8 s deadline, never under the 4 s connect timeout (" + r.ms + " ms)");

    ServerSocket dropper = new ServerSocket(0);
    Thread dt = new Thread(() -> { try { while (true) { Socket s = dropper.accept(); new Thread(() -> { try {
      s.getInputStream().read(new byte[4096]); s.setSoLinger(true, 0); s.close(); } catch (Exception e) {} }).start(); } } catch (Exception e) {} });
    dt.setDaemon(true); dt.start();
    r = SocketSend.send("127.0.0.1", dropper.getLocalPort(), big, 4000);
    ok(!r.ok && "send-failed".equals(r.code) && r.uncertain, "a printer that drops the line mid-ticket is uncertain, never resent elsewhere (" + show(r) + ")");

    r = SocketSend.send("127.0.0.1", good.getLocalPort(), new byte[] { 27, 64 }, 4000);
    ok(r.ok, "the next ticket prints after those failures");


    System.out.println(fail == 0 ? "OK " + pass : "FAIL " + fail + " / " + (pass + fail));
    System.exit(fail == 0 ? 0 : 1);
  }
}`);
  const files = ['com/kiwios/printersocket/SocketSend.java', 'com/kiwios/printersocket/Harness.java'].map((f) => path.join(work, 'src', f));
  const out = path.join(work, 'out');
  fs.mkdirSync(out);
  const c = spawnSync(jdk.javac, ['-nowarn', '-encoding', 'UTF-8', '-d', out, ...files], { encoding: 'utf8' });
  if (c.status !== 0) { console.error('✗ SocketSend.java does not compile:\n' + c.stderr); process.exit(1); }
  const run = spawnSync(jdk.java, ['-cp', out, 'com.kiwios.printersocket.Harness'], { encoding: 'utf8', timeout: 90000 });
  process.stdout.write(run.stdout.split('\n').filter((l) => /✗/.test(l)).map((l) => l + '\n').join(''));
  if (run.status !== 0 || !/^OK \d+/m.test(run.stdout)) {
    console.error('✗ printer-socket-jvm: ' + (run.stdout.match(/^FAIL .*$/m) || [run.stderr || 'harness did not finish'])[0]);
    process.exit(1);
  }
  console.log('✓ printer-socket-jvm · ' + run.stdout.match(/^OK (\d+)/m)[1] + ' checks on the app’s Android SocketSend (healthy, refused, stuck, dropped)');
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
