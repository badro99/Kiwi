// Rapport « Formules » (functions/api/reports.js › report=formulas) : ce que
// les clients choisissent dans chaque formule. Quelle boisson part avec « Le
// Nordique », quel dessert, combien la prennent sans dessert.
//
// La caisse écrit sur chaque ligne de formule la liste des choix (`fc` :
// nom, quantité, supplément, id de l'article, functions/api/sale.js). D1
// regroupe par formule et par COMBINAISON de choix (le texte de `fc`) : le
// Worker ne reçoit qu'une ligne par combinaison distincte, jamais les ventes
// une à une (docs/ops/CPU.md).
//
// La vente ne dit pas à quelle étape appartient un choix (« Sans Boisson »
// est proposé à l'étape boisson froide ET à l'étape boisson chaude). L'étape
// vient de la carte d'aujourd'hui (table `menus`, formula.slots) : un choix
// présent dans une seule étape y va ; un choix présent dans plusieurs prend
// la première étape encore libre de la combinaison. Un choix qui n'est plus
// à la carte reste compté, sous « Autres choix ».
//
// Ventes seules : un remboursement ou une vente annulée n'entre pas.

const ARR = (x) => `CASE WHEN json_valid(${x}) AND json_type(${x}) = 'array' THEN ${x} ELSE '[]' END`;
const LANGS = ['fr', 'en', 'ar'];
const each = (fn) => Object.fromEntries(LANGS.map((l) => [l, fn(l)]));
const MAX_COMBOS = 6000;

export const formulasQuery = () => `, fl AS (
    SELECT s.pd, s.site, s.id,
      COALESCE(NULLIF(json_extract(j.value, '$.i'), ''), NULLIF(json_extract(j.value, '$.bn'), ''), NULLIF(json_extract(j.value, '$.n'), ''), 'Formule') AS fk,
      COALESCE(NULLIF(json_extract(j.value, '$.bn'), ''), NULLIF(json_extract(j.value, '$.n'), ''), 'Formule') AS fname,
      CAST(COALESCE(json_extract(j.value, '$.q'), 0) AS REAL) AS q,
      CAST(ROUND(COALESCE(json_extract(j.value, '$.t'), 0) * 100) AS INTEGER) AS t,
      CASE WHEN json_type(j.value, '$.fc') = 'array' THEN json_extract(j.value, '$.fc') ELSE '[]' END AS fc
    FROM s, json_each(${ARR('s.lines')}) j
    WHERE s.rf = 0 AND (json_extract(j.value, '$.kd') = 'formula' OR json_type(j.value, '$.fc') = 'array')
  )
  SELECT pd, site, fk, MAX(fname) AS fname, fc, COUNT(*) AS n, SUM(q) AS q, SUM(t) AS t, COUNT(DISTINCT id) AS tickets
  FROM fl GROUP BY pd, site, fk, fc ORDER BY n DESC LIMIT ${MAX_COMBOS}`;

/* Les ventes des lignes de toute la période (base de la part des formules). */
export const lineGrossQuery = () => `SELECT pd, SUM(CAST(ROUND(COALESCE(json_extract(j.value, '$.t'), 0) * 100) AS INTEGER)) AS gross
    FROM s, json_each(${ARR('s.lines')}) j WHERE s.rf = 0 GROUP BY pd`;

const key = (v) => String(v || '').trim().toLowerCase();
function cleanJSON(raw) { try { const v = JSON.parse(raw || '{}'); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; } }

/* La carte de chaque boutique : les formules, leurs étapes, le nom actuel de
   chaque article. */
