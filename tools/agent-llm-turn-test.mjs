#!/usr/bin/env node
// The model's turn in the dashboard assistant (assets/agent.js, assets/agent/ui.js
// runLlm). Every check here is a bug seen live on Amira Cafe on 16 Dec 2026,
// the day the copilot moved to DeepSeek V4.1 Flash:
//   1. the model's rewrite of a card was written into the bubble's FIRST div,
//      the hidden avatar, so it never reached the screen;
//   2. a question asked while the previous answer streamed emptied the turn's
//      facts, and 648 · 522 · 440 MAD read from top_products were removed;
//   3. « wach kayn chi commande m7loula daba? » was sent with « rédige en
//      FRANÇAIS » (detectQLang knows fr/en/ar only);
//   4. « [chiffre retiré] » went back into the history and the model told the
//      merchant its own earlier figures were wrong;
//   5. markdown quotes (« > ») reached the bubble raw;
//   6. « quel plat mettre en avant » got the per-item refusal as authoritative
//      FACTS, although top_products reads item lines;
//   7. the model guessed today's date from the sales window.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { load } = require(path.join(root, 'tools/agent-harness.cjs'));
process.chdir(root);

const w = load({
  lang: 'fr', role: 'owner', corpus: false,
  env: { isReal: () => true },
  venue: { isCustom: () => true, getVenue: () => 'v1', getCurrentVenueData: () => ({ name: 'Café test', subtype: 'restaurant' }) },
  sales: { list: () => [], totals: () => ({ revenue: 100, count: 1, basket: 100 }) },
});
const S = w.KiwiAgent.__internal;
const P = w.KiwiAgentData.prompt;     // assets/agent-data.js
const promptFor = (q) => { const l = S.detectQLang(q); return P.compose(S.buildSystemPrompt(l), S.SP_DIR[l], q); };
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

// 3 + 7 · language directive and today's date.
const FR_DIR = S.SP_DIR.fr;
for (const q of ['wach kayn chi commande m7loula daba?', 'chno ndir bach nzid lbi3 f had chher? 3tini 3 afkar', 'chhal bi3t lbare7?', 'bghit n3ref ch7al dkhel lyoum']) {
  const p = promptFor(q);
  ok(p.includes(P.DARIJA) && !p.includes(FR_DIR), `« ${q} » is Darija: the model must be told to answer in Darija, not French`);
}
for (const q of ['Combien j’ai vendu hier ?', 'Quel plat devrais-je mettre en avant demain midi ?', 'Le covid19 a fait baisser le CA de 30 %', 'My mp3 player and h2o costs', 'chi 2 commandes']) {
  ok(!promptFor(q).includes(P.DARIJA), `« ${q} » is not Darija`);
}
ok(promptFor('Combien j’ai vendu hier ?').includes(FR_DIR), 'a French question keeps the French directive');
{
  const d = new Date(Date.now() - 5 * 3600e3), p = (x) => String(x).padStart(2, '0');
  const day = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  const prompt = promptFor('Quel plat devrais-je mettre en avant demain midi ?');
  ok(prompt.includes(day) && prompt.includes(day.slice(0, 8) + '01'), 'the prompt carries today’s business day and where « ce mois-ci » starts');
}

// 2 · a turn keeps its own facts when the next question clears them.
const tf = S.clearTurnFacts();
S.noteTurnFacts({ items: [{ name: 'Œufs bénédicte', qty: 9, total_mad: 7431 }] });
S.clearTurnFacts();
ok(S.redactUnsupported('Les Œufs bénédicte ont fait 7 431 MAD.', 'fr', tf).redacted === 0, 'the streaming turn still holds 7 431 MAD after the next question cleared the shared facts');
ok(S.redactUnsupported('Les Œufs bénédicte ont fait 7 431 MAD.', 'fr').redacted === 1, 'the new turn does not inherit 7 431 MAD');

// 4 · no removed figure goes back into the history.
{
  const mark = S.REDACTED.fr;
  const kept = P.dropRedacted('Vos ventes sont de 2 159 MAD. Les Œufs ont fait ' + mark + ' MAD. Poussez-les en formule.', Object.values(S.REDACTED));
  ok(!kept.includes(mark) && kept.includes('2 159 MAD') && kept.includes('Poussez-les'), 'the sentence with a removed figure is dropped, the rest stays');
}

// 5 · markdown syntax is removed, not the text.
{
  const t = S.stripThink('> Hello and thank you!\n> See you **soon**.');
  ok(!/^>/m.test(t) && !t.includes('**') && t.includes('Hello and thank you!') && t.includes('soon'), 'quote markers and bold are stripped');
}

// 6 · the per-item refusal is not authoritative for the model.
ok(S.sScoped().soft === true, 'sScoped is marked soft');
const ui = fs.readFileSync(path.join(root, 'assets/agent/ui.js'), 'utf8');
ok(/const facts = hasDraft && !draft\.reply\.soft \? __state\.draftFacts/.test(ui), 'a soft card is not passed as FACTS');

// 1 · the rewrite goes into the bubble text, never the avatar.
ok(ui.includes("bubble.querySelector(':scope > .fa-bubble > div:first-child')") && !ui.includes("bubble.querySelector(':scope > div')"), 'runLlm writes into .fa-bubble > div, not the first div of the message (the avatar)');
ok((ui.match(/__state\.redactUnsupported\([^)]*, tf\)/g) || []).length === 2, 'both redaction passes of runLlm use the turn’s own facts');
ok(/KP = window\.KiwiAgentData && window\.KiwiAgentData\.prompt, sys = KP \? KP\.compose\(__state\.buildSystemPrompt\(ql\), __state\.SP_DIR\[ql\], question\)/.test(ui) && /KP \? KP\.dropRedacted\(red\.text/.test(ui), 'runLlm composes the prompt and filters the history through KiwiAgentData.prompt');

// Rules the model gets on every question, facts or not.
ok(/DERNIÈRE question/.test(S.TOOLS_RULE) && /pas de markdown/.test(S.TOOLS_RULE) && /ce mois-ci/.test(S.TOOLS_RULE), 'TOOLS_RULE: answer the last question, calendar periods, no markdown');

console.log(`✓ agent-llm-turn-test · ${n} checks`);
