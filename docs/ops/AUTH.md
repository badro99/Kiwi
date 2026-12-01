# Kiwi — merchant accounts (login + lead capture)

Real email + password accounts that gate **both** apps (dashboard + caisse) and
capture every signup as a lead. Runs on the **free** Cloudflare Pages + D1 tiers.
Server-side, so it is not bypassable from the browser.

## How it works

- **Screen:** `functions/_middleware.js` serves a self-contained **Log in / Create
  account** screen for anyone who isn't authenticated. No page, CSS or image is
  served until they're in.
- **Signup / login / logout:** `functions/auth/{signup,login,logout}.js`.
  Passwords are **PBKDF2-SHA256 with a per-user salt** — the plaintext is never
  stored. Shared crypto lives in `functions/auth/_lib.js`.
- **Session:** an HttpOnly, Secure, HMAC-signed cookie (`kiwi_sess`), signed with
  `AUTH_SECRET`, valid 30 days. Returning users just log in again.
- **Accounts = leads:** the `accounts` table (email, name, business, created_ts)
  is the lead list; each signup is also mirrored to a Google Sheet (below).
- **Two ways in:**
  1. **Merchant account** — email + password (what clients use).
  2. **Staff bypass** — the shared `SITE_PASSWORD` via the "Accès équipe" link, so
     the owner + partner can demo without an account and never get locked out.

## Cloudflare setup — ✅ already provisioned (2026-07-07)

On the `kiwi-maroc` Pages project:
- D1 `accounts` table created (`schema.sql`).
- `AUTH_SECRET` set (encrypted secret) — signs sessions.
- `SITE_PASSWORD` kept (staff bypass).
- D1 bound as `DB`.

To re-provision elsewhere: apply `schema.sql`, set `AUTH_SECRET` (random 32-byte
hex), optionally `SITE_PASSWORD`, bind D1 as `DB`, deploy.

## Google Sheet mirror (the one manual step)

Cloudflare can't write to Google Sheets directly, so a tiny Google **Apps Script
web app** receives each signup and appends a row. One-time, ~3 minutes:

1. Create a Google Sheet (e.g. "Kiwi — Leads").
2. **Extensions → Apps Script**. Replace everything in `Code.gs` with:

   ```javascript
   function doPost(e) {
     var lock = LockService.getScriptLock();
     lock.waitLock(20000);
     try {
       var data = JSON.parse(e.postData.contents);
       var ss = SpreadsheetApp.getActiveSpreadsheet();
       var sheet = ss.getSheetByName('Leads') || ss.insertSheet('Leads');
       if (sheet.getLastRow() === 0) {
         sheet.appendRow(['Date', 'Email', 'Nom', 'Établissement']);
       }
       var when = data.ts ? new Date(Number(data.ts)) : new Date();
       sheet.appendRow([when, data.email || '', data.name || '', data.business || '']);
       return ContentService.createTextOutput(JSON.stringify({ ok: true }))
         .setMimeType(ContentService.MimeType.JSON);
     } catch (err) {
       return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
         .setMimeType(ContentService.MimeType.JSON);
     } finally {
       lock.releaseLock();
     }
   }
   ```

3. **Deploy → New deployment → Web app.** Execute as **Me**, Who has access
   **Anyone**. Deploy, and authorize when prompted. Copy the **Web app URL**
   (ends in `/exec`).
4. In Cloudflare → `kiwi-maroc` → Settings → Variables and secrets → **Add**:
   Type `Text`, name **`LEADS_WEBHOOK`**, value = that `/exec` URL. Save, then
   **Create deployment** (not Retry).

Now every signup appends a row to the sheet. Until `LEADS_WEBHOOK` is set, signups
still save to D1 — nothing is lost; the sheet just isn't populated yet.

## Seeing the leads

- **D1 console** (Cloudflare → D1 → `kiwi-sales` → Console):
  `SELECT created_ts, email, name, business FROM accounts ORDER BY created_ts DESC;`
- **Google Sheet:** live once `LEADS_WEBHOOK` is set.

## Two-step verification (TOTP, since 1 Dec 2026)

- **What:** Mon profil › « Vérification en deux étapes ». The owner scans a QR in
  any authenticator app (Google Authenticator, Microsoft Authenticator, 1Password),
  confirms one 6-digit code and gets ten recovery codes, shown once. From then on
  `/auth/login` answers `401 totp-required` to the right password alone, and opens
  the session only with `code` (the app's six digits or one recovery code).
- **Code:** `functions/auth/_totp.js` (RFC 6238 over WebCrypto, zero cost),
  `functions/auth/totp.js` (status, start, confirm, disable), the login gate in
  `functions/_middleware.js`, `agent-connect.html`, the native shell
  (`app/src/native-shell.js`, `app/ios/App/App/KiwiNativeShell.swift`: the iOS
  field ships with the next App Store build). Tests: `tools/account-totp-test.mjs`,
  `tools/account-2fa-browser-test.mjs`.
- **Storage:** table `account_totp` (migration `0042_account_totp.sql`). The
  secret is sealed with AES-GCM under a key derived from `AUTH_SECRET`; recovery
  codes are kept as HMACs only; `last_step` stops a code from being used twice.
- **Before the prod migration:** nothing changes. `/api/me` reports `twoStep: ''`,
  Mon profil hides the row, login works as before. The owner applies it with
  `npx wrangler d1 migrations apply kiwi-sales --remote -c wrangler.d1.toml`.
- **Turning it on** needs the current password (a stolen session cannot lock the
  owner out) and signs out the account's other devices by default, as
  `/auth/password` does; this device gets a fresh cookie. Turning it on or off
  sends a notice to the account e-mail (`sendMail`, needs `MAIL_WEBHOOK`).
- **A reset link does not bypass it:** `/auth/reset` changes the password but
  answers `{ ok, signIn: true }` without a session when the account has TOTP on.
- **Lost phone and lost recovery codes:** support confirms the owner's identity,
  then deletes the row (`DELETE FROM account_totp WHERE account_id = ?`). There is
  no console button for this yet.

## Honest limits (pilot-grade)

- **No email verification.** Emails are captured but not confirmed.
- **No password reset flow yet.** (Easy to add — a reset would need email sending.)
- **Basic brute-force posture.** No rate limiting on login yet; fine for a pilot,
  harden before real scale.
- **Single tenant of data.** All merchants share one D1; there is no per-merchant
  data isolation in the demo yet.
- **Cloudflare-only.** The gate + accounts exist only on Cloudflare Pages; GitHub
  Pages stays the open static demo.
- The Google Sheet webhook is unauthenticated (accepts any POST). Low-risk for a
  pilot; can be hardened with a shared token.
