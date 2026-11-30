#!/usr/bin/env node
/* Clients › fiche › « Derniers événements » (assets/clients-audit.js,
 * monté par assets/clients-directory.js ; route GET /api/clients?auditClient=).
 *
 * Le journal d'un client n'existait qu'en fichier JSON à télécharger : rien
 * qu'un patron puisse lire sur la fiche (note Fable du 30 nov. 2026, 6,5/10).
 * Tenu ici, sur le vrai module :
 *   - les 20 plus récents, dans l'ordre du serveur (le plus récent d'abord) ;
 *   - un achat dit son montant et sa référence, la fidélité ses points ou
 *     tampons signés, un refus sa raison en clair, en FR, EN et AR ;
 *   - tout ce qui vient du serveur est échappé ;
 *   - pas de section pour qui n'a pas le droit (403), ni en cas de panne ;
 *     un journal vide le dit. */
import assert from 'node:assert/strict';
import { recentAuditHtml, mountRecentAudit } from '../assets/clients-audit.js';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const T0 = Date.UTC(2026, 10, 20, 10, 30);
const ev = (i, extra) => ({ created_ts: T0 - i * 3600000, kind: 'purchase', ref: 'T-' + i, amount: 120, method: 'cash', items: '[]', error: '', points_delta: 0, stamps_delta: 0, ...extra });

const many = Array.from({ length: 25 }, (_, i) => ev(i));
let html = recentAuditHtml(many, { lang: 'fr' });
ok((html.match(/data-recent-row/g) || []).length === 20, 'the 20 most recent only');
ok(html.indexOf('T-0') < html.indexOf('T-1') && !html.includes('T-20'), 'newest first, as the server sends them');
ok(/Achat/.test(html) && /120 MAD/.test(html) && /T-0/.test(html), 'a purchase says its amount and its reference');

html = recentAuditHtml([
  ev(0, { kind: 'reward', ref: 'R-1', amount: 0, points_delta: 10 }),
  ev(1, { kind: 'reward', ref: 'R-2', amount: 0, stamps_delta: -1 }),
  ev(2, { kind: 'refusal', ref: 'X-1', amount: 0, error: 'reward-not-ready' }),
  ev(3, { kind: 'purchase', ref: '<img src=x onerror=alert(1)>' }),
], { lang: 'fr' });
ok(/\+10 points/.test(html), 'a reward says its points, signed');
ok(/−1 tampon/.test(html), 'and its stamps, signed');
ok(/pas encore atteinte/.test(html), 'a refusal says why in words');
ok(!html.includes('<img') && html.includes('&lt;img'), 'everything from the server is escaped');

const ar = recentAuditHtml([ev(0)], { lang: 'ar' });
ok(/درهم/.test(ar) && !/MAD|Achat/.test(ar), 'Arabic: its own words and درهم');
ok(/Purchase/.test(recentAuditHtml([ev(0)], { lang: 'en' })), 'English: Purchase');
ok(/Aucun événement/.test(recentAuditHtml([], { lang: 'fr' })), 'an empty history says so');

const host = () => { const h = { isConnected: true, html: '', insertAdjacentHTML: (_, s) => { h.html += s; } }; return h; };
const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });
let h = host();
await mountRecentAudit(h, { merchant: 'm', clientId: 'c', lang: 'fr', fetchFn: reply(200, { ok: true, events: [ev(0)], next: null }) });
ok(/data-client-recent/.test(h.html) && /T-0/.test(h.html), 'a manager sees the section');
h = host();
await mountRecentAudit(h, { merchant: 'm', clientId: 'c', lang: 'fr', fetchFn: reply(403, { error: 'manager-required' }) });
ok(h.html === '', 'no section without the right (403)');
h = host();
await mountRecentAudit(h, { merchant: 'm', clientId: 'c', lang: 'fr', fetchFn: async () => { throw new Error('offline'); } });
ok(h.html === '', 'no section when the server cannot be reached');
h = host(); h.isConnected = false;
await mountRecentAudit(h, { merchant: 'm', clientId: 'c', lang: 'fr', fetchFn: reply(200, { ok: true, events: [ev(0)] }) });
ok(h.html === '', 'a card closed meanwhile is left alone');
console.log(`✓ client-recent-audit · ${checks} checks`);
