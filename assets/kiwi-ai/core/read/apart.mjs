/* Kiwi AI · ce qu'il faut laisser de côté : « mes dépenses hors loyer », « bla sla3a », « factures de plus de 1 000 », « stock sous 3 ».
 *
 * Lu avec le reste, « hors loyer » devenait « combien de loyer ? » : l'exact contraire. On retire donc ces mots, on lit la phrase
 * sans eux, puis on les pose sur la recherche. Une exception que la recherche ne sait pas faire part au modèle, avec sa piste.
 *
 * « sans oublier le loyer », « hors ligne », « un café sans sucre » n'écartent rien : il faut une chose qui se paie juste derrière,
 * et une question qui parle de dépenses. */
import { when } from './when.mjs';
import { ARABIC, motif as M } from './norm.mjs';
import { findName, goodsWord } from './names.mjs';
import { dull } from './words.mjs';
import { norm } from './norm.mjs';
import { BOUGHT, STAFF } from './spent.mjs';
import { UNPAIDW, plainSales } from './nearer.mjs';
import { monthly, spentOn } from '../spent-on.mjs';

const EXC = new RegExp(`(?<= )(?:hors|en dehors (?:de|du|des)|sauf|excepte\\w*|(?:mis )?a part|a l exception (?:de|du|des)|sans (?:compter|inclure|prendre en compte)|sans|except(?: for)?|excluding|exclude|excl|apart from|aside from|besides|(?:not|without) (?:counting|including)|without|other than|minus|moins(?= (?:le|la|les|l) )|bla(?: ma (?:n?7e?s[ae]?b\\w*|nhseb\\w*))?|(?:men|mn|min) ?gh[ie]r|ma ?3ada|و?بلا(?: ما (?:نحسب|تحسب)\\S*)?|و?بدون(?: احتساب| حساب)?|(?:من )?دون(?: احتساب| حساب)?|من غير|ما ?عدا|باستثنا|خارج) `, 'g');
const ART = /^(?:le|la|les|l|du|de|des|d|the|my|our|mes|mon|ma|nos|notre|dyal|lel|ديال|مصاريف|frais)$/, AND = /^(?:et|and|w|o|ou|or|ni|nor|و|او|ولا|,)$/, AGAIN = /^(?:sans|hors|sauf|without|bla|بلا|بدون|دون|من غير)$/;
const NEVER = /^(?:tva|vat|tax\w*|ht|ttc|ligne|service|saison|remises?|declar\w*|(?:ال)?ضريب\S*)$/;
/* « sans oublier le loyer », « bla ma nsa », « sans le savoir » : rien n'est écarté. */
const NOLOSS = /^(?:annulations?|cancellations?|voids?|(?:ال)?(?:الغاءات|الغاء|ملغاه)|oubli\w*|forg\w*|ma|ما|n?nsa\w*|ننس\S*|نس[ايى]\S*|نساو|نسيان|savoir|knowing|doute|doubt|que|ca|cela|elle|lui|eux|it|them|him|her|ligne|service|declar\w*|[a-z]{2,}(?:er|ir)|[a-z]{3,}ing)$/;
const bare = (w) => (ARABIC.test(w) ? w.replace(/^لل(?=\S{2,})/, 'ال').replace(/^[فبل](?=\S{3,})/, '') : w), CHANNEL = /^(?:livraison\w*|delivery|glovo|emporter|takeaway|توصيل|التوصيل)$/;
const paid = (w) => { const b = bare(w); return !NEVER.test(w) && !NEVER.test(b) && (monthly(b) || BOUGHT.test(` ${b} `) || STAFF.test(w) || STAFF.test(b) || spentOn(b) !== 'other' || goodsWord(b)); };

