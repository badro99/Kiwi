/* Kiwi AI · le nouvel assistant passe l'examen sur son vrai écran de téléphone, sans aucune IA.
 *
 *   node tools/kiwi-ai/run-screen.mjs                          la note
 *   node tools/kiwi-ai/run-screen.mjs --set=unseen --ko        les demandes jamais vues, et ce qui manque
 *   node tools/kiwi-ai/run-screen.mjs --out=.kiwi/notes/new.json
 *
 * Le même barème que run-old.mjs : on lit ce qui est affiché (la phrase, la fiche, les boutons), rien d'autre.
 * L'IA est coupée : une question qu'elle aurait prise compte comme ratée, même si l'écran montre « le plus proche ». */
import fs from 'node:fs';
import { grade, score } from './grade.mjs';
import { openPreview } from './preview.mjs';

const arg = (k) => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a ? a.split('=')[1] || '1' : ''; };
const { THREADS, QUESTIONS } = await import(arg('set') === 'unseen' ? './unseen.mjs' : './questions.mjs');
const only = arg('id') ? arg('id').split(',') : null, V = await openPreview(), done = {}, screen = (l) => (l === 'az' ? 'fr' : l === 'dj' ? 'ar' : l);
const LEFT = /Je ne suis pas sûr d’avoir bien compris|I’m not sure I understood|لست متأكدا أنني فهمت|Cette question demande l’IA|This question needs the AI|هذا السؤال يحتاج/;
const lots = {}; for (const t of THREADS) if (!only || t.qs.some((q) => only.includes(q.id))) (lots[t.shop + ':' + screen(t.lang)] ||= []).push(t);
async function lot([key, list]) {
  const [shop, lang] = key.split(':'), p = await V.page({ shop, lang, ai: 'off' });
  for (const t of list) {
    await p.in((root, app) => { app.asker.stop(); app.mem.talk = null; app.go('talk'); }); await p.settle(250);
    for (const q of t.qs) {
      const t0 = Date.now(); await p.ask(q.q, false); await p.settle(420);
      const a = await p.in((root) => { const it = [...root.querySelectorAll('.it')].pop(); if (!it) return { text: '', buttons: [], links: [] }; const vis = (e) => !!(e.offsetWidth || e.offsetHeight); const typed = [...it.querySelectorAll('textarea')].map((t) => t.value), said = it.querySelector('.say, .txt'); return { text: [it.innerText.trim(), ...typed].join('\n'), said: said ? said.innerText.trim() : undefined, buttons: [...it.querySelectorAll('button')].filter(vis).map((b) => b.innerText.trim() || b.getAttribute('aria-label') || '').filter(Boolean), links: [...it.querySelectorAll('a[href]')].map((x) => x.getAttribute('href')) }; });
      const left = LEFT.test(a.text); if (a.buttons.some((b) => /whatsapp|واتساب/i.test(b))) a.links.push('https://wa.me/');
      done[q.id] = { q: q.q, ...a, ...(left ? { text: '', buttons: [], links: [], unsure: true } : {}), ms: Date.now() - t0 };
    }
  }
  if (p.errors.length) console.log('erreurs', key, p.errors.slice(0, 3)); await p.close();
}
const queue = Object.entries(lots).sort((a, b) => b[1].length - a[1].length); await Promise.all([0, 1, 2].map(async () => { for (let l; (l = queue.shift());) await lot(l); })); await V.stop();
const S = score(done, QUESTIONS), { rows, ...head } = S; if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(done, null, 1));
for (const { q, a, g } of rows) if (only ? only.includes(q.id) : arg('ko') && !g.right) console.log(`${g.right ? '✓' : '✗'} ${q.id} · ${q.q}\n   → ${a.unsure ? '(laissée à l’IA)' : a.text.replace(/\n+/g, ' ⏎ ').slice(0, 900)}${g.right ? '' : `\n   manque : ${['facts', 'figures', 'lang', 'action'].filter((k) => g[k] === false).join(', ')} ${JSON.stringify(q.n || '')} ${JSON.stringify(q.s || '')}`}`);
delete head.neurons; console.log(`répondues sans IA : ${rows.filter((x) => !x.a.unsure).length} sur ${rows.length} · justes : ${rows.filter((x) => x.g.right).length}\n` + JSON.stringify(head));
void grade; process.exit(0);
