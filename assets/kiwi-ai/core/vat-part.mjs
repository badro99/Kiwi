/* Kiwi AI · une partie de la TVA : celle d'une seule sorte de facture (« la TVA récupérée sur l'électricité ce trimestre »),
 * ou celle que contiennent des ventes qu'on imagine (« combien de TVA si je vends 30 000 ? »).
 * Les mêmes déclarations que tax.mjs, facture par facture : ce qui est refusé là-bas l'est ici, avec la même raison. */
import { add, periodName } from './period.mjs';
import { mad, readPeriod, vatOf, Ask } from './sales.mjs';
import { netSales, picked } from './money.mjs';
import { profileOf } from './tax-who.mjs';
import { eachReturn, vatReturn } from './tax.mjs';

const r1 = (v) => Math.round(v * 10) / 10;
export async function vatKind(shop, a, lang = 'fr') {
  const P = await profileOf(shop); if (!P.takesVat) return vatReturn(shop, { what: 'vat' }, lang);
  const on = await picked(shop, a.about, lang); if (!on) throw new Ask('expense-unknown', { asked: String(a.about).slice(0, 60), suppliers: [] });
  const W = readPeriod(shop, a.period, 'this_year'), raw = new Map((await shop.bills(add(W.from, -400), shop.today)).map((e) => [e.id, e])), mine = (b) => { const e = raw.get(b.id); return !!e && on.in(e); }, rows = [], refused = []; let vat = 0, paid = 0, n = 0;
  for (const { per, R } of await eachReturn(shop, W, P)) {
    const L = R.bills.filter(mine), v = L.reduce((t, b) => t + (b.afterCents ?? b.vatCents), 0); vat += v; n += L.length; paid += L.reduce((t, b) => t + b.ttcCents, 0); if (L.length) rows.push({ name: per.name(lang), value: mad(v) });
    refused.push(...R.refused.filter(mine).map((b) => ({ supplier: b.supplier || '?', date: b.date, vat: mad(b.vatCents), codes: b.why, can_be_fixed: b.fix })));
  }
  const without = [...raw.values()].filter((e) => e.date >= W.from && e.date <= W.to && on.in(e) && !(Number(e.vatCents) > 0)).length;
  const facts = { period: periodName(W, shop.today, lang), vat_on_one_thing: { for: on.name, ...(on.key ? { kind: on.key } : {}), vat_back: mad(vat), bills: n, paid_with_vat: mad(paid), ...(refused.length ? { refused } : {}), ...(without ? { bills_with_no_vat_entered: without } : {}) }, rule: 'the VAT comes back only with a real invoice: number, ICE, VAT shown, and not paid in cash above the limit' };
  return { facts, card: rows.length ? { type: 'spend', title: facts.period, name: on.name, hero: mad(vat), change: null, against: null, vat: true, rows } : null };
}
/* Les ventes d'aujourd'hui disent la part de TVA dans un dirham encaissé, même quand la carte mélange deux taux. */
export async function vatOnSales(shop, a, lang = 'fr') {
  const P = await profileOf(shop); if (!P.takesVat) return vatReturn(shop, { what: 'vat' }, lang);
  const V = await vatOf(shop), { ttc, sales } = await netSales(shop, add(shop.today, -30), shop.today), part = ttc > 0 ? 1 - sales / ttc : V.rate / (100 + V.rate), vat = Math.round(a.turnover * part * 100) / 100, one = Math.abs(part - V.rate / (100 + V.rate)) < 0.0005;
  return { facts: { on_this_turnover: { turnover: a.turnover, vat_inside: vat, ...(one ? { rate_pct: V.rate } : { average_share_pct: r1(part * 100) }) }, note: 'the VAT on the bills comes off, the rest is paid to the State' }, card: null };
}
