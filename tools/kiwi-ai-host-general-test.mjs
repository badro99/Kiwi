/* Kiwi AI · un conseil général dans le vrai tableau de bord, avec une fausse IA (kiwi-ai/fake-brain.mjs).
 *
 *   node tools/kiwi-ai-host-general-test.mjs [mot…]      KIWI_SHOTS=<dossier> garde les photos
 *
 * Le conseil dit qu'il n'est pas basé sur les chiffres, tout de suite et à la réouverture ; une question sur les chiffres sans dire
 * lequel redemande ; une vraie question garde sa réponse et ne porte jamais cette ligne. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { openHost, ROOT } from './kiwi-ai/host-kit.mjs';

const { test, dash, clean, run } = await openHost({ ai: path.join(ROOT, 'tools/kiwi-ai/fake-brain.mjs') });
const TIP = { fr: 'Conseil général, pas basé sur vos chiffres', en: 'General advice, not based on your numbers', ar: 'نصيحة عامة، غير مبنية على أرقامك' };
const enter = async (view, lang) => { const d = await dash('atlas', view, lang), p = d.page; if (view === 'phone') await p.tap('[data-kw-tab="ai"]'); else await d.open(); await d.up(); await d.settle(900); return d; };
const count = (t, x) => t.split(x).length - 1;

test('au téléphone : le conseil, sa ligne, puis une vraie question sans elle, et le conseil rouvert', async () => {
  const d = await enter('phone', 'fr'), p = d.page; await d.ask('comment répondre à un avis négatif sur google ?'); await d.press('button', 'Autoriser'); await d.settle(1200);
  let t = await d.text(); assert.match(t, /Restez calme/); assert.equal(await d.in((root) => root.querySelectorAll('.view li').length), 3, 'trois points, un par ligne'); assert.equal(count(t, TIP.fr), 1); assert.ok(!/BASÉ SUR/i.test(t.replace(TIP.fr, '')), t); await d.shot('general-phone');
  await d.ask('combien j’ai vendu hier ?'); await d.settle(900); t = await d.text(); assert.equal(count(t, TIP.fr), 1, 'une réponse avec des chiffres ne porte pas la ligne'); assert.match(t, /MAD/);
  await d.back(); if (await d.is()) await d.back(); await d.down(); await p.tap('[data-kw-tab="ai"]'); await d.up(); await d.settle(1200);
  t = await d.text(); if (!t.includes('Restez calme')) { await p.waitForFunction(() => document.querySelector('kiwi-ai').o.owner != null, { timeout: 15000 }); await d.in((root, app) => { app.menu(true); }); await new Promise((r) => setTimeout(r, 700)); await d.press('.pt button', 'avis'); await d.settle(900); t = await d.text(); } assert.match(t, /Restez calme/); assert.equal(count(t, TIP.fr), 1, 'la ligne reste à la réouverture'); clean(d); await d.close();
});
test('quel chiffre ? : Kiwi redemande et propose des boutons', async () => {
  const d = await enter('phone', 'en'); await d.ask('give me the total'); if (/Allow/.test(await d.text())) { await d.press('button', 'Allow'); await d.settle(1200); }
  const t = await d.text(); assert.match(t, /not sure which figure you mean/i, t); const chips = await d.in((root) => root.querySelectorAll('.view .next button').length); assert.equal(chips, 4); assert.ok(!/remove|hire/i.test(t), 'des chiffres, pas des décisions'); await d.shot('general-unclear'); clean(d); await d.close();
});
test('en arabe : de droite à gauche, la même ligne', async () => {
  const d = await enter('phone', 'ar'); await d.ask('كيف أتعامل مع زبون غاضب؟'); await d.press('button', 'السماح|اسمح|أوافق|نعم|الموافقة|تفعيل'); await d.settle(1200); const t = await d.text(); assert.match(t, /حافظ على هدوئك/); assert.equal(count(t, TIP.ar), 1); await d.shot('general-ar'); clean(d); await d.close();
});
await run();
