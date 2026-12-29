/* Kiwi AI dans le vrai tableau de bord : ce que partagent les essais de la porte (assets/kiwi-ai/host.js).
 *
 *   const H = await openHost();          le vrai serveur local, les commerces d'essai, Chrome ; { ai: <fichier> } branche une fausse IA
 *   H.test('nom', async () => { const d = await H.dash('atlas', 'phone'); … });
 *   await H.run();                       [mot…] sur la ligne de commande choisit ; KIWI_SHOTS=<dossier> garde les photos
 *
 * Trois fichiers s'en servent, parce qu'un seul dépassait les cinq minutes : kiwi-ai-host, kiwi-ai-host-pages, kiwi-ai-host-app. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openStage, ROOT } from './stage.mjs';

export { ROOT };
export const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export async function openHost(with_ = {}) {
const stage = await openStage(with_), SHOTS = process.env.KIWI_SHOTS && path.resolve(ROOT, process.env.KIWI_SHOTS); if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const jobs = [], test = (name, fn) => jobs.push([name, fn]);
/* Une page du tableau de bord, seconde vague passée, avec de quoi parler à Kiwi AI. */
async function dash(shop = 'atlas', view = 'phone', lang = 'fr', o = {}) {
  const d = await stage.dashboard(shop, view, lang, o), p = d.page; await p.waitForFunction(() => !document.documentElement.hasAttribute('data-kiwi-later'), { timeout: 40000 }); await nap(400);
  Object.assign(d, {
    up: () => p.waitForSelector('kiwi-ai', { timeout: 15000 }), down: () => p.waitForFunction(() => !document.querySelector('kiwi-ai'), { timeout: 5000 }), is: () => p.evaluate(() => !!document.querySelector('kiwi-ai')), old: () => p.evaluate(() => !!document.querySelector('.fa-inputwrap')),
    in: (fn, ...a) => p.evaluate(new Function('a', `const app = document.querySelector('kiwi-ai'), root = app.shadowRoot; return (${fn})(root, app, ...a)`), a),
    settle: async (ms = 500) => { await p.waitForFunction(() => { const k = document.querySelector('kiwi-ai'); return k && !k.shadowRoot.querySelector('.mark.work, .wait:not(.shot)'); }, { timeout: 20000 }); await nap(ms); },
    text: () => d.in((root) => root.querySelector('.view').innerText.replace(/[\u202f\u00a0]/g, ' ')),
    ask: async (t) => { await d.in((root, app, q) => { app.input.value = q; app.grow(); app.form.requestSubmit(); }, t); await d.settle(); },
    /* Un vrai doigt : un bouton de la bulle, à son endroit sur l'écran. */
    press: async (sel, word) => { const b = await d.in((root, app, s, w) => { const e = [...root.querySelectorAll(s)].find((x) => x.offsetWidth && (!w || new RegExp(w).test(x.innerText))); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel, word); assert.ok(b, 'bouton introuvable : ' + sel + ' ' + (word || '')); if (view === 'phone') await p.touchscreen.tap(b.x, b.y); else await p.mouse.click(b.x, b.y); await nap(350); },
    back: async () => { await p.evaluate(() => { history.back(); }); await nap(450); }, shot: async (name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); },
    /* Ce qu'un doigt toucherait à cet endroit. */
    under: (sel) => p.evaluate((s) => { const e = document.querySelector(s), r = e && e.getBoundingClientRect(); return !r || !r.width ? 'absent' : document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).tagName.toLowerCase(); }, sel),
  }); return d;
}
/* La grande réserve de ventes d'essai ne tient pas dans le navigateur : ce refus-là n'est pas de Kiwi AI. */
const clean = (d) => assert.deepEqual(d.errors.filter((e) => !/kiwi-ledger-storage-refused/.test(e)), []);
async function run() {
  const only = process.argv.slice(2), file = path.basename(process.argv[1]); let n = 0, bad = 0;
  try {
    for (const [name, fn] of jobs) { if (only.length && !only.some((w) => name.includes(w))) continue; n++; const t0 = Date.now(); try { await fn(); console.log('✓', name, `(${((Date.now() - t0) / 1000).toFixed(1)} s)`); } catch (e) { bad++; console.error('✗', name, '\n ', String(e.stack || e).split('\n').filter((l, i) => i < 6 || l.includes(file)).slice(0, 9).join('\n  ')); } }
  } finally { await stage.stop(); }
  console.log(bad ? `✗ ${bad} sur ${n}` : `✓ ${file.replace(/-test\.mjs$/, '')} · ${n}`); process.exit(bad ? 1 : 0);
}
return { stage, test, dash, clean, run };
}
