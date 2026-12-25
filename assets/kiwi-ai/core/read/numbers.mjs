/* Kiwi AI · les nombres dits en lettres, et l'argent comme on le compte au Maroc.
 *
 * La voix écrit « ميتين درهم » ; beaucoup tapent « mille deux cents » ou « alf o khmsmya ». Un nombre se lit ici dans les quatre
 * langues : dix et plus toujours, un seul chiffre (« deux », « ست ») seulement devant de l'argent, un pour cent ou un mois, parce
 * que « une vente », « neuf » ou « sept » disent souvent autre chose. Une suite qui n'est pas un nombre (« vingt trente ») reste deux.
 *
 * Le ryal vaut 5 centimes : « 2000 ريال » fait 100 dirhams, et « 500 فرنك » fait 5 dirhams. Lu comme des dirhams, c'était vingt fois trop. */
const V = new Map(), add = (tag, list) => { for (const [n, words] of Object.entries(list)) for (const w of words.split(' ')) if (w) V.set(w, { n: Number(n), t: tag, w }); };
add('f', { 1: 'un une', 2: 'deux', 3: 'trois', 4: 'quatre', 5: 'cinq', 6: 'six', 7: 'sept', 8: 'huit', 9: 'neuf', 10: 'dix', 11: 'onze', 12: 'douze', 13: 'treize', 14: 'quatorze', 15: 'quinze', 16: 'seize', 20: 'vingt vingts', 30: 'trente', 40: 'quarante', 50: 'cinquante', 60: 'soixante', 70: 'septante', 90: 'nonante', 100: 'cent cents', 1000: 'mille milles' });
add('e', { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'eleven', 12: 'twelve', 13: 'thirteen', 14: 'fourteen', 15: 'fifteen', 16: 'sixteen', 17: 'seventeen', 18: 'eighteen', 19: 'nineteen', 20: 'twenty', 30: 'thirty', 40: 'forty fourty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety', 100: 'hundred hundreds', 1000: 'thousand thousands' });
add('z', { 1: 'wa7d wahd wa7ed wahed', 2: 'jouj joj jooj juj zouj zoj', 3: 'tlata tleta tlatha telt tlt', 4: 'reb3a rb3a arb3a reb3 rba3 rab3a', 5: 'khmsa khemsa khamsa khems khms', 6: 'stta setta sett', 7: 'seb3a sb3a sab3a seb3', 8: 'tmnya tmenya tmanya temnya temn', 9: 'tes3a ts3a tes3oud ts3oud ts3ud tes3ud tes3', 10: '3chra 3echra 3achra 3ashra', 11: '7dach hdach 7dash', 12: 'tnach tnash tnaach', 13: 'tltach teltach tlettach telttach', 14: 'rb3tach reb3tach arb3tach', 15: 'khmstach khemstach khamstach', 16: 'stach settach sttach', 17: 'sb3tach seb3tach', 18: 'tmntach temntach tmentach', 19: 'ts3tach tes3tach', 20: '3chrin 3echrin 3ichrin 3achrin 3shrin', 30: 'tlatin tletin tlatine', 40: 'rb3in reb3in arb3in', 50: 'khmsin khemsin khamsin', 60: 'stin settin sttin', 70: 'sb3in seb3in', 80: 'tmanin tmanine tmenin', 90: 'ts3in tes3in', 100: 'mya miya mia myat miyat', 200: 'miteyn mitayn mitin miten myatayn miyatayn mityen', 300: 'tltmya teltmya tlatmya teltmia', 400: 'rb3mya reb3mya rba3mya reb3mia', 500: 'khmsmya khemsmya khamsmya khemsmia', 600: 'stmya settmya settmia', 700: 'sb3mya seb3mya seb3mia', 800: 'tmnmya temnmya temnmia', 900: 'ts3mya tes3mya tes3mia', 1000: 'alf alaf', 2000: 'alfin alfayn alfeyn' });
add('a', { 1: 'واحد واحده وحده', 2: 'جوج زوج اثنين اثنان اتنين تنين اثنا', 3: 'ثلاثه تلاته ثلاث تلات تلت ثلث', 4: 'اربعه اربع ربعه ربع', 5: 'خمسه خمس', 6: 'سته ست', 7: 'سبعه سبع', 8: 'ثمانيه ثماني ثمان تمنيه تمن', 9: 'تسعه تسع تسعود', 10: 'عشره', 11: 'حداش حضاش', 12: 'طناش اطناش', 13: 'تلطاش تلتاش', 14: 'ربعطاش ربعتاش', 15: 'خمسطاش خمستاش', 16: 'سطاش ستاش', 17: 'سبعطاش سبعتاش', 18: 'تمنطاش تمنتاش', 19: 'تسعطاش تسعتاش', 20: 'عشرين عشرون', 30: 'ثلاثين ثلاثون تلاتين', 40: 'اربعين اربعون ربعين', 50: 'خمسين خمسون', 60: 'ستين ستون', 70: 'سبعين سبعون', 80: 'ثمانين ثمانون تمانين', 90: 'تسعين تسعون', 100: 'ميه مايه ميات مياه', 200: 'ميتين مايتين ميتان مايتان', 300: 'ثلاثميه ثلاثمايه تلتميه تلتمايه', 400: 'اربعميه اربعمايه ربعميه ربعمايه', 500: 'خمسميه خمسمايه', 600: 'ستميه ستمايه', 700: 'سبعميه سبعمايه', 800: 'ثمانميه ثمانمايه ثمانيمايه تمنميه تمنمايه', 900: 'تسعميه تسعمايه', 1000: 'الف الاف الفا', 2000: 'الفين الفان' });
V.delete('مياه'); V.delete('ميات');

