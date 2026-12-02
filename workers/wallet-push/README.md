# kiwi-wallet-push

Relays Apple Wallet pass-update pushes. Apple accepts them only over TLS with the
pass's own certificate, "the same certificate and private key that the creator of
the pass used to sign the original" (Apple, *Adding a Web Service to Update
Passes*). The app's `.p8` APNs key is refused on a `pass.*` topic, which is why
every iPhone card stayed frozen from 25 Nov to 2 Dec 2026. Pages Functions
cannot present a client certificate. This Worker can, through an mTLS binding.

- `POST /push` `{token, type}` with `X-Kiwi-Wallet-Secret` sends `{}` to
  `https://api.push.apple.com/3/device/<token>` on the topic `PASS_TYPE_ID`. It
  answers `{status, reason}`, which is what APNs said. The token must be hex and
  the topic is fixed here, so the Worker is not an open proxy.
- `GET /health` reports which bindings are present. It never returns a value.
- An hourly cron calls `POST https://kiwi-os.com/api/wallet/repush`, so cards
  whose push failed are told again. Cards frozen before this Worker existed
  catch up the same way.

Pages calls it from `functions/api/wallet/_notify.js` (`sendPassPush`).

## Setup (once)

From this folder:

```bash
openssl x509 -in ~/.kiwi-secrets/pass-cert.pem -noout -subject -enddate
```

Copy the `UID` (the Pass Type ID, `pass.…`) into `PASS_TYPE_ID` in
`wrangler.toml`. It must match `WALLET_APPLE_PASS_TYPE_ID` on Pages.

```bash
npx wrangler mtls-certificate upload --cert ~/.kiwi-secrets/pass-cert.pem --key ~/.kiwi-secrets/pass.key --name kiwi-wallet-pass
```

Paste the id it prints into `certificate_id` in `wrangler.toml`. Then:

```bash
openssl rand -hex 32
```

```bash
npx wrangler secret put WALLET_PUSH_SECRET
```

```bash
npx wrangler deploy
```

On the Pages project (`kiwi`), set two secrets: `WALLET_PUSH_SECRET`, with the
same value, and `WALLET_PUSH_URL`, `https://kiwi-wallet-push.<subdomain>.workers.dev/push`.
Then redeploy Pages.

Check:

- `GET https://kiwi-wallet-push.<subdomain>.workers.dev/health` should show
  `cert`, `topic` and `secret` all `true`.
- The dashboard's Carte Wallet block should show Apple Wallet as "prête" with no
  reason.
- A sale credited to a client with the card on an iPhone should change the card
  within seconds. If it doesn't, check the Worker logs for the `wallet-push`
  event (APNs status and reason).

When the pass certificate is renewed (yearly), upload the new one, change
`certificate_id` and redeploy. Update `WALLET_APPLE_CERT_PEM` and
`WALLET_APPLE_KEY_PEM` on Pages as well.
