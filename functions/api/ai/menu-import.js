import { budgetRoute } from './_budget-route.js';
import { VISION_PRIMARY as VISION_MODEL, VISION_FALLBACK as VISION_FALLBACK_MODEL, TEXT_PRIMARY as MODEL, TEXT_FALLBACK as FALLBACK_MODEL } from './_models.js';
export { VISION_MODEL, VISION_FALLBACK_MODEL, MODEL, FALLBACK_MODEL };
// /api/ai/menu-import · lecture et extraction structurée d'une carte de restaurant.
//
// Le commerçant apporte sa carte sous la forme qu'il a : photo, PDF, lien vers
// un menu en ligne, ou texte collé. Le serveur normalise tout en texte (ou en
// image pour le modèle vision), appelle Workers AI pour structurer la carte en
// JSON strict, valide et borne chaque champ, puis renvoie des lignes prêtes
// pour la revue d'import côté navigateur (KiwiCatalogImport) · RIEN n'est
// écrit dans la carte avant que le commerçant confirme le plan.
//
// Même modèle de sécurité que /api/ai/invoice :
// - tenantFor() obligatoire (session gérant, caisse appairée, ou opérateur)
// - quota partagé dans ai_usage_kind(merchant, day, kind) via _quota.js
// - fail-soft : code d'erreur précis pour permettre un repli (photo, CSV, saisie)
// - AUCUN log du contenu du menu (confidentialité marchande absolue)

import { json } from '../../auth/_lib.js';
import { tenantFor } from '../_private.js';
import { quotaOk, quotaBody, DAILY_CAPS } from './_quota.js';
import { runWithFallback } from './_run.js';
import { visionMessages, runVisionPair, VISION_IMPORT_TIMEOUT_MS } from './_vision.js';
// Une seule lecture des réponses Workers AI pour toutes les routes : la forme
// varie (objet déjà parsé, chaîne, clôture ```json, choices[0].message) et
// invoice.js a déjà payé pour l'apprendre.
import { parseModelResponse } from './invoice.js';

/* Même duo que le lecteur de factures : vérifié sur documents réels,
 * ~0,0006 $ l'appel, secours chez un autre éditeur. */
/* Les photos de menus passent par un duo vision Cloudflare : GLM 5.3 Flash
 * (natif multimodal) d'abord, Gemma 4 26B en secours. Avant : llama-3.2-11b-vision
 * (2024) seul, lu deux fois dans deux formes de requête. Les formes de requête
 * par modèle vivent dans _vision.js ; tools/ai-model-eval.mjs mesure le duo. */
/* Lecture de photo : GLM 5.3 Flash devant, Gemma 4 26B en secours, comme les
 * sept autres routes vision. Mesuré le 2026-10-11 par `node tools/ai-model-eval.mjs`
 * (vrais modèles, 6 fixtures × 2 passages) : GLM 100 % de prix exacts et
 * PRIMARY-READY ; Llama 3.2 vision, l'ancien lecteur, lisait la carte mais la
 * rendait en Markdown au lieu du JSON demandé (3 % de prix exacts), et ce
 * n'est pas une erreur d'appel : le secours ne se déclenchait jamais, le
 * marchand voyait « lecture impossible ». Gemma lit juste quand il répond
 * (0,965 à 1,000) mais lentement (médiane 41 s) : il ne sert que si GLM tombe. */

const MAX_TOKENS = 4000;
/* Une carte de 150 articles tient dans ~5 000 tokens de JSON, avant même le
 * raisonnement du modèle : à 4 000 elle sortait tronquée, donc « illisible »
 * précisément pour les grandes cartes. On ne paie que les tokens émis. */
const MAX_VISION_TOKENS = 8000;
const TEMPERATURE = 0.1;
const TOP_P = 0.9;
const DAILY_CAP = DAILY_CAPS.menuimport;
const MAX_TEXT_CHARS = 40000;
const MAX_IMAGE_DATAURL = 2_600_000; // ~1,9 Mo binaire · le client réduit avant envoi
const MAX_HTML_BYTES = 900_000;
const URL_TIMEOUT_MS = 8000;
/* Sous ce seuil de texte utile, la page est une coquille JavaScript (SPA) que
 * le serveur ne peut pas rendre · on répond 'js-only' et le navigateur propose
 * la photo ou le PDF à la place. */
const MIN_URL_TEXT = 180;

/* ── URL → texte ─────────────────────────────────────────────────────────────
 * Garde SSRF : https uniquement, jamais d'hôte local ou privé. */
