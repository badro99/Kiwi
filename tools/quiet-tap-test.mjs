/* Commerce calme (aucune vente depuis sept jours, compte de test) : ce que coûte
 * un toucher. Vu en ligne le 24 décembre 2026 : deux touchers à trois secondes
 * d'écart relisaient toute la caisse deux fois, 26 puis 28 requêtes, parce que
 * wake() regardait une valeur que chaque réponse de /api/config remet à « quiet ».
 * Le vrai assets/kiwi-env.js et le vrai assets/caisse-refresh.js tournent ici
 * ensemble, sur une horloge simulée, devant un serveur qui répond « quiet » (« live » pour les deux derniers cas :
 * au calme, revenir sur la fenêtre ne réveille rien, c'est voulu). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ENV = '/* Shared read admission.' + read('assets/kiwi-env.js').split('/* Shared read admission.')[1];
const T0 = Date.UTC(2026, 11, 24, 12, 0, 0);
const QUIET = 40 * 60000;   // un écran allumé ou touché reste en direct une demi-heure (kiwi-env.js › ACTIVE_MS) : le calme ne vient qu'après

function till(pollMode = 'quiet') {
  let now = T0, seq = 0;
  const timers = new Map(), handlers = new Map(), net = [];
  const listen = (type, fn) => handlers.set(type, [...(handlers.get(type) || []), fn]);
  const send = (e) => { for (const fn of handlers.get(e.type) || []) fn(e); };
  const document = {
    hidden: false, readyState: 'complete', head: { appendChild() {} }, documentElement: { lang: 'fr' },
    addEventListener: listen, dispatchEvent: send, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    createElement: () => ({ style: {}, classList: { add() {} }, addEventListener() {}, setAttribute() {} }),
  };
  const window = {
    KiwiEnv: { isReal: () => true }, addEventListener: listen, dispatchEvent: send,
    fetch: async (url) => { net.push({ at: now - T0, url: String(url) }); return new Response(JSON.stringify({ ok: true, pollMode }), { status: 200 }); },
  };
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
  const ctx = vm.createContext({
    window, document, console, URL, URLSearchParams, Promise, Map, Error, Response, Date: Clock,
    location: new URL('https://kiwi.test/kiwi-caisse.html'), navigator: { onLine: true },
    localStorage: { getItem: () => null }, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    setTimeout(fn, ms) { timers.set(++seq, { fn, at: now + (ms || 0) }); return seq; }, clearTimeout(id) { timers.delete(id); },
    setInterval() { return 0; }, clearInterval() {},
  });
  ctx.globalThis = ctx;
  vm.runInContext(ENV, ctx, { filename: 'kiwi-env.js' });
  const get = (path) => window.fetch('/api/' + path).then((r) => r.ok).catch(() => false);
  window.KiwiCloudDoc = { pullAll: () => Promise.all(['store?feature=receipt', 'store?feature=stock', 'store?feature=policies'].map(get)).then(() => false) };
  window.KiwiCaisseCarte = { fetch: () => get('menu').then(() => false) };
  window.KiwiConfig = { reload: () => get('config') };
  window.KiwiOrderInbox = { refresh: () => get('order/queue').then(() => 0) };
  vm.runInContext(read('assets/caisse-refresh.js'), ctx, { filename: 'caisse-refresh.js' });
  const settle = async () => { for (let i = 0; i < 80; i += 1) await Promise.resolve(); await new Promise((r) => setImmediate(r)); for (let i = 0; i < 80; i += 1) await Promise.resolve(); };
  return {
    window, document, net, settle,
    fire: (type, extra = {}) => { send({ type, isTrusted: true, ...extra }); return settle(); },
    count: () => net.length,
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        now = Math.max(now, next[1].at); timers.delete(next[0]); next[1].fn(); await settle();
      }
      now = end; await settle();
    },
  };
}

/* 1. Le premier toucher après le calme relit tout, une fois ; les suivants ne relisent rien. */
{
  const t = till();
  t.window.KiwiPoll.hint('quiet');
  await t.advance(QUIET);
  let before = t.count();
  await t.fire('pointerdown'); await t.advance(1000);
  assert.equal(t.count() - before, 6, 'the first tap after a quiet period reads everything once');
  assert.equal(t.window.KiwiPoll.mode(), 'live', 'and the till is live');
  before = t.count();
  for (let i = 0; i < 5; i += 1) { await t.fire('pointerdown'); await t.fire('keydown'); await t.advance(3000); }
  assert.equal(t.count() - before, 0, 'ten touches in the next fifteen seconds read nothing again (was: the whole till each time)');
  console.log('✓ quiet shop: the first tap reads everything once, the next ones nothing');
}

