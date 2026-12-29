/* Les combos (Pasta Corner, 29 déc. 2026). « Solo », « Duo », « Friends » : un
 * plat, une boisson, un dessert par personne, un seul prix. Deux choses
 * manquaient à la fenêtre des formules :
 *
 * · un plat choisi dans le combo peut avoir SES questions : « Prépare ton Plat »
 *   demande les pâtes, la sauce, les extras. Le combo les pose, une fois par
 *   plat choisi ;
 * · un combo pour deux demande deux plats, et deux fois le même est permis
 *   (deux Coca, deux « Prépare ton Plat » avec deux sauces). Le nombre d'une
 *   étape est son `min` = `max`, écrit au bureau ; rien ne part tant qu'il
 *   n'est pas atteint.
 *
 * Tout reste à plat, sous le même `formulaUid`, comme une formule ordinaire :
 *   · un plat du combo : `formulaSlotId` = l'étape, dans l'ordre des unités ;
 *   · un choix de ce plat : `formulaSlotId` = « étape.unité.étape du plat »
 *     (subKey), posé juste derrière son plat.
 * La cuisine, le reçu, le stock et l'addition lisent donc ces lignes sans rien
 * apprendre de nouveau.
 *
 * Prix : le prix du combo est le prix payé, rien de plus (29 déc. 2026). Une
 * sauce à +15 y est comprise. Seule exception, demandée par Pasta Corner : ses
 * extras (poulet, crevettes, parmesan) gardent leur prix et s'ajoutent. Un extra
 * est ce que le client peut laisser, ou ce que la carte appelle « Extras ».
 * Une formule ordinaire, sans promotion, garde ses suppléments.
 *
 * Une formule sans plat à étapes garde sa fenêtre d'avant (isComposed).
 *
 * Une règle, quatre lecteurs : la caisse, l'app serveur, OrderPro, et le serveur
 * qui vérifie la commande (order/_guest-pricing.js).
 *
 * `ctx` vient de l'écran : `find(id)` rend un article vendable (ou rien),
 * `slots(plat)` ses étapes au prix d'ici, `groups(plat)` ses options
 * `[{ id, name, kind: 'one'|'many', required, max, price, choices: [{ id, name, price, emoji }] }]`,
 * `store` le magasin. */
const key = (v) => String(v == null ? '' : v);
const list = (v) => (Array.isArray(v) ? v : []);
const whole = (v) => Math.max(0, Math.round(Number(v) || 0));
const cents = (v) => Math.round((Number(v) || 0) * 100);

export const COMBO_PEOPLE_MAX = 10;
export const slotMin = (slot) => whole(slot && slot.min);
export const slotMax = (slot) => Math.max(1, slotMin(slot), whole(slot && slot.max));
export const formulaSlots = (item) => list(item && item.formula && item.formula.slots).filter((s) => s && s.id && list(s.choices).length);

/* L'étape d'un plat choisi dans un combo : 40 caractères au plus, la place que
 * lui garde chaque lecteur. */
export const subKey = (slotId, unit, subId) => (key(slotId) + '.' + unit + '.' + key(subId)).slice(0, 40);

/* La fenêtre « combo » sert un combo, ou une formule dont un choix a lui-même
 * des étapes. Toute autre formule garde la sienne. */
export function isComposed(item, find) {
  const slots = formulaSlots(item);
  if (!slots.length) return false;
  if (item.combo === true) return true;
  return slots.some((s) => s.choices.some((c) => formulaSlots(find(key(c && c.itemId))).length > 0));
}

/* Les magasins dont les extras restent payants dans un combo. */
const PAID_EXTRAS = ['pasta-corner'];
const EXTRA_NAME = /^\s*(extra|suppl[eé]ment)s?(\s|$)/i;

/* Cette question (étape ou option) est-elle comprise dans le prix du combo ? */
export const comboCovers = (item, store, label, optional) => !!(item && item.combo === true)
  && !(PAID_EXTRAS.indexOf(key(store).trim().toLowerCase()) >= 0 && (optional || EXTRA_NAME.test(key(label))));