const AR = '\u0621-\u064a', TOKEN = new RegExp(`[a-z0-9${AR}]+|[^a-z0-9${AR}]+`, 'g'), ISARAB = new RegExp(`^[${AR}]`);
const LINK = { f: /^et$/, e: /^and$/, z: /^(?:o|w|ou|u|wa)$/, a: /^و$/ }, HALF = /^(?:demie?|ness|noss|nss|nos|half|نص|نصف)$/;
const MONTHS = 'janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|january|february|march|april|may|june|july|august|september|october|november|december|يناير|فبراير|مارس|ابريل|ماي|مايو|يونيو|يوليوز|يوليو|غشت|اغسطس|شتنبر|سبتمبر|اكتوبر|نونبر|نوفمبر|دجنبر|ديسمبر';
const DH = 'dhs?|mads?|dirhams?|derhams?|derhem|drhm|درهما|درهم|دراهم|دهم', RYAL = 'ryals?|riyals?|rials?|ryalat|reyals?|ريالات|ريالا|ريال', CENT = 'centimes?|santimes?|santim|sentim|franks?|francs?|frank|سنتيمات|سنتيما|سنتيم|صنتيم|فرنكات|فرنك|فرانك';
/* Ce qui fait d'un « deux » tout seul un vrai nombre. */
const AFTER = new RegExp(`^ ?(?:${DH}|${RYAL}|${CENT}|%|pour ?cents?|pourcents?|percent|per cent|fl? ?l?m[iy]{1,2}a|فالم[يا]يه|فالميه|في الم[اي]يه|في الميه|بالميه|بالم[اي]يه|${MONTHS})(?![a-z0-9${AR}])`);