/* 2. Toucher prolonge le direct : tant qu'on s'en sert, la caisse ne se rendort pas. */
{
  const t = till();
  t.window.KiwiPoll.hint('quiet');
  await t.advance(QUIET);
  await t.fire('pointerdown'); await t.advance(1000);
  for (let i = 0; i < 6; i += 1) { await t.advance(40000); await t.fire('pointerdown'); assert.equal(t.window.KiwiPoll.mode(), 'live', 'still live after ' + (i + 1) + ' taps 40 s apart'); }
  const alive = t.count();
  assert.equal(await t.window.fetch('/api/feed').then((r) => r.ok), true, 'an ordinary read goes through while the till is in use');
  assert.equal(t.count(), alive + 1);
  console.log('✓ quiet shop: a till in use stays live');
}

/* 3. Après un vrai calme, le toucher suivant relit de nouveau tout. */
{
  const t = till();
  t.window.KiwiPoll.hint('quiet');
  await t.advance(QUIET);
  await t.fire('pointerdown'); await t.advance(1000);
  await t.advance(45 * 60000);
  assert.equal(t.window.KiwiPoll.mode(), 'quiet', 'untouched for three quarters of an hour, the till is quiet again');
  const before = t.count();
  await t.fire('pointerdown'); await t.advance(1000);
  assert.equal(t.count() - before, 6, 'the next tap reads everything again');
  console.log('✓ quiet shop: after a real rest, one tap wakes everything again');
}

/* 4. Une vente et une écriture acceptée ne relancent pas tout à chaque fois non plus. */
{
  const t = till();
  t.window.KiwiPoll.hint('quiet');
  await t.advance(QUIET);
  await t.fire('pointerdown'); await t.advance(1000);
  const before = t.count();
  for (let i = 0; i < 3; i += 1) { await t.window.fetch('/api/sale', { method: 'POST' }); await t.fire('kiwi:sale-paid'); await t.advance(2000); }
  assert.equal(t.count() - before, 3, 'three sales are three writes, not three writes and three full reloads');
  console.log('✓ quiet shop: a sale does not reload the till');
}

/* 5. Revenir sur la fenêtre : une relève complète, pas une par aller-retour, et rien de perdu. */
{
  const t = till('live');
  await t.advance(5 * 60000);
  let before = t.count();
  t.document.hidden = false; await t.fire('visibilitychange'); await t.fire('focus'); await t.advance(1000);
  assert.equal(t.count() - before, 6, 'coming back reads everything at once');
  before = t.count();
  for (let i = 0; i < 4; i += 1) { await t.fire('focus'); await t.advance(2000); }
  assert.equal(t.count() - before, 0, 'four more window changes in the next eight seconds start nothing');
  await t.advance(8000);
  assert.equal(t.count() - before, 6, 'one reading at the end of the fifteen seconds covers them all');
  before = t.count();
  await t.advance(14000);
  assert.equal(t.count() - before, 0, 'and no second one on top of it');
  await t.advance(16000); before = t.count();
  await t.fire('focus'); await t.advance(1000);
  assert.ok(t.count() - before >= 6, 'later, coming back is immediate again');
  console.log('✓ window focus: at most one full reading per 15 s, the last change is never lost');
}

/* 6. Le retour sur l'onglet passe devant un réveil de la ligne prévu plus tard. */
{
  const t = till('live');
  await t.advance(5 * 60000);
  await t.fire('focus'); await t.advance(1000);
  const before = t.count();
  await t.fire('kiwi:request-wake', { detail: { source: 'socket' } });   // attend la 30e seconde
  await t.fire('focus');                                                 // veut la 15e
  await t.advance(13000);
  assert.equal(t.count() - before, 0, 'nothing before the fifteenth second');
  await t.advance(2000);
  assert.equal(t.count() - before, 6, 'read at the fifteenth second, not at the thirtieth');
  await t.advance(14000);
  assert.equal(t.count() - before, 6, 'and the later appointment is not kept twice');
  console.log('✓ window focus: the earlier of two waiting readings wins, and there is only one');
}