/* La chose écartée, au début de `w` : { n: mots lus, say: ce qu'elle nomme, off: ce n'est pas une dépense mais on la reconnaît }. */
function thing(w, W) {
  let i = 0; while (i < w.length && ART.test(w[i]) && i < 3) i++; if (i >= w.length || /^(?:tva|vat|tax(?:es?)?|(?:ال)?ضريبه)$/.test(w[i])) return null;   // « hors taxe novembre » : hors taxe, en novembre
  for (let k = Math.min(3, w.length - i); k > 0; k--) { const t = w.slice(i, i + k).join(' '), s = findName(t, W.suppliers || [], norm, { common: dull }); if (s && s.names.length === 1 && s.said.length === k && (s.full || k === 1 && !dull(w[i]) && !paid(w[i]))) return { n: i + k, say: s.names[0] }; }
  /* Un ingrédient précis ne se retranche pas en supprimant tout son poste. */
  if (paid(w[i]) && !CHANNEL.test(w[i])) {
    const ing = findName(w.slice(i, i + 4).join(' '), W.ingredients || [], norm, { common: dull });
    if (ing && ing.full && ing.said.length > 1 && ing.said.every((v) => w.slice(i, i + ing.said.length).includes(v))) return null;
    /* « hors poulet rôti » ne veut pas dire « hors poulet ». Une date peut suivre. */
    const tail = w.slice(i + 1);
    if (tail.length && !AND.test(tail[0]) && !/^[?,.]$|^و(?:ال|بلا|بدون)/.test(tail[0])) {
      const t = when(' ' + tail.join(' ') + ' ', W.today).rest.trim().split(/\s+/)[0];
      if (t && t === tail[0] && (!dull(t) || goodsWord(t) || ART.test(t))) return null;
    }
    return { n: i + 1, say: bare(w[i]) };
  }
  for (const k of [3, 2]) { const t = w.slice(i, i + k); if (t.length === k && !dull(t[k - 1]) && !NEVER.test(t[k - 1]) && spentOn(t.join(' ')) !== 'other') return { n: i + k, say: t.join(' ') }; }
  for (let k = Math.min(3, w.length - i); k > 0; k--) { const t = w.slice(i, i + k).join(' '), s = findName(t, [...(W.items || []), ...(W.cats || [])], norm, { common: dull }); if (s && s.said.length === k) return { n: i + k, say: s.names[0], off: true }; }
  return CHANNEL.test(w[i]) ? { n: i + 1, say: w[i], off: true } : null;
}
function things(after, W) {
  let w = after; const out = []; for (;;) { const x = thing(w, W); if (!x) break; out.push(x); w = w.slice(x.n); let j = 0; if (AND.test(w[0] || '')) j = 1; else if (/^و(?=ال\S{2,}|بلا$|بدون$)/.test(w[0] || '')) w = [w[0].slice(1), ...w.slice(1)]; else break; if (AGAIN.test(w[j] || '')) j++; if (!thing(w.slice(j), W)) break; w = w.slice(j); }
  return out.length ? { out, rest: w } : null;
}

const NUMBER = '(\\d+(?:\\.\\d+)?)(?: dh)?(?! ?(?:%|x |fois|times|mois|jours?|semaines?|ans?|heures?|h |min|months?|days?|weeks?|years?|hours?|chher|chhar|yam|iyam|nhar|شهر|اشهر|شهور|يوم|ايام|ساع|سن|اسبوع|اسابيع|\\d))';
const OVER = new RegExp(` (?:qui |li |lli |اللي |لي |التي |الذي )?(?:(?:au|en) dessus (?:de|des)|(?:de )?plus (?:de|que)|superieure?s? (?:a|de)|sup a|depass\\w*(?: les)?|over|above|more than|greater than|bigger than|higher than|exceed\\w*|k[tb]e?a?r (?:mn|men|m)|kbar (?:mn|men)|a[kq]?ta?r (?:mn|men)|fo[uw]?[9qk]|fayt\\w*|(?:(?:ال)?اكثر|(?:ال)?اكتر|كثر|كتر|(?:ال)?اكبر|كبر|ازيد|(?:ال)?اعلي) من|فوق|[تي]فوق|[تي]?تجاوز\\S*|فايت\\S*) (?:les? |l |ل |ال)?${NUMBER}`);
const UNDER = new RegExp(` (?:qui |li |lli |اللي |لي |التي |الذي )?(?:(?:au|en) dessous (?:de|des)|(?:de )?moins (?:de|que)|inferieure?s? (?:a|de)|inf a|sous|under|below|less than|fewer than|smaller than|lower than|(?:[9q]e?ll?|[9q]al|a[9q]al|a[9q]ell?|sghe?r|sghar) (?:mn|men|m)|ta?7t|(?:(?:ال)?اقل|قل|(?:ال)?اصغر|صغر) من|تحت|دون) (?:les? |l |ل |ال)?${NUMBER}`);