/* Un mot, avec la petite lettre arabe qui s'y colle (« بخمسين », « وعشرين »). */
function look(w) { const d = V.get(w); if (d) return { ...d, pre: '' }; if (ISARAB.test(w) && /^[وبلف]/.test(w)) { const r = V.get(w.slice(1)); if (r) return { ...r, pre: w[0] }; } return null; }
const kind = (n) => (n < 10 ? 'u' : n < 20 ? 't' : n < 100 ? 'd' : n === 100 ? 'c' : n < 1000 ? 'C' : n === 1000 ? 'm' : 'M');
/* Ajouter un mot au nombre en cours, ou null quand les deux ne se disent pas ensemble. link : « et », « and », « و ». */
function join(s, x, link) {
  const k = kind(x.n), east = x.t === 'a' || x.t === 'z', base = s.low - s.v, set = (low, v = x.n, last = k) => ({ ...s, low, v, last, unit: k === 'c' ? 100 : 1, t: x.t });
  if (link && !(east || (x.t === 'f' && (x.n === 1 || x.n === 11)) || (x.t === 'e' && s.last === 'c') || (x.t === 'e' && s.last === 'm'))) return null;
  if (k === 'M') return s.low || s.big ? null : { ...s, big: 2000, last: 'm', unit: 1000, t: x.t };
  if (k === 'm') return s.big || (link && s.low) ? null : { ...s, big: (s.low || 1) * 1000, low: 0, v: 0, last: 'm', unit: 1000, t: x.t };
  if (!s.low) return !s.big || !east || link ? set(x.n) : null;
  if (k === 'c') return s.last === 'u' && !link ? { ...s, low: base + s.v * 100, v: s.v * 100, last: 'c', unit: 100, t: x.t } : null;
  if (k === 'C') return null;
  if (s.last === 'c' || s.last === 'C') return east && !link ? null : set(s.low + x.n);
  if (k === 'd') return x.t === 'f' && x.n === 20 && s.last === 'u' && s.v === 4 && !link ? set(base + 80, 80) : s.last === 'u' && east && link ? set(s.low + x.n, x.n, 'x') : null;
  if (s.last === 'd' && !east) return k === 'u' ? set(s.low + x.n, x.n, 'x') : x.t === 'f' && (s.v === 60 || s.v === 80) ? set(s.low + x.n) : null;
  return s.last === 't' && s.v === 10 && x.t === 'f' && x.n > 6 && x.n < 10 && !link ? set(s.low + x.n, x.n, 'x') : null;
}
/* Le plus long nombre qui commence ici : { n, end, pre, words } ou null. T alterne mots et séparateurs. */
function run(T, i) {
  let s = { big: 0, low: 0, v: 0, last: '', unit: 1, t: '' }, j = i, words = 0, pre = '', end = i; const first = /^\d{1,3}$/.test(T[i]) ? null : look(T[i]);
  if (first) { pre = first.pre; s = join(s, first, false); words = 1; end = i + 1; }
  else if (/^\d{1,3}$/.test(T[i]) && T[i + 1] === ' ' && T[i + 2]) { const m = look(T[i + 2]); if (!m || m.pre || m.n !== 1000) return null; s = { ...s, big: Number(T[i]) * 1000, last: 'm', unit: 1000, t: m.t }; words = 2; end = i + 3; }
  else return null;
  if (!s) return null;
  for (j = end; j + 1 < T.length && /^[ -]$/.test(T[j]);) {
    let k = j + 1, w = T[k], link = false, x = look(w); if (x && x.pre) { if (x.pre !== 'و') break; link = true; } else if (!x && LINK[s.t] && LINK[s.t].test(w) && T[k + 1] === ' ' && T[k + 2]) { link = true; k += 2; w = T[k]; x = look(w); if (x && x.pre) break; }
    if (!x) {
      const half = HALF.test(w) ? link || w === 'demi' : w[0] === 'و' && HALF.test(w.slice(1)); if (half && words) { s.low += s.unit / 2; words++; end = k + 1; break; }
      const dig = /^\d{1,3}$/.test(w) ? w : w[0] === 'و' && /^\d{1,3}$/.test(w.slice(1)) ? w.slice(1) : null; if (dig && s.last === 'm' && !s.low && (link || w !== dig || s.t === 'f' || s.t === 'e')) { s.low = Number(dig); words++; end = k + 1; } break;
    }
    /* Deux langues ne se mêlent pas dans un même nombre. */
    if (x.t !== s.t) break; const nx = join(s, x, link); if (!nx) break; s = nx; words++; j = end = k + 1;
  }
  return { n: s.big + s.low, end, pre, words };
}
const QUICK = new RegExp(`(?:^|[^a-z0-9${AR}])[وبلف]?(?:${[...V.keys()].sort((a, b) => b.length - a.length).join('|')})(?![a-z0-9${AR}])`);
/* « deux cent cinquante dirhams » → « 250 dirhams ». Le texte est déjà en minuscules, sans accents ni signes. */
export function digits(s) {
  if (!QUICK.test(s)) return s; const T = s.match(TOKEN) || []; let out = '';
  for (let i = 0; i < T.length;) {
    const r = run(T, i); if (!r) { out += T[i++]; continue; }
    const rest = T.slice(r.end).join(''), before = out, one = r.words === 1, w = T[i];
    /* « pour cent » est un signe, « mille-feuille » un gâteau, « à dix » en fin de phrase un prix. */
    const no = (/pour ?$/.test(before) && /^cents?$/.test(w)) || (/^milles?$/.test(T[r.end - 1]) && /^[ -]feuill/.test(rest)) || (one && r.n < 11 && !AFTER.test(rest) && !(/(?:^| )(?:a|at|to) $/.test(before) && /^[ .!?]*$/.test(rest)));
    out += no ? T.slice(i, r.end).join('') : (r.pre ? r.pre + ' ' : '') + r.n; i = r.end;
  }
  return out;
}

