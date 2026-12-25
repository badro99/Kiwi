/* Kiwi AI · l'assistant d'aujourd'hui passe l'examen, dans le vrai tableau de bord.
 *
 *   node tools/kiwi-ai/run-old.mjs --out=old.json                  sans IA : ce que ses règles répondent
 *   node tools/kiwi-ai/run-old.mjs --out=old.json --ai --only=reached   seulement celles parties vers le modèle
 *
 * Un fil = une conversation neuve. On tape la question comme le patron (KiwiAgent.ask), on attend
 * que la bulle ne bouge plus, on lit la bulle, ses boutons et ses liens. Rien n'est noté ici. */
import fs from 'node:fs';
import { openStage } from './stage.mjs';

const arg = (k, d = '') => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a ? (a.split('=')[1] ?? '1') : d; };
const { THREADS } = await import(arg('set') === 'unseen' ? './unseen.mjs' : './questions.mjs');
const OUT = arg('out', '.kiwi/notes/old.json'), AI = !!arg('ai'), ONLY = arg('only'), JOBS = Number(arg('jobs', 3));
const done = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const save = () => fs.writeFileSync(OUT, JSON.stringify(done, null, 1));
const wanted = THREADS.map((t, i) => ({ ...t, i })).filter((t) => ONLY === 'reached' ? t.qs.some((q) => done[q.id]?.reached) : ONLY ? t.qs.some((q) => ONLY.split(',').includes(q.id)) : t.qs.some((q) => !done[q.id]));
const stage = await openStage({ ai: AI });

/* L'écran d'aujourd'hui ne garde parfois qu'un échange : les bulles déjà lues sont marquées avant chaque question. */
const READ = () => {
  const fresh = [...document.querySelectorAll('.fa-msg:not([data-lu])')], last = fresh.filter((x) => x.classList.contains('agent')).pop(), vis = (e) => !!e && !!(e.offsetWidth || e.offsetHeight);
  const busy = [...document.querySelectorAll('.fa-typing,[data-fa-stopwrap]')].some(vis);
  if (!last) return { text: '', busy: true };
  return { busy, text: last.innerText.trim(), buttons: [...last.querySelectorAll('button,[role=button]')].filter(vis).map((x) => x.innerText.trim() || x.getAttribute('aria-label') || '').filter(Boolean), links: [...last.querySelectorAll('a[href]')].map((x) => x.getAttribute('href')) };
};
async function worker(queue) {
  const pages = {};
  for (let t; (t = queue.shift());) {
    const key = t.shop + ':' + (t.lang === 'dj' || t.lang === 'ar' ? 'ar' : t.lang === 'en' ? 'en' : 'fr');
    let d = pages[key];
    if (!d) {
      d = pages[key] = await stage.dashboard(t.shop, 'desktop', key.split(':')[1], { storage: { ['kiwiAiCloud:' + t.shop + '@kiwi-ai.test']: 'on', kiwiAiCloud: 'on' } });
      d.asks = 0; d.open = 0;
      d.page.on('request', (q) => { if (/\/api\/ai\/ask/.test(q.url())) { d.asks++; d.open++; } });
      const end = (q) => { if (/\/api\/ai\/ask/.test(q.url())) d.open = Math.max(0, d.open - 1); };
      d.page.on('requestfinished', end); d.page.on('requestfailed', end);
      await d.until(() => !!window.KiwiAgent, null, 20000);
      /* Son historique se charge quand on l'ouvre : on attend qu'il ait tout, sinon la note serait injuste. */
      await d.page.evaluate(() => window.KiwiAgent.ask('bonjour'));
      await d.until(() => { const n = window.KiwiSales.list().length, w = window; if (n !== w.__n) { w.__n = n; w.__at = performance.now(); } return n > 900 && performance.now() - w.__at > 2500; }, null, 40000);
    }
    /* Une conversation neuve : on rouvre l'écran, puis on écrit dans sa case, comme le patron. */
    await d.page.evaluate(() => { try { window.KiwiAgent.resetConversation(); } catch (_) {} window.KiwiAgent.open(); });
    /* L'ancien écran met un instant à s'effacer : on attend qu'il n'en reste qu'un, sinon la question part dans le vide. */
    await new Promise((r) => setTimeout(r, 700));
    await d.until(() => document.querySelectorAll('[data-fa-input]').length === 1 && getComputedStyle(document.querySelector('[data-fa-input]')).visibility === 'visible', null, 8000).catch(() => {});
    for (const q of t.qs) {
      const asks = d.asks, t0 = Date.now();
      await d.page.evaluate((text) => { document.querySelectorAll('.fa-msg').forEach((x) => x.setAttribute('data-lu', '1')); const i = [...document.querySelectorAll('[data-fa-input]')].pop(); i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }, q.q);
      let last = '', since = Date.now(), first = 0, got = null;
      for (;;) {
        await new Promise((r) => setTimeout(r, 150));
        got = await d.page.evaluate(READ);
        if (got.text && !first && !got.busy) first = Date.now() - t0;
        if (got.text !== last) { last = got.text; since = Date.now(); }
        if (got.text && !got.busy && !d.open && Date.now() - since > (AI ? 1800 : 900)) break;
        if (Date.now() - t0 > (AI ? 60000 : 15000)) { got.timeout = true; break; }
      }
      done[q.id] = { q: q.q, text: got.text, buttons: got.buttons || [], links: got.links || [], first, ms: since - t0, reached: d.asks > asks || (ONLY === 'reached' && done[q.id]?.reached) || false, ai: AI && d.asks > asks, ...(got.timeout ? { timeout: true } : {}) };
      save();
    }
    process.stdout.write('.');
  }
  for (const d of Object.values(pages)) { if (d.errors.length) console.log('\nerreurs page :', d.errors.slice(0, 3)); await d.close(); }
}
/* Une file par commerce et par langue : une seule page à ouvrir pour chacune. */
const lots = {}, t0 = Date.now();
for (const t of wanted) { const l = t.lang === 'dj' || t.lang === 'ar' ? 'ar' : t.lang === 'en' ? 'en' : 'fr'; (lots[t.shop + l] = lots[t.shop + l] || []).push(t); }
const queues = Object.values(lots).flatMap((l) => l.length > 40 ? [l.slice(0, l.length >> 1), l.slice(l.length >> 1)] : [l]).sort((x, y) => y.length - x.length);
await Promise.all(Array.from({ length: Math.min(JOBS, queues.length) }, async () => { for (let l; (l = queues.shift());) await worker(l); }));
await stage.stop();
console.log(`\n${wanted.length} fils en ${Math.round((Date.now() - t0) / 1000)} s · ${Object.values(done).filter((x) => x.reached).length} demandes parties vers le modèle`);
process.exit(0);
