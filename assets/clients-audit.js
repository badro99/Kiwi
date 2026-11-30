/* Bounded fallback export. Cancellation covers both transport and body reads.
 * A history longer than `limit` events is exported in parts: the file carries
 * the events read so far plus the cursor to continue from (`from` on the next
 * call), instead of refusing the whole export. */
import { deadlineFetch } from './request-deadline.mjs';
export async function exportAudit({ book, clientId, current, progress, controller, download, limit = 10000, from = null }) {
  const signal = controller.signal, events = [];
  let next = from, partial = null;
  do {
    if (signal.aborted || !current()) return;
    const url = '/api/clients?merchant=' + encodeURIComponent(book) + '&auditClient=' + encodeURIComponent(clientId)
      + (next ? '&auditBefore=' + encodeURIComponent(next) : '');
    const response = await deadlineFetch(url, { credentials: 'include', cache: 'no-store' }, 15000, controller);
    if (!response.ok) throw new Error('audit-unavailable');
    const page = await response.json();
    if (signal.aborted || !current()) return;
    if (!Array.isArray(page.events)) throw new Error('audit-limit');
    if (events.length + page.events.length > limit) {
      if (!events.length) throw new Error('audit-limit');
      partial = next || '';
      break;
    }
    events.push(...page.events);
    progress(events.length);
    if (page.next && page.next === next) throw new Error('audit-cursor');
    next = page.next;
  } while (next);
  if (signal.aborted || !current()) return;
  const body = partial === null ? { clientId, events } : { clientId, events, partial: true, continuation: partial };
  download(new Blob([JSON.stringify(body)], { type: 'application/json' }));
  return partial === null ? { partial: false } : { partial: true, continuation: partial, count: events.length };
}

/* The card's « Derniers événements »: the newest page of the same journal,
 * read on the card instead of only as a file (Fable, 30 Nov 2026). Server
 * order (newest first), escaped, in the dashboard's language. No section for
 * someone without the right (403) or when the server cannot be reached. */
const RECENT = {
  fr: { title: 'Derniers événements', purchase: 'Achat', reward: 'Fidélité', refusal: 'Récompense refusée', service: 'Service', point: ['point', 'points'], stamp: ['tampon', 'tampons'], ref: 'réf.', none: 'Aucun événement enregistré.', unit: 'MAD', loc: 'fr-FR',
    why: { 'client-not-found': 'fiche introuvable', 'loyalty-off': 'fidélité désactivée', 'reward-not-ready': 'récompense pas encore atteinte' } },
  en: { title: 'Recent activity', purchase: 'Purchase', reward: 'Loyalty', refusal: 'Reward refused', service: 'Service', point: ['point', 'points'], stamp: ['stamp', 'stamps'], ref: 'ref.', none: 'No activity recorded.', unit: 'MAD', loc: 'en-GB',
    why: { 'client-not-found': 'profile not found', 'loyalty-off': 'loyalty switched off', 'reward-not-ready': 'reward not reached yet' } },
  ar: { title: 'آخر العمليات', purchase: 'شراء', reward: 'الوفاء', refusal: 'رُفضت المكافأة', service: 'خدمة', point: ['نقطة', 'نقاط'], stamp: ['طابع', 'طوابع'], ref: 'مرجع', none: 'لا توجد عمليات مسجلة.', unit: 'درهم', loc: 'ar-MA-u-nu-latn',
    why: { 'client-not-found': 'الملف غير موجود', 'loyalty-off': 'برنامج الوفاء متوقف', 'reward-not-ready': 'المكافأة لم تُستحق بعد' } },
};
const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function recentAuditHtml(events, { lang = 'fr', limit = 20 } = {}) {
  const L = RECENT[lang] || RECENT.fr;
  const list = (Array.isArray(events) ? events : []).slice(0, limit);
  if (!list.length) return '<div class="cd-history-empty">' + escHtml(L.none) + '</div>';
  const signed = (n, pair) => (n > 0 ? '+' : '−') + Math.abs(n) + ' ' + pair[Math.abs(n) === 1 ? 0 : 1];
  const money = (v) => { try { return new Intl.NumberFormat(L.loc, { maximumFractionDigits: 2 }).format(Number(v) || 0) + ' ' + L.unit; } catch (_) { return String(v) + ' ' + L.unit; } };
  return list.map((e) => {
    const when = Number(e.created_ts) ? new Date(Number(e.created_ts)).toLocaleString(L.loc, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    const deltas = [e.points_delta ? signed(Number(e.points_delta), L.point) : '', e.stamps_delta ? signed(Number(e.stamps_delta), L.stamp) : ''].filter(Boolean).join(' · ');
    const label = L[e.kind] || e.kind;
    const detail = e.kind === 'refusal' ? (L.why[e.error] || e.error) : '';
    const right = e.kind === 'purchase' ? money(e.amount) : deltas;
    return '<div class="cd-history-row" data-recent-row><span class="cd-history-date">' + escHtml(when) + '</span><span class="cd-history-items">' + escHtml(label)
      + (detail ? ' · ' + escHtml(detail) : '') + (e.ref ? '<span class="cd-history-meta">' + escHtml(L.ref + ' ' + e.ref) + '</span>' : '') + '</span>'
      + '<span class="cd-history-amount">' + escHtml(right) + '</span></div>';
  }).join('');
}
export async function mountRecentAudit(host, { merchant, clientId, lang = 'fr', fetchFn = (u, o) => fetch(u, o) } = {}) {
  if (!host || !merchant || !clientId) return;
  let page = null;
  try {
    const res = await fetchFn('/api/clients?merchant=' + encodeURIComponent(merchant) + '&auditClient=' + encodeURIComponent(clientId), { credentials: 'include', cache: 'no-store' });
    if (!res || !res.ok) return;
    page = await res.json();
  } catch (_) { return; }
  if (!host.isConnected || !page || !Array.isArray(page.events)) return;
  const L = RECENT[lang] || RECENT.fr;
  host.insertAdjacentHTML('beforeend', '<style>@media(min-width:621px){[data-client-recent] .cd-history-row{grid-template-columns:auto minmax(0,1fr) auto}}</style><div class="cd-history" data-client-recent><div class="cd-history-title">' + escHtml(L.title) + '</div><div class="cd-history-list">' + recentAuditHtml(page.events, { lang }) + '</div></div>');
}
