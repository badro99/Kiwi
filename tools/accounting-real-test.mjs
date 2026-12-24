/* Tableau de bord › Comptabilité, pour un vrai commerce (Fable, 1er déc. 2026 :
 * « les chiffres sont simulés, rien n'est calculé à partir d'un vrai commerce »,
 * 3,5/10).
 *
 * assets/accounting.js est le livre de démonstration du Café Atlas. Pour une
 * vraie session, il montrait « Votre comptabilité est prête… Kiwi tient vos
 * livres, prépare vos déclarations TVA et vos fiches de paie, automatiquement » :
 * une promesse que rien ne tenait. Il ouvre maintenant les vraies surfaces qui
 * tiennent ces chiffres, et dit ce que Kiwi ne fait pas :
 *   - aucun chiffre du livre de démonstration, aucune promesse « automatiquement » ;
 *   - quatre portes réelles : Rapports (dossier du mois), Dépenses, Paie,
 *     Espace comptable ; un appui ferme le tiroir et ouvre la surface ;
 *   - une ligne honnête : rien n'est déposé à la DGI ;
 *   - français, anglais, arabe ; la démo locale garde son livre. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed += 1; console.log('  ✓ ' + m); };
const SRC = fs.readFileSync('assets/accounting.js', 'utf8');

function world({ real, lang = 'fr' }) {
  const calls = [];
  let drawer = null, clickFn = null, closed = 0;
  const handlers = {};
  ['nav-reports', 'nav-expenses', 'nav-payroll', 'settings-accountant'].forEach((n) => { handlers[n] = () => calls.push(n); });
  const root = { classList: { add() {} }, addEventListener: (t, fn) => { if (t === 'click') clickFn = fn; }, querySelectorAll: () => [], querySelector: () => null, isConnected: true };
  const window = {
    Kiwi: { handlers, toast() {}, drawer: (o) => { drawer = o; return { el: root, close: () => { closed += 1; } }; } },
    KiwiEnv: { isReal: () => real }, KiwiI18n: { getLang: () => lang, setLang() {} },
  };
  const document = { getElementById: () => ({}), createElement: () => ({}), head: { appendChild() {} }, documentElement: { lang } };
  vm.runInNewContext(SRC, { window, document, setTimeout, console, Math, Intl, Number, String, Array, Object, JSON });
  window.KiwiComptable.open('apercu');
  const click = (action) => clickFn({ target: { closest: (sel) => (sel === '[data-ac-real]' ? { getAttribute: () => action, dataset: { acReal: action } } : null) } });
  return { body: () => drawer.body, calls, click, closed: () => closed, book: () => window.KiwiComptable.data };
}

const demoFigures = /842|Café Atlas|188\s?101|465\s?000/;
const promise = { fr: /automatiquement/, en: /automatically/, ar: /تلقائي/ };
const doors = {
  fr: ['Rapports', 'Dépenses', 'Paie', 'Espace comptable', 'DGI'],
  en: ['Reports', 'Expenses', 'Payroll', 'Accountant access', 'tax office'],
  ar: ['التقارير', 'المصاريف', 'الأجور', 'فضاء المحاسب', 'الضرائب'],
};
for (const lang of ['fr', 'en', 'ar']) {
  const w = world({ real: true, lang });
  const html = w.body();
  ok(!demoFigures.test(html), `[${lang}] a real shop sees none of the demo book`);
  ok(!promise[lang].test(html), `[${lang}] and no promise that Kiwi does the books by itself`);
  ok(doors[lang].every((d) => html.includes(d)), `[${lang}] it shows the four real places and what Kiwi does not file: ${doors[lang].join(', ')}`);
  ok(['nav-reports', 'nav-expenses', 'nav-payroll', 'settings-accountant'].every((a) => html.includes(`data-ac-real="${a}"`)), `[${lang}] each door is a button to a real handler`);
  ok(!/—/.test(html), `[${lang}] no em dash`);
}
const w = world({ real: true });
w.click('nav-expenses');
ok(w.closed() === 1 && w.calls.join() === 'nav-expenses', 'a tap closes the drawer and opens the real surface');
w.click('not-a-door');
ok(w.calls.length === 1, 'nothing else is reachable through the drawer');
const demo = world({ real: false }).body();
ok(demoFigures.test(demo) && !demo.includes('data-ac-real'), 'the local demo keeps its book');

ok(world({ real: true }).book() === null, 'the assistant cannot read the demo VAT, payroll or results for a real shop');
ok(world({ real: false }).book().tva.aPayer === 38309, 'the local demo still can');

console.log(`\naccounting-real: ${passed} passed`);
