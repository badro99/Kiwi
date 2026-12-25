#!/usr/bin/env node
/* tools/android-bridge-jvm-test.mjs · the Android print bridge's own Java,
 * compiled and run against fake printers.
 *
 * Until 26 Nov 2026 nothing ever ran this code: android-print-bridge-test only
 * searches the sources for strings, so the missing write deadline that froze
 * Pasta Corner's bridge for twelve minutes passed every check. This suite
 * compiles RelayClient.java and LoopWatchdog.java as shipped (android.util.Base64,
 * org.json and BridgeStore replaced by small stand-ins, nothing else) and drives
 * them against real TCP sockets:
 *   · a healthy printer                        → printed, bytes intact
 *   · a printer that accepts and never reads    → uncertain within the 8 s deadline
 *   · a refused connection                      → failed at once (server requeues)
 *   · abortPrinter() from another thread         → unblocks a stuck write at once
 *   · the watchdog                               → abort at 75 s, restart at 150 s
 *   · the update offer and the poll pacing       → bounded and from kiwi-os.com only
 *   · UpdatePolicy (1.0.8 self-update)           → fingerprint, size, quiet window, retries
 *   · AckOutbox (1.0.11)                         → lost acks kept, bounded, resent in order
 *
 * Needs a JDK (javac + java). Found from JAVA_HOME, PATH or Homebrew's openjdk.
 * Without one it prints « ○ skip: jdk unavailable » and check.js fails the run.
 * GitHub Actions runs it on every bridge change (.github/workflows/android-bridge.yml).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'bridge/android/app/src/main/java/com/kiwios/printbridge');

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
  console.log('○ skip: jdk unavailable · install a JDK (brew install openjdk@21) or set JAVA_HOME; GitHub Actions runs this suite on every bridge change');
  process.exit(0);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-bridge-jvm-'));
const put = (rel, text) => { const p = path.join(work, 'src', rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
try {
  put('org/json/JSONObject.java', `package org.json;
import java.util.*;
public class JSONObject {
  final Map<String,Object> m = new HashMap<>();
  public JSONObject() {}
  public JSONObject(String s) {}
  public JSONObject put(String k, Object v) { m.put(k, v); return this; }
  public JSONObject put(String k, int v) { m.put(k, v); return this; }
  public JSONObject put(String k, long v) { m.put(k, v); return this; }
  public JSONObject put(String k, boolean v) { m.put(k, v); return this; }
  public String optString(String k) { Object v = m.get(k); return v == null ? "" : v.toString(); }
  public String optString(String k, String d) { Object v = m.get(k); return v == null ? d : v.toString(); }
  public String getString(String k) { return optString(k); }
  public long optLong(String k, long d) { Object v = m.get(k); return v instanceof Number ? ((Number) v).longValue() : d; }
  public int optInt(String k) { return optInt(k, 0); }
  public int optInt(String k, int d) { Object v = m.get(k); return v instanceof Number ? ((Number) v).intValue() : d; }
  public boolean has(String k) { return m.containsKey(k); }
  public boolean optBoolean(String k) { return Boolean.TRUE.equals(m.get(k)); }
  public JSONObject optJSONObject(String k) { Object v = m.get(k); return v instanceof JSONObject ? (JSONObject) v : null; }
  public JSONArray optJSONArray(String k) { Object v = m.get(k); return v instanceof JSONArray ? (JSONArray) v : null; }
}`);
  put('org/json/JSONArray.java', 'package org.json;\npublic class JSONArray { final java.util.List<Object> l = new java.util.ArrayList<>(); public int length() { return l.size(); } public JSONArray put(Object v) { l.add(v); return this; } public Object opt(int i) { return i < l.size() ? l.get(i) : null; } public JSONObject optJSONObject(int i) { Object v = opt(i); return v instanceof JSONObject ? (JSONObject) v : null; } public JSONObject getJSONObject(int i) { return optJSONObject(i); } }\n');
  put('android/util/Base64.java', 'package android.util;\npublic class Base64 { public static final int DEFAULT = 0; public static byte[] decode(String s, int f) { return java.util.Base64.getDecoder().decode(s); } }\n');
  put('com/kiwios/printbridge/BridgeStore.java', 'package com.kiwios.printbridge;\nfinal class BridgeStore { static String RELAY = "http://127.0.0.1:1"; }\n');
  fs.copyFileSync(path.join(SRC, 'RelayClient.java'), path.join(work, 'src/com/kiwios/printbridge/RelayClient.java'));
  for (const f of ['LoopWatchdog.java', 'UpdatePolicy.java', 'AckOutbox.java']) fs.copyFileSync(path.join(SRC, f), path.join(work, 'src/com/kiwios/printbridge', f));
  put('com/kiwios/printbridge/Harness.java', `package com.kiwios.printbridge;
import org.json.JSONObject;
import java.io.*; import java.net.*; import java.util.*;
public class Harness {
  static int pass = 0, fail = 0;
  static void ok(boolean v, String label) { if (v) pass++; else { fail++; System.out.println("  \\u2717 " + label); } }
  static JSONObject job(String ip, int port, byte[] d) {
    return new JSONObject().put("target", new JSONObject().put("ip", ip).put("port", port))
      .put("kind", "other").put("dataB64", java.util.Base64.getEncoder().encodeToString(d));
  }
  interface Run { int go() throws Exception; }
  static Object[] timed(Run r) {
    long t0 = System.currentTimeMillis();
    try { int b = r.go(); return new Object[] { "printed", b, System.currentTimeMillis() - t0, "" }; }
    catch (RelayClient.PrinterException e) { return new Object[] { e.uncertain ? "uncertain" : "failed", 0, System.currentTimeMillis() - t0, e.getMessage() }; }
    catch (Exception e) { return new Object[] { "other", 0, System.currentTimeMillis() - t0, String.valueOf(e) }; }
  }
  static int count(byte[] hay, byte[] needle) {
    int n = 0;
    outer: for (int i = 0; i + needle.length <= hay.length; i++) { for (int j = 0; j < needle.length; j++) if (hay[i + j] != needle[j]) continue outer; n++; }
    return n;
  }
  static boolean contains(byte[] hay, byte[] needle) { return count(hay, needle) > 0; }
  /* A printer that answers the DLE EOT 1 status probe with one byte, like a real
     ESC/POS printer, and records everything else it receives. */
  static ServerSocket talkingPrinter(final ByteArrayOutputStream sink) throws Exception {
    final ServerSocket ss = new ServerSocket(0, 50, InetAddress.getByName("0.0.0.0"));
    Thread t = new Thread(() -> { try { while (true) { final Socket s = ss.accept(); new Thread(() -> { try {
      InputStream in = s.getInputStream(); OutputStream out = s.getOutputStream(); int prev2 = -1, prev1 = -1, b;
      while ((b = in.read()) >= 0) {
        synchronized (sink) { sink.write(b); }
        if (prev2 == 0x10 && prev1 == 0x04 && b == 0x01) { out.write(0x16); out.flush(); }
        prev2 = prev1; prev1 = b;
      }
    } catch (Exception e) {} }).start(); } } catch (Exception e) {} });
    t.setDaemon(true); t.start();
    return ss;
  }
  static void drain(final ServerSocket ss, final ByteArrayOutputStream sink) {
    Thread t = new Thread(() -> { try { while (true) { final Socket s = ss.accept(); new Thread(() -> { try { InputStream in = s.getInputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) >= 0) synchronized (sink) { sink.write(b, 0, n); } } catch (Exception e) {} }).start(); } } catch (Exception e) {} });
    t.setDaemon(true); t.start();
  }
  public static void main(String[] a) throws Exception {
    ServerSocket good = new ServerSocket(0);
    final ByteArrayOutputStream got = new ByteArrayOutputStream();
    Thread g = new Thread(() -> { try { while (true) { Socket s = good.accept(); new Thread(() -> { try { InputStream in = s.getInputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) >= 0) synchronized (got) { got.write(b, 0, n); } } catch (Exception e) {} }).start(); } } catch (Exception e) {} });
    g.setDaemon(true); g.start();
    ServerSocket stuck = new ServerSocket(0);
    Thread st = new Thread(() -> { List<Socket> keep = new ArrayList<>(); try { while (true) keep.add(stuck.accept()); } catch (Exception e) {} });
    st.setDaemon(true); st.start();

    byte[] receipt = new byte[9131]; for (int i = 0; i < receipt.length; i++) receipt[i] = (byte) (i * 31);
    Object[] r = timed(() -> RelayClient.print(job("127.0.0.1", good.getLocalPort(), receipt)));
    Thread.sleep(200);
    ok("printed".equals(r[0]) && (int) r[1] == 9131, "a healthy printer prints the 9 KB receipt");
    synchronized (got) { ok(Arrays.equals(got.toByteArray(), receipt), "the printer receives the exact bytes"); }

    byte[] big = new byte[8_000_000];
    r = timed(() -> RelayClient.print(job("127.0.0.1", stuck.getLocalPort(), big)));
    ok("uncertain".equals(r[0]) && String.valueOf(r[3]).contains("printer-write-timeout"), "a printer that never reads gives an uncertain result, not a hang (" + r[0] + " " + r[3] + ")");
    ok((long) r[2] >= 7500 && (long) r[2] < 12000, "the write gives up at its 8 s deadline (" + r[2] + " ms)");

    ServerSocket closed = new ServerSocket(0); int cp = closed.getLocalPort(); closed.close();
    r = timed(() -> RelayClient.print(job("127.0.0.1", cp, new byte[] { 27, 64 })));
    ok("failed".equals(r[0]) && String.valueOf(r[3]).startsWith("printer-unreachable"), "a refused printer fails (nothing sent, the server requeues)");
    ok((long) r[2] < 3500, "a refused printer fails within its short patience (" + r[2] + " ms)");
    r = timed(() -> RelayClient.print(job("127.0.0.1", cp, new byte[] { 27, 64 })));
    ok("failed".equals(r[0]) && (long) r[2] < 500, "the next ticket does not wait behind a printer known to be off (" + r[2] + " ms)");

    // Another device holds the printer: it refuses, then is free 1.2 s later (25 Dec 2026).
    ServerSocket seat = new ServerSocket(0); int lp = seat.getLocalPort(); seat.close();
    final ByteArrayOutputStream gotLate = new ByteArrayOutputStream();
    Thread opener = new Thread(() -> { try { Thread.sleep(1200); drain(new ServerSocket(lp), gotLate); } catch (Exception e) {} });
    opener.setDaemon(true); opener.start();
    byte[] slip = "BON CUISINE".getBytes("US-ASCII");
    r = timed(() -> RelayClient.print(job("127.0.0.1", lp, slip)));
    Thread.sleep(200);
    ok("printed".equals(r[0]), "a printer busy for a moment gets its ticket instead of a 10 s round trip (" + r[0] + ", " + r[2] + " ms)");
    synchronized (gotLate) { ok(count(gotLate.toByteArray(), slip) == 1, "and once only"); }

    // Asleep: the first connection request is lost, a fresh one is answered (25 Dec 2026).
    RelayClient.connectMs = 600;
    final int[] lost = { 1 }, tries = { 0 };
    RelayClient.newSocket = () -> new Socket() {
      @Override public void connect(SocketAddress at, int ms) throws IOException {
        tries[0]++;
        if (lost[0]-- > 0) { try { Thread.sleep(ms); } catch (InterruptedException e) {} throw new SocketTimeoutException("connect timed out"); }
        super.connect(at, ms);
      }
    };
    final ByteArrayOutputStream gotSleepy = new ByteArrayOutputStream();
    ServerSocket sleepy = new ServerSocket(0); drain(sleepy, gotSleepy);
    r = timed(() -> RelayClient.print(job("127.0.0.1", sleepy.getLocalPort(), slip)));
    Thread.sleep(200);
    ok("printed".equals(r[0]) && tries[0] == 2 && (long) r[2] < 1500, "a sleeping printer that misses the first connection prints on the second (" + r[0] + ", " + tries[0] + " tries, " + r[2] + " ms)");
    synchronized (gotSleepy) { ok(count(gotSleepy.toByteArray(), slip) == 1, "and once only"); }
    // Really off: two tries for the first ticket, none for its neighbours of the same round (the server
    // hands out five at a time), then one per round: the other printers do not wait behind it.
    ok(RelayClient.justTriedMs == 3000 && RelayClient.connectMs == 600, "a printer that just failed is left alone for 3 s in the shipped app (" + RelayClient.justTriedMs + ")");
    RelayClient.justTriedMs = 400;
    ServerSocket off = new ServerSocket(0); lost[0] = 99; tries[0] = 0;
    r = timed(() -> RelayClient.print(job("127.0.0.1", off.getLocalPort(), slip)));
    ok("failed".equals(r[0]) && tries[0] == 2 && (long) r[2] < 2000, "a printer that is off fails after two tries, nothing sent (" + tries[0] + " tries, " + r[2] + " ms)");
    tries[0] = 0; String offWhy = String.valueOf(r[3]);
    r = timed(() -> RelayClient.print(job("127.0.0.1", off.getLocalPort(), slip)));
    ok("failed".equals(r[0]) && tries[0] == 0 && (long) r[2] < 100 && offWhy.equals(r[3]), "its neighbour goes back to the queue at once, with the same reason (" + tries[0] + " tries, " + r[2] + " ms, " + r[3] + ")");
    Thread.sleep(450);
    r = timed(() -> RelayClient.print(job("127.0.0.1", off.getLocalPort(), slip)));
    ok("failed".equals(r[0]) && tries[0] == 1, "then one try per round until it answers (" + tries[0] + ")");
    Thread.sleep(450);
    lost[0] = 0; tries[0] = 0; drain(off, gotSleepy);
    r = timed(() -> RelayClient.print(job("127.0.0.1", off.getLocalPort(), slip)));
    ok("printed".equals(r[0]), "and it prints as soon as it is back");
    RelayClient.newSocket = Socket::new; RelayClient.connectMs = 4000; RelayClient.justTriedMs = 3000;

    final Object[][] box = new Object[1][];
    Thread w = new Thread(() -> box[0] = timed(() -> RelayClient.print(job("127.0.0.1", stuck.getLocalPort(), big))));
    w.start();
    Thread.sleep(1200);
    long t0 = System.currentTimeMillis();
    RelayClient.abortPrinter();
    w.join(10000);
    ok(!w.isAlive() && box[0] != null && !"printed".equals(box[0][0]), "abortPrinter() from another thread ends a stuck write");
    ok(System.currentTimeMillis() - t0 < 2500, "and it ends at once, not at the deadline (" + (System.currentTimeMillis() - t0) + " ms)");

    r = timed(() -> RelayClient.print(job("127.0.0.1", good.getLocalPort(), new byte[] { 27, 64 })));
    ok("printed".equals(r[0]), "the next ticket prints after a failure");

    // Deux imprimantes qui répondent à la sonde d'état (DLE EOT 1), comme
    // les vraies. Un « wake » vers la seconde pendant que la prise est ouverte
    // vers la première ne doit jamais faire imprimer le ticket suivant de la
    // seconde sur la première (prise réutilisée sous la mauvaise adresse).
    final ByteArrayOutputStream gotA = new ByteArrayOutputStream(), gotB = new ByteArrayOutputStream();
    ServerSocket pa = talkingPrinter(gotA), pb = talkingPrinter(gotB);
    // Second loopback address so the two printers differ by IP, as on a counter.
    String ipB = "127.0.0.2";
    try (Socket try2 = new Socket()) { try2.connect(new InetSocketAddress(ipB, pb.getLocalPort()), 400); } catch (Exception e) { ipB = "127.0.0.1"; }   // macOS 27 laisse la demande sans réponse 75 s
    final String ipb = ipB;
    byte[] kitchen = new byte[] { 27, 64, 'K', 'I', 'T' }, bill = new byte[] { 27, 64, 'B', 'I', 'L', 'L' };
    r = timed(() -> RelayClient.print(job("127.0.0.1", pa.getLocalPort(), kitchen)));
    ok("printed".equals(r[0]), "multi-printer: the kitchen ticket prints on A");
    JSONObject wake = new JSONObject().put("target", new JSONObject().put("ip", ipb).put("port", pb.getLocalPort())).put("kind", "wake");
    RelayClient.print(wake);
    r = timed(() -> RelayClient.print(job(ipb, pb.getLocalPort(), bill)));
    Thread.sleep(300);
    ok("printed".equals(r[0]), "multi-printer: the bill prints after a wake for B");
    synchronized (gotB) { ok(contains(gotB.toByteArray(), bill), "multi-printer: after a wake for B, B's bill reaches B"); }
    synchronized (gotA) { ok(!contains(gotA.toByteArray(), bill), "multi-printer: B's bill never comes out of A"); }
    RelayClient.keepPrinterWarm();
    r = timed(() -> RelayClient.print(job("127.0.0.1", pa.getLocalPort(), kitchen)));
    ok(RelayClient.warmTarget().equals("127.0.0.1:" + pa.getLocalPort()), "multi-printer: the last real ticket sets the printer kept warm (" + RelayClient.warmTarget() + ")");
    Thread.sleep(300);
    synchronized (gotA) { ok("printed".equals(r[0]) && count(gotA.toByteArray(), kitchen) == 2, "multi-printer: switching back to A prints on A"); }

    LoopWatchdog dog = new LoopWatchdog(0);
    ok(dog.check(74_000) == LoopWatchdog.Action.NONE, "watchdog: a 74 s iteration is left alone");
    ok(dog.check(75_000) == LoopWatchdog.Action.ABORT_IO, "watchdog: 75 s without a beat cuts the printer connection");
    ok(dog.check(100_000) == LoopWatchdog.Action.NONE, "watchdog: the cut happens once");
    ok(dog.check(150_000) == LoopWatchdog.Action.RESTART, "watchdog: 150 s without a beat restarts the app");
    dog.beat(150_000);
    ok(dog.check(200_000) == LoopWatchdog.Action.NONE && dog.check(225_000) == LoopWatchdog.Action.ABORT_IO, "watchdog: a beat resets both thresholds");

    String latest = RelayClient.VERSION;
    String[] p = latest.split("\\\\.");
    String next = p[0] + "." + p[1] + "." + (Integer.parseInt(p[2]) + 1);
    JSONObject offer = new JSONObject().put("update", new JSONObject().put("version", next).put("url", "https://kiwi-os.com/downloads/kiwi-print-bridge.apk"));
    ok("https://kiwi-os.com/downloads/kiwi-print-bridge.apk".equals(RelayClient.updateUrl(offer)), "a newer version from kiwi-os.com is offered");
    ok(RelayClient.updateUrl(new JSONObject().put("update", new JSONObject().put("version", latest).put("url", "https://kiwi-os.com/x.apk"))) == null, "the running version is not offered again");
    ok(RelayClient.updateUrl(new JSONObject().put("update", new JSONObject().put("version", next).put("url", "https://evil.example/x.apk"))) == null, "an APK from anywhere else is never offered");
    ok(RelayClient.updateUrl(new JSONObject()) == null && !RelayClient.newer("1.0.x", "1.0.6") && RelayClient.newer("1.1.0", "1.0.9") && RelayClient.newer("1.0.10", "1.0.9") && !RelayClient.newer("1.0.9", "1.0.10"), "version comparison is numeric (1.0.10 after 1.0.9) and refuses junk");

    ok(RelayClient.nextPollMs(new JSONObject().put("poll", 5000)) == 5000 && RelayClient.nextPollMs(new JSONObject().put("poll", 60000)) == 5000
      && RelayClient.nextPollMs(new JSONObject().put("poll", 50)) == 200 && RelayClient.nextPollMs(new JSONObject()) == 1000, "poll pacing stays between 200 ms and 5 s");

    // 1.0.8 · la mise à jour sans personne : quelle offre, quel fichier, quand.
    byte[] apk = new byte[300_000]; new Random(7).nextBytes(apk);
    String sha = UpdatePolicy.hex(java.security.MessageDigest.getInstance("SHA-256").digest(apk));
    java.util.function.Function<JSONObject, JSONObject> wrap = (u) -> new JSONObject().put("update", u);
    JSONObject fine = new JSONObject().put("version", next).put("url", "https://kiwi-os.com/downloads/kiwi-print-bridge.apk").put("sha256", sha.toUpperCase()).put("size", (long) apk.length);
    UpdatePolicy.Offer o = UpdatePolicy.offer(wrap.apply(fine), latest);
    ok(o != null && o.sha256.equals(sha) && o.size == apk.length && o.version.equals(next), "update: a newer APK with fingerprint and size is retained");
    ok(UpdatePolicy.offer(wrap.apply(new JSONObject().put("version", next).put("url", "https://kiwi-os.com/x.apk").put("size", 5L)), latest) == null, "update: no fingerprint, no self-install (the 1.0.7 notification instead)");
    ok(UpdatePolicy.offer(wrap.apply(new JSONObject().put("version", next).put("url", "https://evil.example/x.apk").put("sha256", sha).put("size", 5L)), latest) == null, "update: never from anywhere but kiwi-os.com");
    ok(UpdatePolicy.offer(wrap.apply(new JSONObject().put("version", latest).put("url", "https://kiwi-os.com/x.apk").put("sha256", sha).put("size", 5L)), latest) == null, "update: the running version is never reinstalled");
    ok(UpdatePolicy.offer(wrap.apply(new JSONObject().put("version", next).put("url", "https://kiwi-os.com/x.apk").put("sha256", sha).put("size", 0L)), latest) == null
      && UpdatePolicy.offer(wrap.apply(new JSONObject().put("version", next).put("url", "https://kiwi-os.com/x.apk").put("sha256", sha).put("size", 30_000_000L)), latest) == null
      && UpdatePolicy.offer(wrap.apply(new JSONObject().put("version", next).put("url", "https://kiwi-os.com/x.apk").put("sha256", "abc").put("size", 5L)), latest) == null, "update: a missing size, a 30 MB file or a malformed fingerprint is refused");
    File f = File.createTempFile("bridge", ".apk"); f.deleteOnExit();
    try (FileOutputStream out = new FileOutputStream(f)) { out.write(apk); }
    ok(UpdatePolicy.verified(f, o), "update: the exact APK passes the check");
    byte[] bad = apk.clone(); bad[123_456] ^= 1;
    try (FileOutputStream out = new FileOutputStream(f)) { out.write(bad); }
    ok(!UpdatePolicy.verified(f, o), "update: one flipped byte is refused");
    try (FileOutputStream out = new FileOutputStream(f)) { out.write(apk, 0, apk.length - 1); }
    ok(!UpdatePolicy.verified(f, o) && !UpdatePolicy.verified(new File(f.getPath() + ".none"), o), "update: a truncated or missing file is refused");
    long min = 60_000L;
    ok(!UpdatePolicy.quiet(9 * min, 0, 0) && UpdatePolicy.quiet(10 * min, 0, 0), "update: installs only after 10 minutes without a ticket");
    ok(!UpdatePolicy.quiet(60 * min, 0, 1), "update: never while a poll brought tickets");
    ok(UpdatePolicy.mayAttempt(0, 0, 0) && !UpdatePolicy.mayAttempt(59 * min, 0, 1) && UpdatePolicy.mayAttempt(60 * min, 0, 1) && !UpdatePolicy.mayAttempt(999 * min, 0, 3), "update: three tries at most, an hour apart");
    ok(UpdatePolicy.mayDownload(0, 0) && !UpdatePolicy.mayDownload(14 * min, 1) && UpdatePolicy.mayDownload(16 * min, 1), "update: a failed download is retried after 15 minutes, not every poll");
    String u1 = UpdatePolicy.downloadUrl(o, 1), u2 = UpdatePolicy.downloadUrl(o, 2);
    ok(u1.startsWith(o.url + "?v=" + next) && !u1.equals(u2), "update: every download uses a fresh address so no cache serves the old APK");

    // 1.0.11 · un acquittement perdu ne laisse plus le ticket « incertain ».
    {
      long ot0 = 1_000_000_000_000L;
      org.json.JSONArray obox = new org.json.JSONArray();
      for (int i = 0; i < 105; i++) obox = AckOutbox.append(obox, new JSONObject().put("id", "j" + i).put("ok", true).put("at", ot0));
      ok(obox.length() == AckOutbox.MAX && "j5".equals(obox.optJSONObject(0).optString("id")) && "j104".equals(obox.optJSONObject(99).optString("id")), "outbox: bounded to the 100 most recent acks, oldest dropped first");
      final java.util.List<String> sent = new java.util.ArrayList<>();
      org.json.JSONArray left = AckOutbox.flush(obox, ot0 + 1000, x -> { sent.add(x.optString("id")); return true; });
      ok(left.length() == 0 && sent.size() == 100 && "j5".equals(sent.get(0)) && "j104".equals(sent.get(99)), "outbox: once the network is back every kept ack is sent, in order");
      sent.clear();
      final int[] n = { 0 };
      left = AckOutbox.flush(obox, ot0 + 1000, x -> { sent.add(x.optString("id")); return ++n[0] < 3; });
      ok(sent.size() == 3 && left.length() == 98 && "j7".equals(left.optJSONObject(0).optString("id")), "outbox: the first failed send stops the flush and keeps the rest, failed one included");
      org.json.JSONArray mixed = new org.json.JSONArray().put(new JSONObject().put("id", "old").put("at", ot0 - AckOutbox.TTL_MS - 1)).put(new JSONObject().put("ok", true).put("at", ot0)).put(new JSONObject().put("id", "fresh").put("at", ot0));
      sent.clear();
      left = AckOutbox.flush(mixed, ot0, x -> { sent.add(x.optString("id")); return false; });
      ok(sent.size() == 1 && "fresh".equals(sent.get(0)) && left.length() == 1, "outbox: acks older than 15 minutes and rows without an id are dropped, not sent");
      ok(AckOutbox.settled(200) && AckOutbox.settled(400) && AckOutbox.settled(422) && !AckOutbox.settled(401) && !AckOutbox.settled(429) && !AckOutbox.settled(408) && !AckOutbox.settled(500) && !AckOutbox.settled(503) && !AckOutbox.settled(0), "outbox: 200 and permanent 4xx settle an ack; 401, 408, 429, 5xx and no answer keep it");
    }

    // 1.0.9 · Pasta Corner, 5 Dec 2026 : 34 min de 500 sur le poll, pendant que
    // la caisse, même réseau mais autres connexions, passait. Le pont gardait sa
    // connexion vivante, donc le même serveur. Après un 5xx, connexion neuve.
    final int[] conns = { 0 }; final String[] mode = { "ok" };
    ServerSocket relay = new ServerSocket(0);
    Thread rt = new Thread(() -> { try { while (true) { Socket s = relay.accept(); synchronized (conns) { conns[0]++; } new Thread(() -> { try {
      BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), "UTF-8")); OutputStream out = s.getOutputStream();
      while (true) { String line = in.readLine(); if (line == null) break; while ((line = in.readLine()) != null && !line.isEmpty()) {}
        String body = "ok".equals(mode[0]) ? "{\\"ok\\":true,\\"jobs\\":[]}" : "huge".equals(mode[0]) ? "<html>" + "x".repeat(9 * 1024 * 1024) + "</html>" : "batch".equals(mode[0]) ? "{\\"ok\\":true,\\"pad\\":\\"" + "A".repeat(5 * 700 * 1024) + "\\"}" : "<html>error code: 1101</html>";
        String head = (!"err".equals(mode[0]) ? "HTTP/1.1 200 OK" : "HTTP/1.1 500 Internal Server Error") + "\\r\\nContent-Type: " + ("ok".equals(mode[0]) ? "application/json" : "text/html") + "\\r\\nContent-Length: " + body.getBytes("UTF-8").length + "\\r\\nConnection: keep-alive\\r\\n\\r\\n";
        out.write((head + body).getBytes("UTF-8")); out.flush(); }
    } catch (Exception e) {} finally { try { s.close(); } catch (Exception e) {} } }).start(); } } catch (Exception e) {} });
    rt.setDaemon(true); rt.start();
    BridgeStore.RELAY = "http://127.0.0.1:" + relay.getLocalPort();
    JSONObject h1 = RelayClient.request("GET", "/api/print/jobs", "", null);
    JSONObject h2 = RelayClient.request("GET", "/api/print/jobs", "", null);
    int before; synchronized (conns) { before = conns[0]; }
    ok(h1.optInt("_status") == 200 && h2.optInt("_status") == 200 && before == 1, "relay: a healthy poll keeps its connection (" + before + " connection)");
    mode[0] = "err";
    JSONObject e1 = null; try { e1 = RelayClient.request("GET", "/api/print/jobs", "", null); } catch (Exception x) {}
    ok(e1 != null && e1.optInt("_status") == 500, "relay: a 5xx comes back as a status, not an exception");
    mode[0] = "ok";
    JSONObject h3 = RelayClient.request("GET", "/api/print/jobs", "", null);
    int after; synchronized (conns) { after = conns[0]; }
    ok(h3.optInt("_status") == 200 && after == before + 1, "relay: after a 5xx the next poll opens a fresh connection (" + before + " -> " + after + ")");
    RelayClient.request("GET", "/api/print/jobs", "", null);
    int settled; synchronized (conns) { settled = conns[0]; }
    ok(settled == after, "relay: and keeps that new one while it answers (" + settled + ")");
    mode[0] = "batch";
    JSONObject full = RelayClient.request("GET", "/api/print/jobs", "", null);
    ok(full.optInt("_status") == 200 && !full.has("error"), "relay: a full claim batch (5 x 700 KB of base64) is read whole");
    mode[0] = "huge";
    JSONObject big1 = null; try { big1 = RelayClient.request("GET", "/api/print/jobs", "", null); } catch (Exception x) {}
    ok(big1 != null && "response-too-large".equals(big1.optString("error")), "relay: a 9 MB answer (captive portal, proxy page) is refused, not buffered");
    mode[0] = "ok";
    JSONObject h4 = RelayClient.request("GET", "/api/print/jobs", "", null);
    int fresh; synchronized (conns) { fresh = conns[0]; }
    ok(h4.optInt("_status") == 200 && fresh == settled + 1, "relay: after an oversized answer the next poll opens a fresh connection (" + settled + " -> " + fresh + ")");

    System.out.println(fail == 0 ? "OK " + pass : "FAIL " + fail + " / " + (pass + fail));
    System.exit(fail == 0 ? 0 : 1);
  }
}`);
  const files = [];
  (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.java')) files.push(p); } })(path.join(work, 'src'));
  const out = path.join(work, 'out');
  fs.mkdirSync(out);
  const c = spawnSync(jdk.javac, ['-nowarn', '-encoding', 'UTF-8', '-d', out, ...files], { encoding: 'utf8' });
  if (c.status !== 0) { console.error('✗ the Android bridge does not compile:\n' + c.stderr); process.exit(1); }
  const run = spawnSync(jdk.java, ['-cp', out, 'com.kiwios.printbridge.Harness'], { encoding: 'utf8', timeout: 90000 });
  process.stdout.write(run.stdout.split('\n').filter((l) => /✗/.test(l)).map((l) => l + '\n').join(''));
  if (run.status !== 0 || !/^OK \d+/m.test(run.stdout)) {
    console.error('✗ android-bridge-jvm: ' + (run.stdout.match(/^FAIL .*$/m) || [run.stderr || 'harness did not finish'])[0]);
    process.exit(1);
  }
  console.log('✓ android-bridge-jvm · ' + run.stdout.match(/^OK (\d+)/m)[1] + ' checks on the real RelayClient and LoopWatchdog (healthy, stuck, refused, abort from the watchdog, update offer and self-update policy, poll pacing)');
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
