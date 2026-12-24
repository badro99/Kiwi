#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · Menu translation test — « Traduire la carte » : validation des
 * identifiants et des prix, réponse partielle, consigne donnée au modèle selon
 * l'écriture, glossaire, langue refusée. Le code est appelé, jamais relu comme
 * du texte. Les appels en trop, le commerce et le plafond du jour sont tenus par
 * tools/menu-translate-loop-test.mjs et tools/ai-daily-caps-test.mjs.
 *
 *   node tools/menu-translate-test.mjs
 * ═══════════════════════════════════════════════════════════════════════════ */
import * as route from '../functions/api/ai/menu-translate.js';

let passed = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); }
  else { failures.push(msg); console.log(`  ✗ ${msg}`); }
}

console.log('■ Menu translate test (tools/menu-translate-test.mjs)');

// ── 1. Validation de la traduction ──────────────────────────────────────────
const { validateTranslation } = route;

const original = {
  cats: [
    { id: 'cat-1', name: 'Hot Drinks', sub: [{ id: 'sub-1', name: 'Classics' }] },
    { id: 'cat-2', name: 'Sweets', sub: [] }
  ],
  items: [
    { id: 'it-1', name: 'Salted Caramel Latte', catId: 'cat-1', subId: 'sub-1', price: 42, desc: 'Delicious latte with salted caramel' },
    { id: 'it-2', name: 'Cheesecake', catId: 'cat-2', price: 35, desc: 'Fresh cheesecake' }
  ],
  opts: [
    { id: 'opt-1', name: 'Choice of milk', choices: [{ id: 'ch-1', name: 'Oat milk' }, { id: 'ch-2', name: 'Almond milk' }] }
  ]
};

const rawAiOutput = {
  cats: [
    { id: 'cat-1', name: 'Boissons chaudes', sub: [{ id: 'sub-1', name: 'Classiques' }] },
    { id: 'cat-2', name: 'Desserts & Douceurs' }
  ],
  items: [
    { id: 'it-1', name: 'Latte Caramel Beurre Salé', desc: 'Délicieux latte au caramel au beurre salé' },
    { id: 'it-2', name: 'Cheesecake', desc: 'Cheesecake frais' }
  ],
  opts: [
    { id: 'opt-1', name: 'Choix du lait', choices: [{ id: 'ch-1', name: 'Lait d’avoine' }, { id: 'ch-2', name: 'Lait d’amande' }] }
  ]
};

const res = validateTranslation(rawAiOutput, original);
ok(res !== null, 'la validation produit un objet non nul');
ok(res.cats[0].id === 'cat-1' && res.cats[0].name === 'Boissons chaudes', 'catégorie traduite avec son id conservé');
ok(res.cats[0].sub[0].id === 'sub-1' && res.cats[0].sub[0].name === 'Classiques', 'sous-catégorie traduite avec son id conservé');
ok(res.items[0].id === 'it-1' && res.items[0].name === 'Latte Caramel Beurre Salé' && res.items[0].price === 42, 'article traduit, prix 42 MAD préservé');
ok(res.opts[0].id === 'opt-1' && res.opts[0].name === 'Choix du lait' && res.opts[0].choices[0].name === 'Lait d’avoine', 'groupe d’options et choix traduits');

// ── 2. Tolérance aux données incomplètes du modèle ─────────────────────────
const fallbackRes = validateTranslation({}, original);
ok(fallbackRes && fallbackRes.cats[0].name === 'Hot Drinks' && fallbackRes.items[0].name === 'Salted Caramel Latte', 'en cas de réponse partielle, les noms originaux sont conservés');

// ── 3. Ce que la route demande au modèle, et ce qu'elle refuse ──────────────
const latin = route.translatePrompt('es');
ok(/Garde les noms propres et plats signature sans translittération/.test(latin) && ['ar', 'he', 'ru', 'ja'].every((l) => /Translittère les noms propres et plats signature/.test(route.translatePrompt(l)) && !/sans translittération/.test(route.translatePrompt(l))), 'consigne : noms signature conservés en latin, translittérés dans les autres écritures');
ok(['fr', 'es', 'ar', 'zh-Hans'].every((l) => /DÉJÀ dans la langue cible est recopié tel quel/.test(route.translatePrompt(l)) && /exactement les mêmes identifiants/.test(route.translatePrompt(l))), 'consigne : recopie l’identique, aucune omission');
const refused = await route.onRequestPost({ env: { DB: {}, AI: {}, AUTH_SECRET: 'x' }, request: new Request('https://kiwi.test/api/ai/menu-translate', { method: 'POST', body: JSON.stringify({ merchant: 'cafe', targetLang: 'xx' }) }) });
ok(refused.status === 400 && (await refused.json()).error === 'target-lang', 'une langue hors de la liste proposée est refusée');
ok(route.GLOSSARY && route.GLOSSARY.glutenFree['zh-Hans'] === '无麸质' && route.GLOSSARY.spicy.he === 'חריף', 'glossaire déterministe disponible pour toutes les écritures');
const glossary = route.applyGlossary({ cats:[], items:[{id:'g',name:'x',desc:'x'}], opts:[] }, { items:[{id:'g',name:'sans gluten',desc:'épicé'}] }, 'es');
ok(glossary.items[0].name === 'sin gluten' && glossary.items[0].desc === 'picante', 'glossaire remplace le modèle pour les mentions alimentaires fixes');

console.log(`\n${failures.length ? '✗' : '✓'} ${passed} controls green, ${failures.length} red`);
if (failures.length) process.exit(1);
