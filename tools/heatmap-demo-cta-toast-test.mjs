#!/usr/bin/env node
/* Tableau de bord démo › carte « Vos heures creuses » › son bouton
 * (assets/daterange/hero.js renderHeatmapAi + assets/daterange/date-picker.js,
 * handler hh-ai-glovo).
 *
 * Chaque établissement de démo a son propre conseil : combo Glovo pour le
 * café, campagne Instagram pour la boutique, campagne WhatsApp pour le spa,
 * campagne tri-site pour la vue multi-sites. Le bouton, lui, répondait
 * toujours « Combo Glovo · bientôt disponible » : cliquer « Lancer la
 * campagne WhatsApp » annonçait une intégration Glovo (note Fable du
 * 30 nov. 2026). Tenu ici, sur le vrai code des deux fichiers :
 *   - la carte note sur son bouton l'établissement dont vient le conseil ;
 *   - le café garde le toast Glovo, les trois autres disent leur canal,
 *     en FR, EN et AR, sans jamais parler de Glovo ;
 *   - une ligne sans action ne laisse aucun établissement sur le bouton. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

// 1. hero.js: the card stamps the venue its hint came from on the link.
const hero = fs.readFileSync('assets/daterange/hero.js', 'utf8');
const a = hero.indexOf('function renderHeatmapAi() {');
const b = hero.indexOf('function renderGoal()', a);
const body = hero.slice(a, b);
const el = () => ({ textContent: 'old', hidden: false, style: { display: '' }, dataset: {} });
function render(rec, venue) {
  const dom = { '.hh-ai-title': el(), '.hh-ai-obs': el(), '.hh-ai-cta': el() };
  const __state = { ownData: () => false, getLang: () => 'fr' };
  const window = { KiwiVenue: { getHeatmapAiRec: () => rec, getVenue: () => venue } };
  const document = { querySelector: (s) => dom[s] || null };
  new Function('__state', 'document', 'window', body + '\nrenderHeatmapAi();')(__state, document, window);
  return dom['.hh-ai-cta'];
}
ok(render({ title: 't', obs: 'o', cta: '→ Lancer la campagne WhatsApp' }, 'spaBahia').dataset.hhVenue === 'spaBahia',
  'the link carries the venue its hint came from');
ok(!render({ title: 't', obs: 'o', cta: '' }, 'spaBahia').dataset.hhVenue, 'a line with no action leaves no venue on the link');

// 2. date-picker.js: the toast follows that venue.
const dp = fs.readFileSync('assets/daterange/date-picker.js', 'utf8');
const s = dp.indexOf('function hhSoonToast(');
const indent = dp.slice(dp.lastIndexOf('\n', s) + 1, s);
const e = dp.indexOf('\n' + indent + '}\n', s);
ok(s > 0 && e > s, 'hhSoonToast is found');
const hhSoonToast = new Function(dp.slice(s, e + indent.length + 2) + '\nreturn hhSoonToast;')();
const GLOVO = { fr: { t: 'Combo Glovo · bientôt disponible', d: 'Glovo' }, en: { t: 'Glovo combo', d: 'Glovo' }, ar: { t: 'Glovo', d: 'Glovo' } };

ok(hhSoonToast('cafeAtlas', 'fr', GLOVO) === GLOVO.fr, 'the café keeps the Glovo toast');
ok(hhSoonToast('', 'en', GLOVO) === GLOVO.en, 'no venue noted: the Glovo toast, as before');
// Arabic uses the words of the Arabic button: واتساب, المواقع.
const want = { maisonMansour: /Instagram/, spaBahia: /WhatsApp|\u0648\u0627\u062A\u0633\u0627\u0628/, fusion: /sites|\u0627\u0644\u0645\u0648\u0627\u0642\u0639/ };
for (const [venue, re] of Object.entries(want)) {
  for (const lang of ['fr', 'en', 'ar']) {
    const t = hhSoonToast(venue, lang, GLOVO);
    ok(t && t.t && t.d, `${venue}/${lang} has a title and a line`);
    ok(!/Glovo/i.test(t.t + t.d), `${venue}/${lang} never talks about Glovo`);
    ok(re.test(t.t + ' ' + t.d), `${venue}/${lang} names its own channel`);
    ok(!/\u2014/.test(t.t + t.d), `${venue}/${lang} has no em dash`);
  }
}
ok(/[\u0600-\u06FF]/.test(hhSoonToast('spaBahia', 'ar', GLOVO).t), 'Arabic copy is in Arabic');
ok(JSON.stringify(hhSoonToast('spaBahia', 'de', GLOVO)) === JSON.stringify(hhSoonToast('spaBahia', 'fr', GLOVO)), 'an unknown language falls back to French');
console.log(`✓ heatmap-demo-cta-toast · ${checks} checks`);