/* Les étapes et les options d'un plat, au prix qu'elles ont dans `item`. */
const slotsOf = (ctx, dish, item) => (typeof ctx.slots === 'function' ? list(ctx.slots(dish)) : formulaSlots(dish)).filter((s) => s && s.id && list(s.choices).length)
  .map((s) => (comboCovers(item, ctx.store, s.label, slotMin(s) === 0) ? Object.assign({}, s, { choices: s.choices.map((c) => Object.assign({}, c, { extra: 0 })) }) : s));
const groupsOf = (ctx, dish, item) => (typeof ctx.groups === 'function' ? list(ctx.groups(dish)) : []).filter((g) => g && g.id && list(g.choices).length)
  .map((g) => (comboCovers(item, ctx.store, g.name, !g.required) ? Object.assign({}, g, { price: 0, choices: g.choices.map((c) => Object.assign({}, c, { price: 0 })) }) : g));

const subChoices = (ctx, sub) => list(sub.choices).flatMap((c) => {
  const it = c && ctx.find(key(c.itemId));
  return it ? [{ id: key(c.itemId), name: key(it.name), extra: Math.max(0, Number(c.extra) || 0), emoji: '', item: it }] : [];
});

/* Un plat qu'on ne peut pas finir (sa seule sauce est épuisée) ne se propose pas. */
const finishable = (ctx, dish) => slotsOf(ctx, dish, null).every((s) => subChoices(ctx, s).length >= slotMin(s));
const slotChoices = (ctx, slot) => subChoices(ctx, slot).filter((c) => finishable(ctx, c.item));

/* Un combo ne se propose que s'il peut se finir : un choix à chaque étape
 * obligatoire. Un seul dessert suffit pour deux, il se prend deux fois. */
export const comboReady = (item, ctx) => formulaSlots(item).length > 0
  && slotsOf(ctx, item, item).every((s) => slotMin(s) === 0 || slotChoices(ctx, s).length > 0);

/* Le brouillon. Vide, sauf une étape à un seul choix, déjà prise ; ou celui
 * d'une ligne rouverte (`saved` : { parts, opts, optsOf(part) }), moins ce que
 * la carte ne propose plus. */
export function comboStart(item, ctx, saved) {
  const state = { units: {}, own: {} };
  const parts = list(saved && saved.parts);
  const optsOf = (part) => list(saved && typeof saved.optsOf === 'function' ? saved.optsOf(part) : part && part.opts);
  const keepOpts = (dish, picks) => {
    const out = {};
    groupsOf(ctx, dish, item).forEach((g) => {
      const ids = list(picks).filter((p) => p && key(p.g) === key(g.id)).map((p) => key(p.c)).filter((id) => g.choices.some((c) => key(c.id) === id));
      if (ids.length) out[key(g.id)] = [...new Set(ids)];
    });
    return out;
  };
  slotsOf(ctx, item, item).forEach((slot) => {
    const sid = key(slot.id), offered = slotChoices(ctx, slot), max = slotMax(slot);
    if (!saved) {
      state.units[sid] = offered.length === 1 ? Array.from({ length: slotMin(slot) }, () => ({ id: offered[0].id, sub: {}, opts: {} })) : [];
      return;
    }
    state.units[sid] = parts.filter((p) => p && key(p.formulaSlotId) === sid).map((part, i) => {
      const hit = offered.find((c) => c.id === key(part.id));
      if (!hit) return null;
      const sub = {};
      slotsOf(ctx, hit.item, item).forEach((s) => {
        const allowed = subChoices(ctx, s);
        const ids = parts.filter((p) => p && key(p.formulaSlotId) === subKey(sid, i + 1, s.id)).map((p) => key(p.id)).filter((id) => allowed.some((c) => c.id === id));
        if (ids.length) sub[key(s.id)] = [...new Set(ids)].slice(0, slotMax(s));
      });
      return { id: hit.id, sub, opts: keepOpts(hit.item, optsOf(part)) };
    }).filter(Boolean).slice(0, max);
  });
  state.own = keepOpts(item, saved && saved.opts);
  return state;
}

