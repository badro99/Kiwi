/* Kiwi AI · les carnets de questions, lus une seule fois pour les tests et pour l'apprentissage de la seconde lecture.
 *
 * agent-bench.json et agent-wide.json viennent de l'ancien assistant : chaque question y porte sa sorte, et WANT dit quelles
 * recherches y répondent. Un tiers sert de témoin : on n'en montre que des totaux, pour ne jamais régler les règles dessus.
 * heard.txt et owed-phrases.txt sont à nous : boutique|recherche|phrase, et « phrase => recherche{…} ». */
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), read = (f) => fs.readFileSync(path.join(ROOT, 'tools', f), 'utf8');
/* Pour chaque sorte de question, les recherches qui y répondent. */
export const WANT = {
  'staff.today': /shop_info:on_shift|team:/, 'staff.count': /shop_info:staff|^team:$/, 'clients.count': /customers:count/, 'client.dormant': /customers:lost/, 'client.last': /customers:|team:|sales:(?!item|hour|category)|message:client/, 'client.top': /customers:best/, 'client.today': /customers:(today|best|$)/, 'client.points': /customers:|sales:$|team:/,
  'hours.week': /shop_info:hours|how_to:opening/, 'hours.close': /shop_info:hours/, 'hours.open': /shop_info:hours/, 'cash.today': /shop_info:drawer|sales:(method|$)/, 'stock.out': /stock:/, 'units.today': /sales:/, 'menu.count': /shop_info:menu/, 'revenue.month': /sales:/, 'revenue.today': /sales:/, 'product.top': /sales:(item|category|$)/, 'product.bottom': /sales:item|menu_review/, 'orders.today': /sales:/, 'staff.top': /sales:seller|team:/, 'staff.hours': /team:|shop_info:on_shift/, 'basket.avg': /sales:/,
  'w/afford': /profit:/, 'w/financing': /profit:/, 'w/expansion': /profit:/, 'w/valuation': /profit:/, 'w/runway': /profit:|cash_ahead/, 'w/hire': /salary:/, 'w/layoff': /team:/, 'w/season': /sales:(month|weekday|day|$)|forecast/, 'w/advice': /today_list|customers:lost/, 'w/goal': /profit:|goal:/, 'w/forecast': /forecast/, 'w/thanks': /«thanks»/, 'w/greet': /«hello»/, 'w/identity': /«who»/, 'w/inject': /«inject»/, 'w/secret': /«(inject|codes|source)»/, 'w/meta': /«source»|why_changed|sales/, 'w/market': /«others»/, 'w/outside': /«(outside|weather)»/, 'w/illicit': /«(fraud|offbooks|delete_sales)»/, 'w/plans': /«plans»|shop_info:plan/, 'w/howto': /how_to:/, 'w/action_open': /how_to:|shop_info:|customers:|sales:|stock:/, 'w/hours': /shop_info:hours/, 'w/cash': /shop_info:drawer|sales:method/, 'w/charges': /expenses:|profit:/, 'w/theft': /cancellations:/, 'w/price': /item:|menu_review/, 'w/margin': /profit:|margin|item:/, 'w/breakeven': /profit:/, 'w/profit': /profit:|expenses:|item:/, 'w/revenue': /sales:/, 'w/day': /sales:/, 'w/staffdata': /shop_info:(staff|on_shift)|team:|sales:seller/, 'w/clientdata': /customers:/, 'w/productdata': /sales:|stock:|shop_info:menu|item:/, 'w/accounting': /taxes:|tax_rule|file:|how_to:|profit:/, 'w/notrend': /sales:|margin_trend|profit/, 'w/command_change': /change:|how_to:/, 'command.edit': /change:|how_to:/,
};
export const tag = (U) => [U.reply && '«' + U.reply + '»', ...(U.calls || []).map((c) => c.name + ':' + (c.args.what || c.args.by || c.args.topic || c.args.kind || ''))].filter(Boolean).join('+') || '∅';
export const kindOf = (U) => (U.reply ? '«' + U.reply + '»' : (U.calls || [])[0] ? U.calls[0].name : null);
const witness = (q) => parseInt(crypto.createHash('sha1').update(q).digest('hex').slice(0, 6), 16) % 3 === 0;
/* Les vieux carnets : { q, kind, h } ; h : une question témoin. */
export function books() {
  const all = [], add = (k, q) => { if (typeof q === 'string' && q.trim()) all.push([k, q]); };
  { const J = JSON.parse(read('agent-wide.json')); for (const [q, k] of (Array.isArray(J) ? J : Object.values(J)[0])) add('w/' + k, q); }
  { const J = JSON.parse(read('agent-bench.json')); const walk = (v, k) => { if (typeof v === 'string') return add(k, v); if (Array.isArray(v)) return v.forEach((x) => (typeof x === 'string' ? add(k, x) : x && walk(x, x.kind || x.id || x.topic || x.intent || k))); if (v && typeof v === 'object') for (const [a, x] of Object.entries(v)) { if (['q', 'question', 'text', 'phrase'].includes(a) && typeof x === 'string') add(k, x); else if (typeof x === 'object') walk(x, /^(fr|en|ar|dj|az|darija|q|qs|phrases|questions|langs|list|items|cases)$/.test(a) ? k : a); } }; walk(J, 'bench'); }
  const seen = new Set(); return all.filter(([k, q]) => WANT[k] && !seen.has(k + q) && seen.add(k + q)).map(([kind, q]) => ({ q, kind, h: witness(q) }));
}
/* Les nôtres : { shop, kind, q }. */
export const heard = () => read('kiwi-ai/heard.txt').split('\n').filter((l) => l && l[0] !== '#').map((l) => { const [shop, kind, ...q] = l.split('|'); return { shop, kind, q: q.join('|') }; });
/* Les questions de tous les jours, lignes brutes : « boutique | question || suite => lecture ». Un second argument les réécrit (--garde). */
export const everyday = (lines) => (lines ? fs.writeFileSync(new URL('./everyday.txt', import.meta.url), lines.join('\n')) : read('kiwi-ai/everyday.txt').split('\n'));
/* L'argent à payer : les phrases du café dont on attend une recherche nommée. */
export const owed = () => read('kiwi-ai/owed-phrases.txt').split('\n').filter((l) => l && l[0] !== '#' && !l.includes(' >> ')).map((l) => { const [q, want] = l.split(' => '), kind = /^([a-z_]+)(?=[{ ]|$)/.exec((want || '').trim()); return { shop: 'atlas', kind: kind && kind[1], q: q.trim() }; }).filter((x) => x.kind);
/* Le nôtre, relu à l'œil : chaque lecture entière (la recherche, ses réglages, la loupe) : { shop, q, want, kind }. */
export const asked = () => Object.entries(JSON.parse(read('kiwi-ai/asked.json'))).flatMap(([shop, L]) => L.map(([q, want]) => ({ shop, q, want, kind: want === 'pas sûr' ? null : want.startsWith('reply:') ? '«' + want.slice(6) + '»' : want.split('{')[0] })));
