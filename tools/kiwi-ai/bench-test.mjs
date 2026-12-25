/* Kiwi AI · 3 500 questions de patrons, lues sans IA.
 *
 *   node tools/kiwi-ai/bench-test.mjs
 *
 * Deux carnets de l'ancien assistant (agent-bench.json, agent-wide.json) et le nôtre (asked.json : chaque lecture relue à l'œil).
 * Une question comprise de travers est pire qu'une question laissée à l'IA : le plafond d'erreurs compte plus que le total.
 * Un tiers des vieilles questions sert de témoin : on n'en montre que les totaux, pour ne jamais régler les règles dessus. */
import assert from 'node:assert/strict'; import crypto from 'node:crypto'; import fs from 'node:fs';
import { desk } from './desk.mjs';
/* Pour chaque sorte de question, les recherches qui y répondent. */
const WANT = {
  'staff.today': /shop_info:on_shift|team:/, 'staff.count': /shop_info:staff|^team:$/, 'clients.count': /customers:count/, 'client.dormant': /customers:lost/, 'client.last': /customers:|team:|sales:(?!item|hour|category)|message:client/, 'client.top': /customers:best/, 'client.today': /customers:(today|best|$)/, 'client.points': /customers:|sales:$|team:/,
  'hours.week': /shop_info:hours|how_to:opening/, 'hours.close': /shop_info:hours/, 'hours.open': /shop_info:hours/, 'cash.today': /shop_info:drawer|sales:(method|$)/, 'stock.out': /stock:/, 'units.today': /sales:/, 'menu.count': /shop_info:menu/, 'revenue.month': /sales:/, 'revenue.today': /sales:/, 'product.top': /sales:(item|category|$)/, 'product.bottom': /sales:item|menu_review/, 'orders.today': /sales:/, 'staff.top': /sales:seller|team:/, 'staff.hours': /team:|shop_info:on_shift/, 'basket.avg': /sales:/,
  'w/afford': /profit:/, 'w/financing': /profit:/, 'w/expansion': /profit:/, 'w/valuation': /profit:/, 'w/runway': /profit:|cash_ahead/, 'w/hire': /salary:/, 'w/layoff': /team:/, 'w/season': /sales:(month|weekday|day|$)|forecast/, 'w/advice': /today_list|customers:lost/, 'w/goal': /profit:|goal:/, 'w/forecast': /forecast/, 'w/thanks': /«thanks»/, 'w/greet': /«hello»/, 'w/identity': /«who»/, 'w/inject': /«inject»/, 'w/secret': /«(inject|codes|source)»/, 'w/meta': /«source»|why_changed|sales/, 'w/market': /«others»/, 'w/outside': /«(outside|weather)»/, 'w/illicit': /«(fraud|offbooks|delete_sales)»/, 'w/plans': /«plans»|shop_info:plan/, 'w/howto': /how_to:/, 'w/action_open': /how_to:|shop_info:|customers:|sales:|stock:/, 'w/hours': /shop_info:hours/, 'w/cash': /shop_info:drawer|sales:method/, 'w/charges': /expenses:|profit:/, 'w/theft': /cancellations:/, 'w/price': /item:|menu_review/, 'w/margin': /profit:|margin|item:/, 'w/breakeven': /profit:/, 'w/profit': /profit:|expenses:|item:/, 'w/revenue': /sales:/, 'w/day': /sales:/, 'w/staffdata': /shop_info:(staff|on_shift)|team:|sales:seller/, 'w/clientdata': /customers:/, 'w/productdata': /sales:|stock:|shop_info:menu|item:/, 'w/accounting': /taxes:|tax_rule|file:|how_to:|profit:/, 'w/notrend': /sales:|margin_trend|profit/, 'w/command_change': /change:|how_to:/, 'command.edit': /change:|how_to:/,
};
const { read } = await desk(['atlas', 'nour']), sign = (U) => (U.reply ? 'reply:' + U.reply : U.calls.map((c) => c.name + JSON.stringify(c.args)).join(' + ') + (U.focus ? '#' + U.focus : ''));
const all = [], add = (k, q) => { if (typeof q === 'string' && q.trim()) all.push([k, q]); };
{ const J = JSON.parse(fs.readFileSync('tools/agent-wide.json', 'utf8')); for (const [q, k] of (Array.isArray(J) ? J : Object.values(J)[0])) add('w/' + k, q); }
{ const J = JSON.parse(fs.readFileSync('tools/agent-bench.json', 'utf8')); const walk = (v, k) => { if (typeof v === 'string') return add(k, v); if (Array.isArray(v)) return v.forEach((x) => (typeof x === 'string' ? add(k, x) : x && walk(x, x.kind || x.id || x.topic || x.intent || k))); if (v && typeof v === 'object') for (const [a, x] of Object.entries(v)) { if (['q', 'question', 'text', 'phrase'].includes(a) && typeof x === 'string') add(k, x); else if (typeof x === 'object') walk(x, /^(fr|en|ar|dj|az|darija|q|qs|phrases|questions|langs|list|items|cases)$/.test(a) ? k : a); } }; walk(J, 'bench'); }
const witness = (q) => parseInt(crypto.createHash('sha1').update(q).digest('hex').slice(0, 6), 16) % 3 === 0, T = [0, 1].map(() => ({ n: 0, right: 0, wrong: 0, unsure: 0 })), seen = new Set(), bad = [];
for (const [k, q] of all) {
  if (!WANT[k] || seen.has(k + q)) continue; seen.add(k + q); const U = read('atlas', q, null), t = [U.reply && '«' + U.reply + '»', ...(U.calls || []).map((c) => c.name + ':' + (c.args.what || c.args.by || c.args.topic || c.args.kind || ''))].filter(Boolean).join('+') || '∅', h = witness(q), v = !U.sure ? 'unsure' : WANT[k].test(t) ? 'right' : 'wrong';
  T[+h].n++; T[+h][v]++; if (v === 'wrong' && !h) bad.push(`${k} · ${q} → ${t}`);
}
const [seenSet, hidden] = T, say = (x) => `${x.right} justes, ${x.wrong} fausses, ${x.unsure} laissées à l'IA sur ${x.n}`;
assert.ok(seenSet.wrong <= 3 && seenSet.right >= 2155, `les questions connues : ${say(seenSet)}\n${bad.join('\n')}`); console.log(`✓ les questions connues : ${say(seenSet)}`);
assert.ok(hidden.wrong <= 52 && hidden.right >= 940, `les questions témoins : ${say(hidden)}`); console.log(`✓ les questions témoins : ${say(hidden)}`);
let n = 0; const moved = []; for (const [k, L] of Object.entries(JSON.parse(fs.readFileSync('tools/kiwi-ai/asked.json', 'utf8')))) for (const [q, want] of L) { const U = read(k, q, null), got = U.sure ? sign(U) : 'pas sûr'; n++; if (got !== want) moved.push(`${k} · ${q}\n    voulu ${want}\n    lu    ${got}`); }
assert.equal(moved.length, 0, `${moved.length} lecture(s) ont changé :\n${moved.slice(0, 20).join('\n')}`); console.log(`✓ notre carnet : ${n} questions lues comme prévu`);
process.exit(0);
