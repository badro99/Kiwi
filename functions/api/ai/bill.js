/* POST /api/ai/bill { merchant, lang, page, parts: [4 images] } → { ok, turn, papers: [{ kind, card } | { kind, supplier, total } | { kind: 'other' }] }
 *
 * La photo d'une facture, lue pour Kiwi AI. La page réduite et ses quatre quarts plus nets (assets/kiwi-ai/ui/photo.mjs) partent
 * à un modèle gratuit, qui recopie ; tout est revérifié ici avant de devenir une fiche (assets/kiwi-ai/core/bill.mjs). Rien n'est
 * enregistré : la dépense passe par /api/agent/save après le bouton. La photo n'est ni gardée ni écrite dans un journal.
 *
 * Au patron seul : la fiche dit ses fournisseurs et ses dépenses. Sous /api/ai/ exprès : la feuille de consentement de l'app
 * iPhone (app/src/native-privacy.js) garde tout ce chemin. */
import { json } from '../../auth/_lib.js';
import { bodyOf, LANGS } from '../agent/_door.js';
import { openShop } from '../agent/_shop-data.js';
import { ledgerActor } from '../suppliers/_access.js';
import { VISION_PRIMARY as MODEL, VISION_FALLBACK as SPARE } from './_models.js';
import { budgetRoute } from './_budget-route.js';
import { quotaOk, quotaBody, DAILY_CAPS } from './_quota.js';
import { aiText } from './_run.js';
import { runVisionPair, VISION_IMPORT_TIMEOUT_MS } from './_vision.js';
import { promptFor, parse, readAgain, readPaper } from '../../../assets/kiwi-ai/core/bill.mjs';
import { paperCards } from '../../../assets/kiwi-ai/core/bill-read.mjs';

const MAX_TOKENS = 1600, MOST = 6, HEAVY = 900000, IMAGE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const askFor = (page, parts, lang) => ({ messages: [{ role: 'system', content: promptFor(lang) }, { role: 'user', content: [{ type: 'text', text: parts.length ? 'La photo entière, puis ses quatre quarts.' : 'La photo.' }, ...[page, ...parts].map((url) => ({ type: 'image_url', image_url: { url } }))] }], max_tokens: MAX_TOKENS, temperature: 0 });

async function read({ request, env }) {
  const b = await bodyOf(request, 3000000); if (!b) return json({ error: 'body' }, 400); if (!env || !env.DB) return json({ error: 'db' }, 503);
  const merchant = String(b.merchant || '').slice(0, 64); if (!(await ledgerActor(request, env, merchant, { write: true }))) return json({ error: 'forbidden' }, 403);
  const page = b.page, parts = Array.isArray(b.parts) ? b.parts.slice(0, 4) : [], bad = [page, ...parts].some((u) => typeof u !== 'string' || u.length > HEAVY || !IMAGE.test(u)); if (bad) return json({ error: 'image' }, 400);
  if (!env.AI) return json({ error: 'unbound' }, 503);
  /* Le quota après les contrôles : une photo refusée ne prend la place de personne. */
  if (!(await quotaOk(env, merchant, 'expense', DAILY_CAPS.expense, { models: [MODEL, SPARE], maxTokens: MAX_TOKENS }))) return json(quotaBody('expense'), 429);
  /* Le modèle a trop de demandes à la fois : l'autre essaie. Un refus de notre propre budget, lui, est final (budgetRoute rend 429). */
  const see = (a, z) => runVisionPair(env, a, z, askFor(page, parts, b.lang), { timeoutMs: VISION_IMPORT_TIMEOUT_MS, unlogged: true }), full = (e) => !!(e && e.aiInference) && Number(e.status || e.statusCode) === 429;
  let text; try { text = aiText((await see(MODEL, SPARE).catch((e) => { if (full(e)) return see(SPARE, MODEL); throw e; })).result); } catch (e) { if (!/neuron quota/.test(String(e && e.message))) console.error('kiwi-ai bill', e && e.message); return json({ error: full(e) ? 'busy' : 'failed' }, full(e) ? 503 : 502); }
  const raws = parse(text).slice(0, MOST); if (!raws.length) return json({ error: 'unreadable' }, 422);
  const lang = LANGS.includes(b.lang) ? b.lang : 'fr', shop = await openShop(env, merchant), mine = String((((await shop.doc('business')) || {}).legal || {}).ice || '').replace(/\D/g, '');
  return json({ ok: true, turn: readAgain(raws.map((r) => readPaper(r, { today: shop.today, mine })), b.again === true), papers: await paperCards(shop, raws, lang) });
}
export const onRequestPost = budgetRoute(read, 'expense');