/* s : la phrase normalisée. null : rien à mettre de côté. */
export function apart(s, W) {
  let t = ` ${s} `; const /** @type {any} */ out = { except: [], off: [] };
  EXC.lastIndex = 0; for (let m = EXC.exec(t), k = 0; m && k < 4; m = EXC.exec(t), k++) {
    const next = t.slice(m.index + m[0].length).trim().split(' ').filter(Boolean), got = next[0] === 'ما' && /^[نتي]/.test(next[1] || '') ? null : things(next, W); if (!got) { if (next.length && !NOLOSS.test(next[0])) { out.stuck = true; if (/^(?:tva|vat|tax(?:es?)?|(?:ال)?ضريبه)$/.test(next[0]) || /^(?:la|l|the)$/.test(next[0]) && /^(?:tva|vat)$/.test(next[1] || '')) out.vat = true; } continue; }
    for (const x of got.out) (x.off ? out.off : out.except).push(x.say); t = `${t.slice(0, m.index).trimEnd()} ${got.rest.join(' ')} `.replace(/^(?! )/, ' '); EXC.lastIndex = Math.max(0, m.index - 1);
  }
  for (const [k, re] of /** @type {[string, RegExp][]} */ ([['over', OVER], ['under', UNDER]])) { const m = re.exec(t); if (m) { out[k] = +m[1]; t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`; } }
  return out.except.length || out.off.length || out.stuck || out.over != null || out.under != null ? { ...out, rest: t.replace(/\s+/g, ' ').trim() } : null;
}
const BILLS = M('factures?|bills?|invoices?|fatoura?t?|fawatir|lfatoura?t?|lfawatir|achats?|purchases?', '(?:ال)?(?:فاتوره|فواتير|فاتورات|مشتريات)'), NOTPAID = M('tva|vat|impay\\w*|(?:non|pas|not|ma) (?:encore |yet )?(?:pay|paid|regl|sold|khel)\\w*|unpaid|owe\\w*|dois|due|payer|regler|pay|client\\w*|customer\\w*|vente\\w*|sales?|ticket\\w*|khelle?s|nkhelle?s', '(?:ال)?(?:ضريب\\S*|زبون|زبناء|كليان|مبيعات)|نخلص|خاصني|علي');
const NOVAT = /^(?:sans|hors|without|before|excl\w*|bla|la|l|the|tva|vat|tax\w*|ht|net|بلا|بدون|دون|احتساب|(?:ال)?ضريبه)$/;
const JUST = M('seulement|juste|uniquement|only|just|ghir|ceux|celles|those|ones|qui|who|li|lli|lihom', 'فقط|غير|من|الي|اللي|لي|الذين|هم');
/* « sous 4 pièces, seulement en taille S » : la liste ne se trie pas par taille, l'IA répond */
const INSIZE = / (?:tailles?|sizes?|taya|taille|9yas|(?:ال)?(?:مقاس|قياس|طاي)) (\S+) /;
const SMALL = M('et|and|w|o|alors|ok|donc|then|mes|my|les|the', 'و|طيب|صافي'), LOWISH = M('stock|reste\\w*|left|pieces?|b9a\\w*|ba9\\w*', 'ستوك|السطوك|مخزون\\S*|باقي\\S*|بقا\\S*');
/* « les factures de plus de 1 000 ce mois » : celles qu'on a payées, donc des dépenses, sauf si la phrase parle de TVA, de dette ou de vente. */
export const spentRest = (cut) => ((cut.over != null || cut.under != null) && !cut.off.length && !cut.stuck && !UNPAIDW.test(cut.rest) && !NOTPAID.test(` ${cut.rest} `) ? ` ${cut.rest} `.replace(BILLS, (m) => (ARABIC.test(m) ? 'المصاريف' : 'depenses')).trim() : cut.rest);
/* r : la phrase lue sans ces mots. Rend la lecture complète, `null` quand ils ne changent rien à ce qui est demandé. */
export function hold(r, cut, prev, W) {
  const add = { ...(cut.except.length ? { except: [...new Set(cut.except)].slice(0, 4).join(', ') } : {}), ...(cut.over != null ? { over: cut.over } : {}), ...(cut.under != null ? { under: cut.under } : {}) }, last = prev && prev.calls && prev.calls[prev.calls.length - 1];
  const calls = r.calls || [], put = (L, x) => ({ ...r, reply: null, compose: undefined, deep: undefined, odd: undefined, missed: undefined, doubt: undefined, maybe: undefined, like: undefined, focus: /^(?:per_month|per_day)$/.test(r.focus || '') ? r.focus : null, calls: L.map((k) => ({ name: k.name, args: { ...k.args, ...x } })), conf: Math.max(r.conf || 0, 0.88), sure: true });
  /* « dépenses de plus de 2 000 ce trimestre » : la liste, pas « où part l'argent ». */
  if ((cut.over != null || cut.under != null) && !cut.off.length && !cut.stuck && calls.length === 1 && calls[0].name === 'profit' && r.focus === 'save') return put([{ name: 'expenses', args: calls[0].args.period ? { period: calls[0].args.period } : {} }], add);
  const bare = cut.rest.split(' ').filter((w) => w && !SMALL.test(` ${w} `) && !JUST.test(` ${w} `) && w !== '?').length === 0;
  /* « qui me doit plus de 400 », puis « seulement plus de 1 000 » : les dettes, triées par leur montant */
  const debts = (k) => k && k.name === 'customers' && k.args.what === 'debts' && !k.args.name;
  if ((cut.over != null || cut.under != null) && !cut.off.length && !cut.stuck && !cut.except.length) { if (calls.length === 1 && debts(calls[0])) return (r.missed || []).length ? { ...r, sure: false, conf: Math.min(r.conf || 0, 0.6) } : put([{ name: 'customers', args: { what: 'debts' } }], add); if (bare && debts(last)) return put([{ name: 'customers', args: { what: 'debts' } }], add); }
  if (!cut.off.length && bare && last && last.name === 'expenses') return put([last], add);
  /* « stock sous 3 », « lli 9ell mn 2 f stock » */
  const sized = INSIZE.exec(` ${cut.rest} `), only = sized && (W.sizes || []).some((z) => norm(z).trim() === sized[1]);
  if (cut.under != null && !only && !cut.except.length && cut.under <= 50 && LOWISH.test(` ${cut.rest} `) && (calls.length ? calls.every((k) => k.name === 'stock') && !calls[0].args.item : true)) return put([{ name: 'stock', args: {} }], { what: 'low', under: cut.under });
  /* « les meilleurs desserts sauf le cheesecake » : le classement sait se passer d'un article */
  const shown = [...cut.off, ...cut.except].map((x) => { const y = findName(x, [...(W.items || []), ...(W.cats || [])], norm, { common: dull }); return y ? y.names[0] : null; });
  /* Une exception seule reprend le classement, avec son ordre et ses filtres. */
  if (bare && prev?.calls?.length === 1 && last.name === 'sales' && (cut.off.length || cut.except.length || cut.stuck) && !cut.vat) {
    const a = last.args, off = new Set((a.except || '').split(', ').filter(Boolean));
    if (/^(?:item|category)$/.test(a.by) && a.order !== 'none' && !cut.stuck && cut.over == null && cut.under == null) {
      for (const word of [...cut.off, ...cut.except]) {
        const group = findName(word, W.cats || [], norm, { weak: true }), it = findName(word, W.items || [], norm);
        const names = /** @type {any} */ (group?.full ? group.names : a.by === 'item' && it?.names);
        if (!names?.length) return { ...r, sure: false, conf: 0.5 };
        for (const x of names) off.add(x);
      }
      if (off.size <= 4) return { ...put([last], { except: [...off].join(', ') }), focus: prev.focus };
    }
    return { ...r, sure: false, conf: 0.5 };
  }
  if (cut.vat && r.focus === 'before_vat') return { ...r, missed: undefined, sure: true };
  /* « ventes sans TVA », « et sans TVA ? » après les ventes : le total hors taxe, pas la TVA à payer */
  if (cut.vat && !shown.length && cut.over == null && cut.under == null) { const only = cut.rest.split(' ').every((w) => !w || w === '?' || NOVAT.test(w) || SMALL.test(` ${w} `) || JUST.test(` ${w} `)), one = calls.length === 1 && calls[0].name === 'sales' ? calls[0] : only && last && last.name === 'sales' ? last : null; if (one) return plainSales(one.args) ? { ...put([{ name: 'profit', args: { period: one.args.period || 'this_month' } }], {}), focus: 'before_vat' } : { ...r, sure: false, conf: Math.min(r.conf || 0, 0.6), missed: ['vat'] }; }
  /* « et net sans TVA ? » : le bénéfice l'est déjà */
  if (cut.vat && !shown.length && cut.over == null && cut.under == null && last && last.name === 'profit' && cut.rest.split(' ').length < 6) return { ...put([last], {}), focus: 'no_vat' };
  if (shown.length && shown.every(Boolean) && !cut.stuck && cut.over == null && cut.under == null && calls.length === 1 && calls[0].name === 'sales' && /^(?:item|category)$/.test(calls[0].args.by || '') && !calls[0].args.item && calls[0].args.order !== 'none' && r.sure) return { ...put(calls, { except: [...new Set(shown)].slice(0, 4).join(', ') }), focus: r.focus || null };
  if (calls.length && calls.every((k) => k.name === 'expenses')) { if (!cut.off.length && !cut.stuck && (r.conf || 0) >= 0.55) return put(calls, add); return { ...r, sure: false, conf: Math.min(r.conf, 0.6), missed: ['except'] }; }
  /* « les ventes sans le café noir », « le bénéfice hors loyer » : aucune recherche ne retire un article d'un total. */
  if ((cut.off.length || cut.except.length || cut.stuck) && calls.length && calls.every((k) => /^(?:sales|profit)$/.test(k.name) && !k.args.item && !k.args.category)) { const it = cut.off.find((n) => (W.items || []).includes(n)); return { ...r, sure: false, conf: Math.min(r.conf, 0.6), missed: ['except'], calls: it && calls[0].name === 'sales' ? [calls[0], { name: 'sales', args: { ...calls[0].args, item: it } }] : calls }; }
  return null;
}
/* « les impayés de plus de 1 000 », « les clients à plus de 100 points » : ces listes ne se trient pas par montant. On ne le tait pas : l'IA répond. */
export const kept = (r, cut) => ((cut.over != null || cut.under != null) && r.sure && (r.calls || []).length && r.calls.every((k) => /^(?:owed|customers)$/.test(k.name) && !k.args.name) ? { ...r, sure: false, conf: Math.min(r.conf, 0.6), missed: ['over'] } : r);