const NEXT = `(?![a-z0-9${AR}])`, money = (n) => String(Math.round(n * 100) / 100), rx = (t, f = 'g') => new RegExp(`(?<![a-z0-9])(\\d+(?:\\.\\d+)?) ?(?:${t})${NEXT}`, f);
const RY = rx(RYAL), CT = rx(CENT), BOTH = new RegExp(`(?<![a-z0-9])(\\d+) ?(?:${DH}) ?(?:et |and |و ?|o |w )?(\\d{1,2}) ?(?:${CENT})${NEXT}`, 'g'), TAIL = new RegExp(`(?<![a-z0-9])(\\d+) ?(?:dirhams?|درهما|درهم|dh) (?:et |و ?|o |w )?(\\d{2})(?=[ .!?]*$)`);
/* Ryals et centimes deviennent des dirhams ; « 5 dirhams 50 » aussi. */
/* « زيد درهم ف ثمن القهوة », « add a dirham » : un dirham ; « درهمين » : deux. */
const ONE = new RegExp(`((?:^|[^0-9a-z${AR}])(?:(?:ن|ا|ت)?زيد\\S*|(?:ن|ا|ت)?نقص\\S*|(?:ا|ن)?(?:رفع|ضيف|ضف|خفض)\\S*|بزياده|n?zid\\S*|n?n?(?:9|q)es\\S*|(?:raise|lower|add|cut|drop|increase|reduce)\\S*|(?:augment|baiss|ajout)\\S*)(?: [^0-9\\s]\\S*){0,3}?) ?(?:(?<=[^0-9] )(?:b|ب|de|by|un|a|one) ?)?(?:درهم|derhem|dirham)(?![a-z0-9${AR}])`), TWO = new RegExp(`(?<![a-z0-9${AR}])(?:ب|ل|ف)?درهمين(?![a-z0-9${AR}])`, 'g');
const alone = (s) => (/درهم|derhem|dirham/.test(s) ? s.replace(TWO, ' 2 dh ').replace(ONE, (_, a) => `${a} 1 dh`) : s);
export const dirhams = (s0) => { const s = alone(s0); return s.replace(BOTH, (_, a, b) => `${money(Number(a) + Number(b) / 100)} dh`).replace(RY, (_, a) => `${money(a / 20)} dh`).replace(CT, (_, a) => `${money(a / 100)} dh`).replace(TAIL, (_, a, b) => `${money(Number(a) + Number(b) / 100)} dh`); };

/* Les mots d'un montant dans une phrase déjà coupée (« deux cents dirhams d'électricité » → « électricité ») : rend ceux à ôter. */
const CASHWORD = new RegExp(`^(?:${DH}|${RYAL}|${CENT})$`), num = (k) => V.has(k) || (/^[وبلف]/.test(k) && V.has(k.slice(1))), AND = /^(?:et|and|o|w|ou|و)$/;
export function amountWords(keys) {
  const out = keys.map((k) => /\d/.test(k) || CASHWORD.test(k)); for (let more = true; more;) { more = false; keys.forEach((k, i) => { if (!out[i] && ((num(k) && (out[i - 1] || out[i + 1])) || (AND.test(k) && out[i - 1] && (out[i + 1] || num(keys[i + 1] || ''))))) more = out[i] = true; }); }
  return out;
}