export async function formulaMenus(env, sites) {
  return Promise.all(sites.map(async (s) => {
    const out = { names: new Map(), formulas: new Map() };
    try {
      const row = await env.DB.prepare('SELECT data FROM menus WHERE merchant = ?').bind(s.merchant).first();
      const items = cleanJSON(row && row.data).items;
      const list = Array.isArray(items) ? items : [];
      for (const it of list) if (it && it.id) out.names.set(String(it.id), String(it.name || ''));
      for (const it of list) {
        if (!it || !it.id) continue;
        const slots = it.formula && Array.isArray(it.formula.slots) ? it.formula.slots : [];
        if (!slots.length) continue;
        out.formulas.set(String(it.id), {
          name: String(it.name || ''), archived: !!it.archived,
          slots: slots.filter((sl) => sl && Array.isArray(sl.choices)).slice(0, 12).map((sl, k) => ({
            id: String(sl.id || 'sl_' + (k + 1)), label: String(sl.label || '').trim().slice(0, 60),
            min: Math.max(0, Number(sl.min) || 0), max: Math.max(1, Number(sl.max) || 1),
            ids: new Set(sl.choices.map((c) => String((c && c.itemId) || '')).filter(Boolean)),
            /* Les ventes d'avant l'id du choix n'ont que son nom. */
            names: new Set(sl.choices.map((c) => key(out.names.get(String((c && c.itemId) || '')))).filter(Boolean)),
          })),
        });
      }
      /* Un combo dont un plat a ses propres étapes (« Prépare ton Plat ») : ses
         pâtes et sa sauce suivent le plat dans la vente, on les compte sous lui. */
      for (const f of out.formulas.values()) {
        const steps = [];
        for (const id of new Set(f.slots.flatMap((sl) => [...sl.ids]))) {
          const dish = out.formulas.get(id);
          if (dish && dish !== f) dish.slots.forEach((sl) => steps.push({ ...sl, id: id + '.' + sl.id, dish: id, dishName: key(dish.name), label: [dish.name, sl.label].filter(Boolean).join(' · '), min: 0, max: 99 }));
        }
        f.nested = steps;
      }
    } catch (_) { /* pas de carte : les choix restent comptés, sans étape */ }
    return out;
  }));
}

/* Range les choix d'une combinaison dans les étapes de la formule. Rend, pour
   chaque choix, l'index de l'étape (-1 : plus à la carte). */
export function assignSlots(choices, slots) {
  const left = slots.map((s) => s.max);
  const at = choices.map(() => -1);
  const homes = choices.map((c) => {
    const byId = slots.map((s, k) => (c.i && s.ids.has(c.i) ? k : -1)).filter((k) => k >= 0);
    return byId.length ? byId : slots.map((s, k) => (s.names && s.names.has(key(c.n)) ? k : -1)).filter((k) => k >= 0);
  });
  /* D'abord les choix qui n'ont qu'une étape possible, puis les autres. */
  for (const pass of [1, 2]) {
    choices.forEach((c, x) => {
      if (at[x] >= 0) return;
      const h = homes[x];
      if (pass === 1 ? h.length !== 1 : h.length < 2) return;
      const k = h.find((y) => left[y] > 0);
      at[x] = k == null ? h[0] : k;
      left[at[x]] -= 1;
    });
  }
  return at;
}

/* Les choix restés sans étape appartiennent au dernier plat choisi avant eux. */
function assignNested(choices, at, def) {
  const steps = (def && def.nested) || [];
  if (!steps.length) return at;
  let dish = '';
  return at.map((k, x) => {
    const c = choices[x];
    if (k >= 0) { dish = c.i || (steps.find((s) => s.dishName === key(c.n)) || {}).dish || ''; return k; }
    const y = steps.findIndex((s) => s.dish === dish && (c.i ? s.ids.has(c.i) : s.names.has(key(c.n))));
    return y < 0 ? -1 : def.slots.length + y;
  });
}

const NO = /^(sans|pas de|no|without|بدون)\b/i;
const label = (s, k) => s.label || ('Étape ' + (k + 1));

