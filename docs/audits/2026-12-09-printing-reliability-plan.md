# Printing reliability plan · 9 Dec 2026

Owner's goal: printing that never fails the shop. On generic LAN printers (port 9100) nobody can promise zero failures. What we can promise is two things. A ticket is never lost in silence. Kiwi knows within a minute, before the merchant does.

Sources:
- the incident log from 22 Nov to 9 Dec (memory `browse-print-relay`, `pasta-corner-print-bridge`);
- prod D1, read only: `print_jobs`, `print_bridges`, store docs `printdiag` and `printhub`;
- the code;
- outside research (below);
- an independent review by Fable 5.2, whose two key claims were checked in the code.

## Where we stand

Shops and how they print today:
- **Native iPad hub, socket straight to the printer:** Browse, Jon's Burgers.
- **Web till → cloud relay → Android bridge:** Pasta Corner, Mabs.
- **Web till as hub:** Santos.
- **Kitchen station not configured:** Tamilo.

The relay works when everything is alive. Pasta Corner's tickets go out in about 1 s (max 2.4 s); Mabs averages 1.6 s.

The bridge fleet is the weak point:
- **Old versions with no self-update.** SM-T720 runs 1.0.5, Blackview MEGA 2 runs 1.0.0, SM-X236B runs 1.0.4. None has the watchdog, the write deadlines or the fix for server errors (5xx), and none can update itself (that starts at 1.0.8).
- **Frequent re-pairing.** Tablets were re-paired again and again: SM-T720 four times in 7 minutes on 26 Nov.

## What still goes wrong, most important first

1. **"Printed" only means the bytes were written.** A dead connection that still looks open, or a printer out of paper, is reported as printed. The bridge reads no paper or cover status.
2. **A lost confirmation turns a printed ticket into "uncertain".** `BridgeService.java:162` catches a failed confirmation and drops it. The server would accept a late "printed" (jobs.js only updates `claimed` or `uncertain` rows), but the bridge never retries. This fits the three uncertain tickets of 5 Dec.
3. **A dead bridge or hub is found by the merchant.** `_watch.js` has no timer. "offline" is raised only when a till sends a ticket. An expired hub lease is never raised.
4. **Several devices write to the same printer.** A port 9100 printer serves one connection at a time. The Android bridge keeps its connection open and probes every 10 s for up to 7 days. An iPad or till writing to that printer directly collides with it.
5. **Tablets we cannot update:** 1.0.0, 1.0.4 and 1.0.5.
6. **Waiter orders need the iPad hub in the foreground.** iOS suspends the app otherwise, and every client fix waits for an App Store build.
7. **One printer stalls the others.** The bridge loop runs one job at a time, and a dead printer costs 5 s per poll.
8. **The cloud sits between a till and a printer 2 m away.** A Cloudflare error stops all web-till printing (5 Dec: 34 min).

## Research

- **Port 9100 serves one session at a time.** A dead but open connection lets the write "succeed".
- **ESC/POS status commands.** `DLE EOT n` reports online, cover open, paper end and error in real time. `GS r` / ASB report status in order with the job. Some Epson models stay silent while offline unless a memory switch is changed, so every read needs a timeout. The status tables in python-escpos and escpos-php are good references.
- **Printers that fetch their own jobs.** Star CloudPRNT (HTTP, and "Next" over MQTT) and Epson Server Direct Print poll the server or subscribe to it, then report a print result. Star printers remember their last 10 job tokens and refuse duplicates. Sunmi NT311/NT312 kitchen printers speak MQTT/HTTPS with ESC/POS. All of these take the tablet out of the chain.
- **Android battery killers.** dontkillmyapp.com lists Samsung (adaptive battery, "put apps to sleep") and Blackview (DuraSpeed, Auto clean-up) as killing foreground services. Android Enterprise device-owner / lock-task mode makes a dedicated device. It is free and also allows silent updates.
- **Prior art:** WCPOS warns when a printer has not fetched jobs for N minutes.
- **Not adopting:**
  - QZ Tray (Java plus certificates).
  - A new encoder library (ours is tested).
  - CloudPRNT/Sunmi for printers merchants already own. These stay a later, optional tier.

## Target design

- **Keep:**
  - the server queue as the single source of truth;
  - the idempotent deposit;
  - "uncertain is never reprinted blindly";
  - Bluetooth/USB for counter receipts.
- **One writer per printer.** Each printer gets one owner device, recorded in the `printstations` doc. Every other device sends its tickets through the relay.
- **Status readback.**
  - Before a job: `DLE EOT` with a short timeout (paper end and cover open show on the till).
  - After the cut: an in-band status read.
  - Learn per printer whether it answers. A printer that answers confirms the print. One that never answers stays "sent, unconfirmed".
- **Bridge internals:**
  - one worker per printer, with a circuit breaker;
  - confirmations saved on disk and retried until the server has them.
- **PC tills:** a local bridge (Rust) as the primary path, the relay as fallback.
- **Waiter orders:** a shop with waiter ordering gets a bridge, and the waiter's phone sends kitchen tickets to the relay itself. The iPad hub becomes a fallback.
- **Retire the Node bridge.** Android and Rust stay; three codebases is too many.
- **Polling stays the source of truth.** A Durable Object WebSocket "poke" can cut latency later.

## Plan

### Week 1
1. **Confirmation retry.** The bridge saves its confirmation on disk and retries until the server answers (Android 1.0.11, Rust 1.5.2).
2. **Heartbeat every minute, during opening hours** (a free Cloudflare scheduled Worker, like `workers/morning-push`). It raises an operator task and an e-mail when:
   - a bridge has been silent for 3 min;
   - a hub lease has expired;
   - a ticket has been claimed for more than 30 s;
   - a bridge runs below the minimum version.
3. **Fleet clean-up.**
   - One visit per shop to reinstall the old tablets (1.0.0, 1.0.4, 1.0.5) and set them up as dedicated devices.
   - One writer per printer, set by configuration.
   - A minimum-version banner on the till.

### Month
- Status readback with per-printer capability and paper-out alerts.
- One worker per printer, with a circuit breaker.
- Device-owner provisioning documented for installers.
- Waiter phones send to the relay directly.
- Local Rust bridge for PC tills.
- A fleet page in the operator console: version, last seen, last print, uncertain rate, connect and write times.

### Quarter
- Retire the Node bridge.
- Durable Object poke.
- Optional CloudPRNT/Sunmi endpoint and a "Kiwi-certified" hardware list:
  - Ethernet printers only (never Wi-Fi), with a DHCP reservation;
  - a model checked to answer status commands;
  - a dedicated tablet on a charger, or the till PC running the bridge.
- A printer simulator in the gate (dead-but-open connection, slow reader, refused second connection).
