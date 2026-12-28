/* Kiwi AI dans le vrai tableau de bord : le clavier. Ce qui se tape dans Kiwi AI s'écrit dans Kiwi AI, et ne lance jamais un raccourci
 * du tableau de bord (E exporter, N nouvelle vente, G puis une lettre, « / » chercher, « ? » aide). De vraies touches, pas une valeur posée.
 *
 *   node tools/kiwi-ai-host-keys-test.mjs [mot…]      KIWI_SHOTS=<dossier> garde les photos */
import assert from 'node:assert/strict';
import { openHost, nap } from './kiwi-ai/host-kit.mjs';

const { test, dash, clean, run } = await openHost();
const LINE = 'gere genre une note / en general, combien hier ?';
/* Ce qu'un raccourci ferait, compté au lieu d'être fait. */
const spy = (p) => p.evaluate(() => {
  window.__ran = []; for (const name of ['new-sale', 'export']) window.Kiwi.handlers[name] = () => { window.__ran.push(name); };
  document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('.sidebar a, .sidebar button'); if (a) window.__ran.push('menu ' + (a.dataset.nav || a.dataset.action)); }, true);
});
const ran = (p) => p.evaluate(() => [...window.__ran, ...[...document.querySelectorAll('.kp, .kb-overlay-backdrop')].map((n) => n.className.split(' ')[0])]);

for (const view of ['desktop', 'phone']) test(`${view} : une question tapée au clavier s’écrit en entier et n’ouvre rien derrière`, async () => {
  const d = await dash('atlas', view), p = d.page; await spy(p); await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(700);
  await d.in((root, app) => { app.input.focus(); }); await p.keyboard.type(LINE, { delay: 15 }); await nap(300); await d.shot('keys-' + view);
  assert.deepEqual(await ran(p), []); assert.equal(await d.in((root, app) => app.input.value), LINE); assert.equal(await d.is(), true); clean(d); await d.close();
});
test('le curseur sur un bouton de Kiwi AI, ou nulle part : les raccourcis de derrière se taisent aussi', async () => {
  const d = await dash('atlas', 'desktop'), p = d.page; await spy(p); await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(700);
  await d.in((root) => { [...root.querySelectorAll('button')].find((b) => b.offsetWidth && !b.disabled).focus(); }); await p.keyboard.type('en/?ge', { delay: 15 }); await nap(200); assert.deepEqual(await ran(p), [], 'sur un bouton');
  await d.in((root) => { root.activeElement && root.activeElement.blur(); }); assert.equal(await p.evaluate(() => document.activeElement === document.body), true); await p.keyboard.type('en/?ge', { delay: 15 }); await nap(200); assert.deepEqual(await ran(p), [], 'nulle part');
  await p.keyboard.down('Control'); await p.keyboard.press('k'); await p.keyboard.up('Control'); await nap(200); assert.deepEqual(await ran(p), [], 'Ctrl K'); clean(d); await d.close();
});
test('Entrée envoie, Échap ferme, et les raccourcis du tableau de bord reviennent après', async () => {
  const d = await dash('atlas', 'desktop'), p = d.page; await spy(p); await p.evaluate(() => { document.querySelector('.ai-btn').click(); }); await d.up(); await d.settle(700);
  await d.in((root, app) => { app.input.focus(); }); await p.keyboard.type('combien hier ?', { delay: 15 }); await p.keyboard.press('Enter'); await d.settle(700); assert.match(await d.text(), /combien hier \?[^]*Hier, vous avez fait 5 803 MAD/);
  await p.keyboard.press('Escape'); await d.down(); await nap(400); assert.deepEqual(await ran(p), []); await p.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await p.keyboard.press('e'); await p.keyboard.press('n'); await nap(200); assert.deepEqual(await ran(p), ['export', 'new-sale']); clean(d); await d.close();
});
await run();