/* Le rapport : une carte par formule, chaque étape avec ses choix classés. */
export function buildFormulas(ctx, rows, grossRows, menus) {
  const multi = ctx.sites.length > 1;
  const F = new Map();
  const fkey = (r) => (multi ? r.site + ':' : '') + String(r.fk);
  for (const r of rows || []) {
    const fid = fkey(r);
    const site = Number(r.site) || 0;
    const menu = menus[site] || { names: new Map(), formulas: new Map() };
    let f = F.get(fid);
    if (!f) {
      const def = menu.formulas.get(String(r.fk)) || null;
      f = { key: fid, id: String(r.fk), site, def, name: (def && def.name) || String(r.fname || r.fk),
        units: 0, prevUnits: 0, sales: 0, prevSales: 0, tickets: 0, extras: 0, bare: 0,
        slots: (def ? def.slots.concat(def.nested || []) : []).map((s, k) => ({ id: s.id, label: label(s, k), min: s.min, max: s.max, nested: !!s.dish, picks: 0, choices: new Map() })),
        other: new Map(), combos: new Map() };
      F.set(fid, f);
    }
    const n = Number(r.n) || 0;
    const q = Number(r.q) || 0;
    if (r.pd === 'p') { f.prevUnits += q; f.prevSales += Number(r.t) || 0; }
    else { f.units += q; f.sales += Number(r.t) || 0; f.tickets += Number(r.tickets) || 0; }
    let fc;
    try { fc = JSON.parse(r.fc || '[]'); } catch (_) { fc = []; }
    const choices = (Array.isArray(fc) ? fc : []).filter((c) => c && typeof c === 'object').map((c) => ({
      i: String(c.i || ''), n: String(c.n || 'Choix'), q: Number(c.q) || 1, t: Math.round((Number(c.t) || 0) * 100),
    }));
    /* Une ligne de formule sans choix écrits (ancienne caisse) : comptée dans
       les ventes, hors des parts des étapes. */
    if (!choices.length && r.pd !== 'p') f.bare += q;
    const at = assignNested(choices, assignSlots(choices, f.def ? f.def.slots : []), f.def);
    choices.forEach((c, x) => {
      const units = c.q * n;
      const k = at[x];
      const bucket = k >= 0 ? f.slots[k].choices : f.other;
      /* Un choix = son nom d'aujourd'hui : une vente avec id et une vente
         d'avant (nom seul) tombent sur la même ligne. */
      const name = (c.i && menu.names.get(c.i)) || c.n;
      const id = key(name);
      let ch = bucket.get(id);
      if (!ch) { ch = { id, name, units: 0, prevUnits: 0, extras: 0, none: NO.test(name) }; bucket.set(id, ch); }
      if (r.pd === 'p') ch.prevUnits += units;
      else { ch.units += units; ch.extras += c.t * n; f.extras += c.t * n; if (k >= 0) f.slots[k].picks += units; }
    });
    if (r.pd !== 'p' && choices.length) {
      const sig = choices.map((c) => c.i || c.n).join('|');
      const combo = f.combos.get(sig) || { names: choices.map((c) => (c.i && menu.names.get(c.i)) || c.n), units: 0 };
      combo.units += q;
      f.combos.set(sig, combo);
    }
  }

  const r1 = (v) => Math.round(v * 1000) / 1000;
  const pctOf = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
  const list = [...F.values()].filter((f) => f.units > 0 || f.prevUnits > 0).map((f) => {
    const seen = Math.max(0, f.units - f.bare);
    const sortCh = (m, of = seen) => [...m.values()].filter((c) => c.units > 0 || c.prevUnits > 0)
      .map((c) => ({ id: c.id, name: c.name, none: c.none, units: r1(c.units), prevUnits: r1(c.prevUnits), extras: c.extras, share: pctOf(c.units, of) }))
      .sort((a, b) => b.units - a.units || b.prevUnits - a.prevUnits || a.name.localeCompare(b.name));
    const slots = f.slots.map((s) => {
      const skipped = s.min === 0 && s.max === 1 ? Math.max(0, r1(seen - s.picks)) : 0;
      return { id: s.id, label: s.label, optional: s.min === 0, picks: r1(s.picks), skipped, skippedShare: skipped ? pctOf(skipped, seen) : null, /* Un Duo prend deux plats : la part se lit sur les plats, pas sur les combos. */
        choices: sortCh(s.choices, s.nested ? s.picks : seen * Math.max(1, s.min)) };
    }).filter((s) => s.choices.length || s.skipped);
    const combo = [...f.combos.values()].sort((a, b) => b.units - a.units)[0] || null;
    return { key: f.key, id: f.id, name: f.name, site: multi ? (ctx.sites[f.site] || {}).name || '' : '',
      units: r1(f.units), seen: r1(seen), prevUnits: r1(f.prevUnits), sales: f.sales, prevSales: f.prevSales, tickets: f.tickets, extras: f.extras,
      avg: f.units > 0 ? Math.round(f.sales / f.units) : null, slots, other: sortCh(f.other),
      topCombo: combo && combo.units > 1 && seen >= 3 ? { names: combo.names, units: r1(combo.units), share: pctOf(combo.units, seen) } : null };
  }).sort((a, b) => b.units - a.units || b.prevUnits - a.prevUnits || a.name.localeCompare(b.name));

  const cur = list.filter((f) => f.units > 0);
  const sum = (k) => list.reduce((t, f) => t + f[k], 0);
  const grossOf = (pd) => (grossRows || []).filter((g) => g.pd === pd).reduce((t, g) => t + (Number(g.gross) || 0), 0);
  const totals = { units: r1(sum('units')), prevUnits: r1(sum('prevUnits')), sales: sum('sales'), prevSales: sum('prevSales'), extras: sum('extras'),
    tickets: sum('tickets'), lineSales: grossOf('c'), share: pctOf(sum('sales'), grossOf('c')), prevShare: pctOf(sum('prevSales'), grossOf('p')) };

  /* Toutes formules confondues, par étape du même nom : la boisson la plus
     choisie, le dessert le plus choisi… */
  const byLabel = new Map();
  for (const f of cur) {
    for (const s of f.slots) {
      const k = key(s.label);
      const g = byLabel.get(k) || { label: s.label, formulas: 0, units: 0, skipped: 0, choices: new Map() };
      g.formulas += 1; g.units += f.seen; g.skipped += s.skipped;
      for (const c of s.choices) {
        const x = g.choices.get(c.id) || { name: c.name, none: c.none, units: 0, prevUnits: 0 };
        x.units += c.units; x.prevUnits += c.prevUnits;
        g.choices.set(c.id, x);
      }
      byLabel.set(k, g);
    }
  }
  const steps = [...byLabel.values()].filter((g) => g.formulas > 1).map((g) => ({
    label: g.label, formulas: g.formulas, units: r1(g.units), skipped: r1(g.skipped), skippedShare: g.skipped ? pctOf(g.skipped, g.units) : null,
    choices: [...g.choices.values()].filter((c) => c.units > 0).map((c) => ({ name: c.name, none: c.none, units: r1(c.units), prevUnits: r1(c.prevUnits), share: pctOf(c.units, g.units) }))
      .sort((a, b) => b.units - a.units),
  })).filter((g) => g.choices.length);

  return { rows: list, steps, totals, headline: formulaSentence(cur, totals) };
}