const optionBlock = (g, picked, more) => {
  const many = g.kind === 'many';
  const ids = list(picked);
  return Object.assign({ kind: 'opt', label: key(g.name), min: g.required ? 1 : 0, max: many ? (whole(g.max) || g.choices.length) : 1, have: ids.length, repeat: false,
    price: Math.max(0, Number(g.price) || 0), group: key(g.id),
    choices: g.choices.map((c) => ({ id: key(c.id), name: key(c.name), extra: Math.max(0, Number(c.price) || 0), emoji: key(c.emoji), count: ids.indexOf(key(c.id)) >= 0 ? 1 : 0 })) }, more);
};

/* Les questions, dans l'ordre où l'écran les pose : une étape, puis les
 * questions de chaque plat pris à cette étape, puis l'étape suivante. */
export function comboBlocks(item, ctx, state) {
  const out = [];
  slotsOf(ctx, item, item).forEach((slot) => {
    const sid = key(slot.id), units = list(state.units[sid]), max = slotMax(slot), choices = slotChoices(ctx, slot);
    out.push({ key: sid, kind: 'slot', slot: sid, label: key(slot.label), min: slotMin(slot), max, have: units.length, repeat: max > 1, price: 0,
      choices: choices.map((c) => ({ id: c.id, name: c.name, extra: c.extra, emoji: '', item: c.item, count: units.filter((u) => u.id === c.id).length })) });
    units.forEach((unit, i) => {
      const hit = choices.find((c) => c.id === unit.id);
      if (!hit) return;
      const where = { slot: sid, n: i + 1, of: max, dish: hit.name, dishId: hit.id };
      const asked = slotsOf(ctx, hit.item, item).map((s) => {
        const ids = list(unit.sub[key(s.id)]);
        return Object.assign({ key: subKey(sid, i + 1, s.id), kind: 'sub', sub: key(s.id), label: key(s.label), min: slotMin(s), max: slotMax(s), have: ids.length, repeat: false, price: 0,
          choices: subChoices(ctx, s).map((c) => ({ id: c.id, name: c.name, extra: c.extra, emoji: '', item: c.item, count: ids.indexOf(c.id) >= 0 ? 1 : 0 })) }, where);
      }).concat(groupsOf(ctx, hit.item, item).map((g) => optionBlock(g, unit.opts[key(g.id)], Object.assign({ key: sid + '.' + (i + 1) + '.o:' + key(g.id) }, where))));
      asked.forEach((b, k) => { b.first = k === 0; out.push(b); });
    });
  });
  groupsOf(ctx, item, item).forEach((g) => out.push(optionBlock(g, state.own[key(g.id)], { key: 'own.o:' + key(g.id), own: true })));
  return out;
}

const pickedOf = (state, b) => {
  if (b.own) return { bag: state.own, id: b.group };
  const unit = list(state.units[b.slot])[b.n - 1];
  return unit ? (b.kind === 'sub' ? { bag: unit.sub, id: b.sub } : { bag: unit.opts, id: b.group }) : null;
};

/* Un toucher. Une étape à plusieurs AJOUTE une unité (comboLess la retire) ; un
 * choix unique remplace, et se retire en le retouchant. Rend vrai si quelque
 * chose a changé. */
export function comboTap(item, ctx, state, blockKey, choiceId) {
  const b = comboBlocks(item, ctx, state).find((x) => x.key === key(blockKey));
  const id = key(choiceId);
  if (!b || !b.choices.some((c) => c.id === id)) return false;
  if (b.kind === 'slot') {
    const units = list(state.units[b.slot]);
    if (b.repeat) {
      if (units.length >= b.max) return false;
      state.units[b.slot] = units.concat({ id, sub: {}, opts: {} });
    } else state.units[b.slot] = units.some((u) => u.id === id) ? [] : [{ id, sub: {}, opts: {} }];
    return true;
  }
  const at = pickedOf(state, b);
  if (!at) return false;
  const ids = list(at.bag[at.id]);
  if (ids.indexOf(id) >= 0) at.bag[at.id] = ids.filter((x) => x !== id);
  else if (b.max === 1) at.bag[at.id] = [id];
  else if (ids.length < b.max) at.bag[at.id] = ids.concat(id);
  else return false;
  return true;
}

