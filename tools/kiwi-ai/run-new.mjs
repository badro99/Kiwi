/* Kiwi AI · le nouvel assistant passe le même examen que l'ancien, sans aucune IA.
 *
 *   node tools/kiwi-ai/run-new.mjs                 la note
 *   node tools/kiwi-ai/run-new.mjs --ko            les réponses ratées, avec ce qui manque
 *   node tools/kiwi-ai/run-new.mjs --id=tva,cnss   ces réponses-là en entier
 *   node tools/kiwi-ai/run-new.mjs --set=unseen    les quarante demandes jamais vues
 *
 * Le texte noté ici est la phrase seule, sans la fiche : c'est plus sévère que ce que voit le patron.
 * Une question laissée à l'IA n'a pas de réponse ici : elle compte comme ratée, jamais comme sa propre question. */
import { grade, score } from './grade.mjs';
import { localShop } from './shop-local.mjs';
import { runTool } from '../../assets/kiwi-ai/core/tools.mjs';
import { words } from '../../assets/kiwi-ai/core/known.mjs';
import { think } from '../../assets/kiwi-ai/core/brain.mjs';

const arg = (k) => { const a = process.argv.find((x) => x === '--' + k || x.startsWith('--' + k + '=')); return a ? a.split('=')[1] || '1' : ''; };
const { THREADS, QUESTIONS } = await import(arg('set') === 'unseen' ? './unseen.mjs' : './questions.mjs');
/* Les boutons que la fiche affiche : le barème regarde ce qu'on peut toucher. */
const BUTTONS = { propose: ['Appliquer'], message: ['Ouvrir WhatsApp'], messages: ['Ouvrir WhatsApp'], file: ['Télécharger Excel', 'Télécharger PDF'], open: ['Ouvrir la page'], page: ['Ouvrir la page'], how: ['Ouvrir la page'] };
const shops = {}; for (const k of ['atlas', 'nour']) { const { shop } = await localShop(k); shops[k] = { shop, W: (await words(shop)).card }; }
const done = {}, only = arg('id') ? arg('id').split(',') : null; let sure = 0;
for (const t of THREADS) {
  let prev = null; const { shop, W } = shops[t.shop];
  for (const q of t.qs) {
    const t0 = performance.now(), r = await think(q.q, { W, prev, screen: t.lang === 'az' ? 'fr' : t.lang === 'dj' ? 'ar' : t.lang, look: async (calls, lang) => { const out = []; for (const c of calls) out.push(await runTool(shop, c.name, c.args, lang)); return out; } });
    if (r.memory) prev = r.memory; if (r.sure) sure++;
    const cards = (r.parts || []).map((p) => p.r && p.r.card).filter(Boolean), buttons = cards.flatMap((c) => BUTTONS[c.type] || []);
    done[q.id] = { q: q.q, text: (r.sure && r.text) || '', buttons, links: cards.some((c) => /^message/.test(c.type)) ? ['https://wa.me/'] : [], ms: performance.now() - t0, parts: (r.parts || []).map((p) => `${p.name}${JSON.stringify(p.args)}${p.r.ask ? ' ?' + p.r.ask : ''} [${p.r.card ? p.r.card.type : ''}]`), focus: (r.parts || []).map((p) => p.focus).filter(Boolean).join(','), unsure: !r.sure };
  }
}
const S = score(done, QUESTIONS), { rows, ...head } = S;
for (const { q, a, g } of rows) {
  if (only ? !only.includes(q.id) : !arg('ko') || g.right) continue;
  console.log(`${g.right ? '✓' : '✗'} ${q.id} · ${q.q}\n   ${a.parts.join(' + ')}${a.focus ? ' ·' + a.focus : ''}${a.unsure ? ' PAS SÛR' : ''}\n   → ${a.text.replace(/\n+/g, ' ⏎ ') || '(rien)'}${g.right ? '' : `\n   manque : ${['facts', 'figures', 'lang', 'action'].filter((k) => g[k] === false).join(', ')}${g.figures === false ? ' ' + JSON.stringify(q.n) : ''}${g.facts === false ? ' ' + JSON.stringify(q.s || '') + (q.x ? ' sans ' + JSON.stringify(q.x) : '') : ''}${g.lang ? '' : ' (' + g.saw + ')'}`}`);
}
delete head.neurons; console.log(`comprises sans IA : ${sure} sur ${rows.length}\n` + JSON.stringify(head));
void grade;