const QTY = (n, l) => (Math.round(n * 10) / 10).toLocaleString(l === 'ar' ? 'ar-MA' : l === 'en' ? 'en-GB' : 'fr-FR');

function formulaSentence(cur, totals) {
  if (!cur.length) {
    return each((l) => ({ fr: 'Aucune formule vendue sur cette période.', en: 'No set menu sold in this period.', ar: 'لم تُبع أي فورمولة في هذه الفترة.' }[l]));
  }
  const top = cur[0];
  /* Le choix préféré de la première étape où un vrai produit gagne. */
  const fav = top.slots.map((s) => s.choices.find((c) => !c.none)).filter(Boolean).slice(0, 2);
  return each((l) => {
    const n = QTY(top.units, l), all = QTY(totals.units, l);
    const favs = fav.map((c) => c.name);
    if (l === 'en') {
      return `${top.name} is the best-selling set menu (${n} of ${all})` + (favs.length ? `, mostly taken with ${favs.join(' and ')}.` : '.');
    }
    if (l === 'ar') {
      return `${top.name} هي الفورمولة الأكثر مبيعا (${n} من ${all})` + (favs.length ? `، وغالبا ما تؤخذ مع ${favs.join(' و')}.` : '.');
    }
    return `${top.name} est la formule la plus vendue (${n} sur ${all})` + (favs.length ? `, surtout avec ${favs.join(' et ')}.` : '.');
  });
}