/* Une unité de moins : la dernière prise de ce choix, ou l'unité `n`. */
export function comboLess(state, slotId, choiceId, n) {
  const units = list(state.units[key(slotId)]);
  let at = n ? n - 1 : -1;
  if (!n) units.forEach((u, i) => { if (u.id === key(choiceId)) at = i; });
  if (at < 0 || at >= units.length) return false;
  state.units[key(slotId)] = units.filter((_, i) => i !== at);
  return true;
}

/* Ce qui manque encore, dans l'ordre. Vide : le combo peut partir. */
export const comboMissing = (blocks) => list(blocks).filter((b) => b.have < b.min)
  .map((b) => ({ key: b.key, kind: b.kind, label: b.label, left: b.min - b.have, min: b.min, have: b.have, dish: b.dish || '', n: b.n || 0, of: b.of || 1 }));

/* Les options du combo lui-même, sur sa ligne. */
export const comboOwnPicks = (item, ctx, state) => optionPicks(groupsOf(ctx, item, item), state.own);

/* Les options prises : le prix du groupe compte une fois, sur le premier choix. */
export function optionPicks(groups, picked) {
  return list(groups).flatMap((g) => list(g.choices).filter((c) => list(picked && picked[key(g.id)]).indexOf(key(c.id)) >= 0)
    .map((c, i) => ({ g: key(g.id), gn: key(g.name), c: key(c.id), cn: key(c.name), e: key(c.emoji), p: (cents(c.price) + (i ? 0 : cents(g.price))) / 100 })));
}
const sumPicks = (picks) => picks.reduce((s, p) => s + cents(p.p), 0);

/* Le combo choisi, en lignes : chaque plat, puis ses choix juste derrière lui.
 * `extra` est le supplément de cette ligne, déjà compté dans `comboExtra`. */
export function comboParts(item, ctx, state, uid) {
  const out = [];
  slotsOf(ctx, item, item).forEach((slot) => {
    const sid = key(slot.id), choices = slotChoices(ctx, slot), max = slotMax(slot);
    list(state.units[sid]).forEach((unit, i) => {
      const hit = choices.find((c) => c.id === unit.id);
      if (!hit) return;
      const n = i + 1, subs = slotsOf(ctx, hit.item, item), picks = optionPicks(groupsOf(ctx, hit.item, item), unit.opts);
      /* « Plat 1 », « Plat 2 » : la cuisine sait à quel plat va chaque sauce. */
      const label = key(slot.label) + (max > 1 && subs.length ? ' ' + n : '');
      out.push({ id: hit.id, name: hit.name, item: hit.item, slotLabel: label, formulaSlotId: sid, lineId: (key(uid) + '-' + sid + '-' + n).slice(0, 60),
        extra: (cents(hit.extra) + sumPicks(picks)) / 100, picks, n, nested: false });
      subs.forEach((s) => subChoices(ctx, s).filter((c) => list(unit.sub[key(s.id)]).indexOf(c.id) >= 0).forEach((c, k) => out.push({
        id: c.id, name: c.name, item: c.item, slotLabel: (max > 1 ? label + ' · ' : '') + key(s.label), formulaSlotId: subKey(sid, n, s.id),
        lineId: (key(uid) + '.' + subKey(sid, n, s.id) + '.' + (k + 1)).slice(0, 60), extra: c.extra, picks: [], n, nested: true })));
    });
  });
  return out;
}

/* Tout ce qui s'ajoute au prix du combo (rien, sauf les extras gardés payants), ou
 * au prix d'une formule : suppléments des étapes, des plats, options. */
export const comboExtra = (item, ctx, state) => (comboParts(item, ctx, state, '').reduce((s, p) => s + cents(p.extra), 0)
  + sumPicks(comboOwnPicks(item, ctx, state))) / 100;

/* Pour combien de personnes : le nombre écrit au bureau, sinon (combo d'avant)
 * la plus grande étape. */
export const comboPeople = (item) => Math.min(COMBO_PEOPLE_MAX, Math.max(1, whole(item && item.comboPeople)
  || formulaSlots(item).reduce((n, s) => Math.max(n, slotMin(s)), 1)));