export function urlAllowed(raw) {
  let u;
  try { u = new URL(String(raw || '')); } catch (_) { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
  const h = u.hostname.toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false;
  if (h.startsWith('[')) return false; // littéral IPv6
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return false; // IP nue : un menu public a un nom
  return true;
}

/* HTML → texte lisible. Pas un parseur complet : on retire ce qui n'est pas du
 * contenu, on préserve les retours de ligne des blocs, on décode les entités
 * courantes. Suffisant pour un menu · le modèle fait le reste. */
export function htmlToText(html) {
  /* Le retrait des blocs se faisait par /<(script|svg|…)\b[\s\S]*?<\/\1>/gi.
   * Quand la balise ne se referme jamais — « <svg  » répété — chaque position
   * de départ balaie tout le reste du document : quadratique, mesuré à 35,8 s
   * de CPU sur 160 Ko. Ici on avance une seule fois, avec indexOf. Défini DANS
   * la fonction : tools/menu-scan-test.mjs en extrait la source et l'évalue
   * seule, un helper de haut niveau y serait introuvable. */
  const stripBlocks = (input) => {
    const src = String(input || '');
    const lower = src.toLowerCase();
    const open = /<(script|style|noscript|svg|head|template)\b/gi;
    let out = '';
    let i = 0;
    let m;
    while ((m = open.exec(src))) {
      if (m.index < i) { open.lastIndex = i; continue; }
      out += src.slice(i, m.index) + ' ';
      const close = lower.indexOf('</' + m[1].toLowerCase(), m.index);
      if (close === -1) { i = src.length; break; }
      const gt = src.indexOf('>', close);
      i = gt === -1 ? src.length : gt + 1;
      open.lastIndex = i;
    }
    return out + src.slice(i);
  };
  let s = String(html || '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = stripBlocks(s);
  s = s.replace(/<(br|\/p|\/li|\/tr|\/h[1-6]|\/div|\/section|\/article)\b[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, ' ');
  s = s.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => { const c = +n; return c > 31 && c < 65536 ? String.fromCharCode(c) : ' '; })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { const c = parseInt(n, 16); return c > 31 && c < 65536 ? String.fromCharCode(c) : ' '; });
  s = s.replace(/[ \t\r\f]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

async function readCapped(res, maxBytes) {
  if (!res.body || !res.body.getReader) {
    const whole = await res.arrayBuffer();
    return new Uint8Array(whole).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || !value.length) continue;
      const take = Math.min(value.length, maxBytes - total);
      chunks.push(take === value.length ? value : value.subarray(0, take));
      total += take;
    }
  } finally {
    try { await reader.cancel(); } catch (_) {}
  }
  const outBuf = new Uint8Array(total);
  let at = 0;
  chunks.forEach((chunk) => { outBuf.set(chunk, at); at += chunk.length; });
  return outBuf;
}

/** @returns {Promise<{ error: 'url-forbidden' | 'url-redirect' | 'url-status' | 'url-fetch' | 'js-only', text?: undefined } | { error?: undefined, text: string }>} */
export async function fetchUrlText(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), URL_TIMEOUT_MS);
  try {
    let res, current = url;
    for (let hop = 0; hop <= 5; hop++) {
      if (!urlAllowed(current)) return { error: 'url-forbidden' };
      res = await fetch(current, {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KiwiMenuImport/1.0)', 'Accept': 'text/html,*/*' },
      });
      if (![301, 302, 303, 307, 308].includes(res.status)) break;
      const location = res.headers.get('Location');
      try { await res.body?.cancel(); } catch (_) {}
      if (!location || hop === 5) return { error: 'url-redirect' };
      current = new URL(location, current).href;
    }
    if (!res || !res.ok) return { error: 'url-status' };
    /* arrayBuffer() lisait la réponse EN ENTIER avant que MAX_HTML_BYTES ne la
     * tronque : la borne ne bornait rien, seul le délai de 8 s limitait ce
     * qu'un serveur hostile pouvait faire tenir en mémoire. On lit par blocs et
     * on coupe la connexion dès la limite atteinte. */
    const buf = await readCapped(res, MAX_HTML_BYTES);
    const html = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    const text = htmlToText(html);
    if (text.length < MIN_URL_TEXT) return { error: 'js-only' };
    return { text };
  } catch (_) {
    return { error: 'url-fetch' };
  } finally {
    clearTimeout(timer);
  }
}

/* ── Validation et bornage strict des articles extraits ──────────────────────
 * Garantit : <= 400 articles, nom obligatoire <= 120 car., prix borné et
 * arrondi, catégories courtes, description jamais inventée côté serveur. */
export function validateMenuItems(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items = [];
  for (let i = 0; i < Math.min(rawItems.length, 400); i++) {
    const it = rawItems[i];
    if (!it || typeof it !== 'object') continue;
    const name = String(it.name || it.label || '').slice(0, 120).trim();
    if (!name) continue;
    /* Prix absent ou illisible : null, jamais 0. Le client laisse la case vide
     * et l'import refuse de créer l'article, au lieu d'ajouter un plat à
     * 0 MAD. Un 0 explicite du modèle reste un 0. */
    const rawPrice = it.price == null || (typeof it.price === 'string' && !it.price.trim()) || typeof it.price === 'boolean' ? NaN : Number(it.price);
    let price = null;
    /* Au-delà de 99 999 le prix n'est plus ramené à 99 999 en silence (r22, vision#B0) :
     * la case reste vide et la lecture est rendue (priceTooHigh), la revue le dit. */
    let priceTooHigh = null;
    if (Number.isFinite(rawPrice) && rawPrice > 99999) priceTooHigh = Math.round(rawPrice * 100) / 100;
    else if (Number.isFinite(rawPrice) && rawPrice >= 0) price = Math.round(rawPrice * 100) / 100;
    const entry = {
      name,
      price,
      ...(priceTooHigh != null ? { priceTooHigh } : {}),
      cat: String(it.cat || it.category || '').slice(0, 60).trim(),
      sub: String(it.sub || it.subcategory || '').slice(0, 60).trim(),
      desc: String(it.desc || it.description || '').slice(0, 400).trim(),
    };
    items.push(entry);
  }
  if (!items.length) return null;
  const currency = String(raw.currency || 'MAD').slice(0, 10).trim() || 'MAD';
  return { currency, items };
}

export function buildSystemPrompt(targetLang = 'fr') {
  const langNames = {
    fr: 'français',
    ar: 'arabe (darija/marocain ou arabe standard)',
    en: 'anglais',
  };
  const targetLabel = langNames[targetLang] || 'français';

  // La cible n'est plus une langue de traduction : on lit la carte telle
  // qu'elle est écrite. La traduction se fait APRÈS, par entrée et par langue,
  // avec une empreinte (assets/menu-i18n.js + /api/ai/menu-translate) · sinon
  // la langue d'origine du patron est perdue à la première lecture.
  void targetLabel;
  return `Tu es un extracteur fidèle de cartes (menus) pour restaurants et cafés au Maroc.
Lis la carte fournie et recopie ses libellés EXACTEMENT tels qu'ils sont écrits, dans leur langue d'origine (français, anglais, arabe, espagnol…) : ne traduis rien, ne reformule rien, ne corrige que les coquilles évidentes de lecture.

Structure JSON stricte à retourner :
{
  "currency": "MAD",
  "items": [
    { "name": "Nom de l'article", "price": 45, "cat": "Catégorie du menu", "sub": "Sous-section si le menu en a", "desc": "Description écrite sur le menu" }
  ]
}
Règles :
- Réponds UNIQUEMENT avec un objet JSON valide, sans texte d'introduction ni commentaire.
- "price" est un nombre (pas une chaîne). Si le prix est absent ou illisible, mets null (jamais 0).
- Les sections "cat", sous-sections "sub", noms "name" et descriptions "desc" sont recopiés dans la langue où ils sont écrits sur la carte · même si la carte mélange deux langues. La traduction est faite ensuite, ailleurs.
- "sub" seulement si le menu a des sous-sections (ex. "Matcha", "Classics", "All Day Brunch"), sinon chaîne vide.
- "desc" uniquement si une description est écrite sur la carte · sans rien inventer.
- Ignore les adresses, téléphones, horaires, slogans, réseaux sociaux et mentions légales.
- N'omets aucun article : chaque plat ou boisson avec ou sans prix devient une entrée.`;
}

export const SYSTEM_PROMPT = buildSystemPrompt('fr');

function textPayload(text, targetLang = 'fr') {
  const prompt = buildSystemPrompt(targetLang);
  return {
    messages: [
      { role: 'system', content: prompt },
      { role: 'user', content: `Voici la carte :\n\n${text.slice(0, MAX_TEXT_CHARS)}` },
    ],
    max_tokens: MAX_TOKENS,
    temperature: TEMPERATURE,
    top_p: TOP_P,
  };
}

/* La requête vision, au format GLM : le secours Gemma la reçoit traduite par
 * payloadForModel() (sans reasoning_effort, absent de son schéma).
 * Exportée pour tools/ai-model-eval.mjs, qui rejoue le VRAI prompt.
 * Le texte utilisateur disait « traduis-les si besoin » alors que le prompt
 * système interdit de traduire : sur une carte bilingue FR/AR, le modèle
 * obéissait au dernier ordre et les noms arabes ressortaient francisés. */
export function buildMenuVisionPayload(dataUrl, targetLang = 'fr') {
  return {
    messages: visionMessages({
      system: buildSystemPrompt(targetLang),
      text: "Voici la photo de la carte. Extrais tous les articles, recopiés tels qu'ils sont écrits, sans traduire.",
      dataUrl,
    }),
    max_tokens: MAX_VISION_TOKENS,
    temperature: TEMPERATURE,
    top_p: TOP_P,
    reasoning_effort: 'low',
  };
}

export async function runVision(env, dataUrl, targetLang = 'fr', timeoutMs = VISION_IMPORT_TIMEOUT_MS) {
  return runVisionPair(env, VISION_MODEL, VISION_FALLBACK_MODEL, buildMenuVisionPayload(dataUrl, targetLang), { timeoutMs });
}

async function budgetHandler(context) {
  const { request, env } = context;

  let body = null;
  try { body = await request.json(); } catch (_) { body = null; }
  if (!body) return json({ ok: false, error: 'body' }, 400);

  const who = await tenantFor(request, env, body.merchant, { strict: true });
  if (!who) return json({ ok: false, error: 'auth' }, 401);

  if (!env.AI) return json({ ok: false, error: 'unbound' }, 503);

  const kind = String(body.kind || 'text');
  if (kind !== 'text' && kind !== 'url' && kind !== 'image') {
    return json({ ok: false, error: 'unsupported-kind' }, 400);
  }

  const targetLang = String(body.targetLang || body.lang || 'fr').toLowerCase();

  /* Les contrôles locaux passent AVANT le quota : une photo trop grosse, un
   * texte vide ou une URL refusée ne coûtent aucun appel de modèle et ne doivent
   * pas non plus brûler une place du jour. */
  const dataUrl = kind === 'image' ? String(body.image || '') : '';
  let pageUrl = '';
  let pastedText = '';
  if (kind === 'image') {
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(dataUrl)) return json({ ok: false, error: 'bad-image' }, 400);
    if (dataUrl.length > MAX_IMAGE_DATAURL) return json({ ok: false, error: 'image-too-big' }, 413);
  } else if (kind === 'url') {
    pageUrl = String(body.url || '').trim();
    if (!urlAllowed(pageUrl)) return json({ ok: false, error: 'bad-url' }, 400);
  } else {
    pastedText = String(body.text || '').trim();
    if (!pastedText) return json({ ok: false, error: 'empty-text' }, 400);
  }

  if (!(await quotaOk(env, who, 'menuimport', DAILY_CAP, { models: [MODEL, FALLBACK_MODEL, VISION_MODEL, VISION_FALLBACK_MODEL], maxTokens: Math.max(MAX_TOKENS, MAX_VISION_TOKENS) }))) return json(quotaBody('menuimport'), 429);

  let aiRes;
  let usedModel = MODEL;

  if (kind === 'image') {
    try {
      const r = await runVision(env, dataUrl, targetLang);
      aiRes = r.result;
      usedModel = r.model;
    } catch (e) {
      /* Jamais un statut 5xx ici : l'edge Cloudflare REMPLACE un 502 rendu
       * par la Function par sa propre page HTML, et le navigateur ne voit
       * jamais notre JSON. Un 200 { ok:false } passe intact. */
      const detail = String((e && e.message) || e || '').slice(0, 200);
      return json({ ok: false, reason: 'model', detail }, 200, { 'x-kiwi-ai-model': VISION_MODEL });
    }
  } else {
    let text = pastedText;
    if (kind === 'url') {
      const fetched = await fetchUrlText(pageUrl);
      if (fetched.error) return json({ ok: false, reason: fetched.error }, 200);
      text = fetched.text;
    }
    try {
      const r = await runWithFallback(env, MODEL, FALLBACK_MODEL, textPayload(text, targetLang));
      aiRes = r.result;
      usedModel = r.model;
    } catch (_) {
      return json({ ok: false, reason: 'model' }, 200);
    }
  }

  const parsed = parseModelResponse(aiRes);
  const validated = parsed ? validateMenuItems(parsed) : null;
  if (!validated) {
    return json({ ok: false, reason: 'unparsed' }, 200, { 'x-kiwi-ai-model': usedModel });
  }

  return json({
    ok: true,
    currency: validated.currency,
    count: validated.items.length,
    items: validated.items,
  }, 200, { 'x-kiwi-ai-model': usedModel });
}

export const onRequestPost = budgetRoute(budgetHandler, 'menuimport');
