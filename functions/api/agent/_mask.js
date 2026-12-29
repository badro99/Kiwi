/* Kiwi AI · les noms des gens ne partent pas.
 *
 * Avant d'envoyer quoi que ce soit au modèle, chaque nom de client et d'employé devient un code
 * ([C1], [E2]), entier ou prénom seul, dans la question, les notes, les réglages et les résultats. Le
 * modèle raisonne avec les codes ; les vrais noms reviennent ici, sur le serveur de Kiwi, juste avant
 * l'écran du patron. Un numéro de téléphone n'existe pas dans les faits (assets/kiwi-ai/core/people.mjs),
 * et ceux que quelqu'un tape sont cachés pareil. */
import { norm, ARABIC } from '../../../assets/kiwi-ai/core/read/norm.mjs';
import { given, servant, vague } from '../../../assets/kiwi-ai/core/read/given.mjs';
import { ordinary, sounds, skeleton, strip } from '../../../assets/kiwi-ai/core/read/names.mjs';
import { FILLER } from '../../../assets/kiwi-ai/core/read/words.mjs';
import { when } from '../../../assets/kiwi-ai/core/read/when.mjs';

/* Un mot, ici : des lettres et des chiffres (« 7assan », « Karim2 »). Le même découpage partout, sinon un nom passe entre les deux. */
const L = '\\p{L}\\p{M}\\p{N}', esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* norm() s'arrête à six cents signes : un long texte passe par morceaux, coupés entre deux mots. */
const bits = (s) => { const out = []; for (let i = 0; i < s.length;) { let j = Math.min(s.length, i + 500); if (j < s.length) { const k = s.lastIndexOf(' ', j); if (k > i) j = k; } out.push(s.slice(i, j)); i = j; } return out; };
const flat = (s) => (String(s || '').length <= 500 ? norm(s || '') : bits(String(s)).map((b) => norm(b)).join(' ')).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ');
const WORD = new RegExp(`\\[[CET]\\s?\\d+\\]|[${L}]{2,}`, 'gu');
/* Neuf chiffres et plus à la suite, avec ou sans espaces : un téléphone, un IBAN, un identifiant. */
const PHONE = /(?<![\d.,])(?:\+|00)?\d(?:[\s.-]?\d){8,}(?![\d])/g;

/* Un mot du carnet n'est pas toujours un nom.
 *   rien      le, caisse, café, société, Ben : jamais un nom à lui seul.
 *   titre     Si, Hajj, Lalla : un nom dans les faits, ou si la phrase parle de quelqu'un.
 *   grammaire quel, hier, tout : pareil, sauf pour quelqu'un de l'équipe.
 *   double    lina (« à nous »), rani (« je suis »), علي (« sur moi »), mai, Noël : un prénom ET un petit mot. La phrase tranche ;
 *             quelqu'un de l'équipe est caché, sauf dans une tournure toute faite (« bqa lina », « en mai »).
 *   prenom    Rose, Olive, حسن : le vocabulaire les connaît, mais si quelqu'un s'appelle ainsi, c'est lui.
 *   courant   bijou, khadra : un nom s'il est enregistré seul, ou si la phrase parle de quelqu'un.
 *   autre     tout le reste : dès qu'il figure dans un nom, c'est un nom. */
const TITLE = new Set('si haj hajj hajja haja lalla moulay sidi سي سيدي لالا مولاي الحاج الحاجه'.split(' '));
const PLAIN = new Set(('le la les un une des du de au aux mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs ce cet cette ces chez the my our el al ben bel ait ould bent abd abou bou ibn oum mr mme mlle dr monsieur madame mister miss sa ste sarl sarlau eurl ets societe '
  + 'caisse caissier caissiere serveur serveuse cuisine cuisinier cuisiniere chef bar barman barmaid vendeur vendeuse livreur manager gerant gerante patron patronne admin staff equipe employe employee responsable stagiaire extra test client cliente clients cashier waiter waitress seller owner driver '
  + 'mad dh dhs dirham dirhams eur euro usd kg gr ml cl cm mm km kwh xl xxl xs tva cnss amo ice rib iban ir is cpu ae dgi ttc ht qr درهم '
  + 'cafe cafes coffee cafeteria قهوه القهوه مقهي المقهي مطعم المطعم فندق الفندق hotel restaurant resto snack traiteur boulangerie patisserie epicerie superette supermarche pharmacie garage salon coiffure clinique cabinet agence bureau magasin boutique atelier usine ferme cooperative association club centre center groupe group holding service services import export trading concept design digital studio event events food riad residence villa immeuble syndic lycee universite commune ministere banque assurance transport logistique construction travaux btp '
  + 'maroc morocco france casa casablanca rabat sale marrakech tanger agadir fes meknes oujda tetouan kenitra mohammedia essaouira nador المغرب الرباط مراكش طنجه اكادير فاس مكناس وجده تطوان '
  + 'midi matin matins matinee nuit nuits apres weekend saison printemps automne table tables terrasse salle comptoir maison marche ecole fete passage famille house home school party family garden sba7 lil 3chiya dar souk على الصباح صباح الليل ليل المساء مساء العشيه الدار دار السوق سوق العائله عائله السيد السيده بن بنت ابن ال').split(' '));
const DOUBLE = new Set('ana dima hadi safi lina rani may mai will bill kamel kbir sghir zid kay kat noel summer june april august avril mars ramadan بها هنا علي لينا هادي كامل كامله زيد عيد رمضان جمعه كبير الكبير'.split(' ')), DATE = new Set('may mai noel summer june april august avril mars ramadan عيد رمضان جمعه'.split(' '));
const GIVEN = new Set('lia tina bahia rose olive blanche raja zara tim rod sunny حسن انس غيثه كريمه'.split(' '));
/* Ce qui, à côté d'un mot double, en fait quelqu'un : « doit lina », « rani a payé », « et lina ? ». */
const AHEAD = new Set('bonjour bonsoir salut salam hello hi dear cher chere merci مرحبا اهلا عليكم شكرا عزيزي عزيزتي doit doivent devait client cliente klient kliyan kliyana monsieur madame mme mlle mr mister miss si lalla haj hajj hajja sidi moulay appelle appeler contacte contacter relance relancer employe employee salarie salariee vendeur vendeuse serveur serveuse livreur caissier caissiere cuisinier nomme nommee named called customer kaysalni katsalni kisalni ktsalni kaysal katsal smito smitha smiytha الزبون الزبونه العميل العميله السيد السيده الموظف الموظفه البايع البايعه النادل النادله كيسالني كتسالني كيسال كتسال سميتو سميتها اسمه اسمها'.split(' '));
const NEAR = new Set('a pour de avec chez par for to from with by does did dial dyal m3a 3nd 3end ديال مع عند'.split(' '));
const AFTER = new Set('me m nous doit devait travaille travaillait bosse paye paie vient achete commande gagne vend pointe owes owe works worked paid bought sells sold came 3ndha 3ndo 3ndou 3andha 3ando kaysalni katsalni kaysal katsal khdam khddam khedam khdama khddama khedama jat khlls khllsat khelles khellsat عندو عندها كيسالني كتسالني كيسال كتسال خدام خدامه جات خلص خلصات كيخدم كتخدم شرات خدمت حضرت'.split(' ')), BESIDE = new Set('a est etait has is was ja جا'.split(' '));
const LINK = new Set('et w o ou and alors puis donc sinon what about و'.split(' '));
const seen = new Map();
const sort = (k) => { if (seen.size > 4000) seen.clear(); let v = seen.get(k); if (!v) seen.set(k, v = /^\d+$/.test(k) || PLAIN.has(k) ? 'rien' : TITLE.has(k) ? 'titre' : DOUBLE.has(k) ? 'double' : GIVEN.has(k) ? 'prenom' : FILLER.has(k) || when(k, '2026-01-15').found.length ? 'grammaire' : ordinary(k) ? 'courant' : k.length < 3 ? 'double' : 'autre'); return v; };
/* Les mots juste avant et juste après, si la phrase commence par lui (« rani, combien d'heures ? ») et s'il n'y a que des mots de liaison autour (« et lina ? »). */
const around = (s, i, n) => { const pre = s.slice(Math.max(0, i - 80), i), post = s.slice(i + n, i + n + 80), A = flat(pre).split(' ').filter(Boolean), Z = flat(post).split(' ').filter(Boolean); return { p: A[A.length - 1], q: Z[0], first: !A.length && /^\s*[,:،]/.test(post), alone: s.length < 60 && [...A, ...Z].every((x) => LINK.has(x)), big: /^\p{Lu}/u.test(s.slice(i)) && !/(?:^|[.!?:\n])\s*$/.test(pre) }; };
/* La phrase parle-t-elle de quelqu'un ? sure : seulement ce qui ne trompe pas. */
const someone = (c, k, sure) => AHEAD.has(c.p) || AFTER.has(c.q) || (c.first && !DATE.has(k) && k !== 'safi') || (!sure && (DATE.has(k) ? c.big && !idiom(c, k) : c.big || NEAR.has(c.p) || BESIDE.has(c.q) || c.alone));
/* Les tournures où le mot n'est sûrement pas quelqu'un : « bqa lina », « wach rani », « chher kamel », « en mai », « شحال علي ». */
const IDIOM = { lina: /^(?:ka|y|t)?(?:y|t)?(?:b[q9]a|b[q9]at|ba[q9]i|bqaw|dkhl|dkhel|dkhlat|dkhol|khass|khas|khasna|kayn|kayna|ban|bayn|jab|jabt|3ta|3tat|gal|galt|goul|khrej|khrj|wsl|wslat|tla3)$/, rani: /^(?:wach|w|7it|hit|ana|ila|3la|mais|bach|kif|kifach)?$/, hadi: /^(?:wach|w|chno|chnou|chnahowa|3lach|ch7al|had|f|mn|b7al|ila)?$/, safi: /^(?:w|wach|ok|iwa|hakka)?$/, dima: /^(?:wach|w|had|hadchi|kay|kan|howa|hiya|ana|bqa|b9a|bach)?$/, ana: /^(?:w|wach|7it|ila)?$/, kamel: /^(?:chher|ch7ar|nhar|lyoum|l?3am|3amm?|simana|l?mois|semaine|had|hadchi|menu|stock|lflous|catalogue)$/, will: /^(?:i|we|you|it|they|he|she|this|that|what|how|when|who|where|sales|there)$/, may: /^(?:in|of|for|since|by|last|this|next|early|late|mid|until|\d+|i|we|you|it|they)$/, bill: /^(?:the|a|my|this|water|electricity|phone|gas|one|last|next)$/ };
IDIOM.mai = IDIOM.june = IDIOM.april = IDIOM.august = IDIOM.avril = IDIOM.mars = IDIOM.summer = /^(?:en|de|du|mois|fin|debut|mi|pour|avant|apres|depuis|le|in|of|for|since|by|last|this|next|\d+)$/; IDIOM.noel = IDIOM.ramadan = /^(?:a|de|du|pour|avant|apres|depuis|pendant|le|f|had|in|for|before|after|during)$/;
const MODAL = /^(?:i|we|you|it|they|he|she|this|that|there|my|the|sales|be|have)$/, idiom = (c, k) => (!!IDIOM[k] && IDIOM[k].test(c.p || '')) || ((k === 'will' || k === 'may') && MODAL.test(c.q || ''));
/* La phrase entière parle d'une personne : une dette, un message, un numéro. */
/* « ورقية » n'est pas « و » + رقية, ni « فعلي » « ف » + علي, sauf juste à côté de quelqu'un (« سناء ورقية »). */
const WORDY = new Set(['ورقيه', 'فعلي']), WITHK = new Set('كريم كريمه كريمات كامل كامله'.split(' '));
const LISTED = new Set('الزبنا الزباين الزبونات الكليان الكليانات العملا العمال المدينين الموظفين الخدامه الموردين الفورنيسورات السلع السلعه المنتجات المنتوجات الاصناف الاطباق الناس المواد الشركات'.split(' '));
/* Des prénoms courants, rarement un simple mot : cachés d'office, sauf dans leurs tournures (« عيد سعيد », « بأسماء الزبناء », « نقط الوفاء »). k : le
 * mot tel qu'écrit. */
const PHRASES = {
  اسما: (c) => LISTED.has(c.q), وفا: (c, k) => /^[وبل]?ال|^لل/.test(k) || c.p === 'برنامج',
  امين: (c) => /^(?:الصندوق|المال|المخزن|المستودع)$/.test(c.q || ''), سعيد: (c) => /^(?:عيد|عيدكم|عام|نهار|يوم|رمضان|حظ|عمر)$/.test(c.p || ''), سعيده: (c) => /^(?:سنه|ايام|ليله|عطله|مناسبه)$/.test(c.p || ''),
  عزيز: (c) => /^(?:علينا|عليا)$/.test(c.q || ''), عزيزه: (c) => /^(?:علينا|عليا)$/.test(c.q || ''),
};
const BY = new Set('فاتوره الفاتوره حساب ملف كريدي طلب طلبيه كوموند خلص خلصات شرا شرات باع باعت خدم خدمات صرف صرفات جا جات دفع دفعت اشترى اشترت'.split(' ')), LATIN = /^[a-z0-9]*[a-z][a-z0-9]+$/;
const PERSON = / (?:كيسالني|كتسالني|كيسالنا|كتسالنا|كيسال|كتسال|كنسالو|كنسالها|ميساج|رساله|نمره|نمرت\S*|رقم|تيليفون) /;
Object.assign(IDIOM, { نور: /^(?:عبايه|عبايا|عبايات|روب|قفطان|كسوه|فستان|حجاب|فولار)$/, امل: /^(?:عندي|عندنا|كاين|كاع|علي)$/, مني: /^(?:هادي|هادشي|هادو|طلبو|بغا|بغاو|قريب)$/, لينا: /^(?:ك?ي?ت?بقا|بقات|باقي|باقا|دخل|دخلات|كيدخل|خاص|كاين|كاينه|جاب|عطا|عطات|قال|قالت|صيفط|خرج|طلع|وصل|وصلات)$/, علي: /^(?:شحال|اش|شنو|كاين|كاينه|دازت|داز|كانت|كان|خاص|واجب)$/, هادي: /^(?:واش|و|شنو|علاش|شحال|هاد|من|ف|بحال)?$/, كامل: /^(?:الشهر|شهر|النهار|نهار|اليوم|العام|السيمانه|الاسبوع|المبلغ|هادشي)$/, زيد: /^(?:و|عافاك)?$/, رمضان: /^(?:ف|في|هاد|شهر|قبل|بعد)$/, عيد: /^(?:ف|في|هاد|قبل|بعد)$/, جمعه: /^(?:نهار|يوم|كل)$/ });

/* Qui une recherche nomme d'après les ventes : un vendeur sans fiche d'équipe n'est dans aucun carnet. */
const named = (v, out = []) => { if (Array.isArray(v)) v.forEach((x) => named(x, out)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k === 'seller' || k === 'person') out.push(x); else if (Array.isArray(x) && (k === 'by_person' || (k === 'rows' && v.split === 'seller'))) x.forEach((r) => out.push(r && r.name)); named(x, out); } return out; };

export function makeMask({ clients = [], team = [] } = {}) {
  const code = new Map(), real = new Map(), count = { C: 0, E: 0, T: 0 };
  /* Un carnet peut avoir vingt mille noms : rangés par nom entier et par mot. first : les prénoms ; mate : ceux de l'équipe ; met : ceux des gens dont on parle déjà. */
  const whole = new Map(), word = new Map(), first = new Set(), mate = new Set(), met = new Set();
  const call = (W) => W.find((w) => w.length > 1 && !/^(?:rien|titre)$/.test(sort(w))) || W.find((w) => sort(w) === 'titre') || W[0];
  const token = (name, kind) => { const k = flat(name) || name; if (!code.has(k)) { const t = `[${kind}${++count[kind]}]`; code.set(k, t); real.set(t, name); met.add(call(k.split(' '))); } return code.get(k); };
  const learn = (list, kind) => { for (const n of list) { const name = String(n || '').trim(), k = flat(name); if (k.length < 2) continue; if (!whole.has(k)) whole.set(k, [name, kind]); const W = k.split(' '), c = call(W); first.add(c); if (kind === 'E') mate.add(c); for (const w of W) if (w.length > 1) (word.get(w) || word.set(w, new Map()).get(w)).set(k, [name, kind]); } };
  learn(team, 'E'); learn(clients, 'C');

  /* Les noms entiers au milieu d'une phrase, le plus long d'abord ; un chiffre collé (« Karim Lahlou2 ») ne les cache pas. */
  const apart = (f) => f.replace(/(\p{L})(?=\p{N})|(\p{N})(?=\p{L})/gu, '$1$2 ');
  const wholes = (s) => {
    const f = flat(s), T = ` ${f} | ${apart(f)} `, hit = new Map(); if (f.length > 4) for (const w of new Set(T.split(/[ |]+/))) for (const [k, v] of word.get(w) || []) if (k.includes(' ') && T.includes(` ${k} `)) hit.set(k, v);
    for (const [k, [name, kind]] of [...hit].sort((x, y) => y[0].length - x[0].length)) { const n = name.split(/\s+/), side = (c) => (/\p{N}/u.test(c) ? L : '\\p{L}\\p{M}'); s = s.replace(new RegExp(`(?<![${side(name[0])}])${k.split(' ').length === n.length ? n.map(esc).join('\\s+') : esc(name)}(?![${side(name[name.length - 1])}])`, 'giu'), token(name, kind)); } return s;
  };
  /* « كريم » pour Karim Lahlou, « salma » pour سلمى : le même nom dans l'autre écriture, reconnu à ses consonnes. Un nom de deux consonnes
   * (Imane, Saïd) ressemble à trop de mots : on ne le cherche que dans l'équipe et parmi les gens dont on parle déjà. */
  let heard = null; const mates = new Set(team.flatMap((n) => flat(n).split(' ')).filter((w) => w.length > 2));
  const other = (k, beside = false) => {
    const ar = ARABIC.test(k), forms = [...new Set([k, strip(k)])], out = new Map(), add = (n) => { for (const [a, b] of word.get(n) || []) out.set(a, b); };
    if (!heard) { heard = new Map(); for (const n of word.keys()) { const b = skeleton(n), id = (ARABIC.test(n) ? 'a' : 'l') + b; if (b.length > 2) (heard.get(id) || heard.set(id, []).get(id)).push(n); if (given(n)) { const g = (ARABIC.test(n) ? 'a' : 'l') + given(n); (heard.get(g) || heard.set(g, []).get(g)).push(n); } } }
    for (const f of forms) { const b = skeleton(f); if (b.length > 2) (heard.get((ar ? 'l' : 'a') + b) || []).forEach(add); if (given(f) && (f === k || !WORDY.has(k) && !WITHK.has(k)) && (beside || !vague(f))) (heard.get((ar ? 'l' : 'a') + given(f)) || []).forEach(add); }
    if (!out.size && (beside || !forms.some((f) => vague(f)))) for (const n of [...mates, ...[...code.keys()].flatMap((x) => x.split(' '))]) if (n.length > 2 && ARABIC.test(n) !== ar && forms.some((f) => f.length > 2 && sounds(f, n))) add(n); return out;
  };
  /* Le nom que porte ce mot, sa petite lettre collée ôtée (« لغيثة », « وطه », « ليونس ») : un nom de la table, ou un mot du carnet. Un mot entier qui
   * sonne déjà comme quelqu'un (« كريمة ») passe devant. */
  const nameIn = (k) => {
    if (given(k)) return k; if (!ARABIC.test(k)) return [strip(k), /^[ld]/.test(k) ? k.slice(1) : k].find((x) => x !== k && x.length > 2 && given(x)) || ''; if (!/^[وفبلدك]/.test(k)) { const b = /^ال/.test(k) ? strip(k) : k; return b !== k && word.has(b) && given(b) ? b : ''; }
    if (WITHK.has(k)) return ''; const b = [strip(k), k.slice(1)].find((x) => x !== k && x.length > 1 && (given(x) || word.has(x) && sort(x) === 'autre')); if (!b) return ''; other(k); const y = skeleton(k); return y.length > 2 && heard.has('l' + y) ? '' : b;
  };
  /* Tous ceux du carnet qui portent ce nom, dans les deux écritures et toutes ses orthographes (« rhita » et Ghita, « raja » et رجاء). */
  const kin = (v) => { const out = new Map([...other(v, true), ...(word.get(v) || [])]); if (given(v)) for (const g of ['a', 'l']) for (const n of heard.get(g + given(v)) || []) for (const [a, b] of word.get(n) || []) out.set(a, b); return out; };
  /* Le mot d'à côté est-il quelqu'un : un code déjà posé, ou un nom du carnet ? */
  const who = (x) => !!x && (/^[ce]\d+$/.test(x) || (/^(?:autre|prenom)$/.test(sort(x)) || !!given(x)) && kin(x).size > 0 || /^و./.test(x) && who(x.slice(1)));
  /* Un prénom ou un nom seul : « Bonjour karim », « imane travaille demain ? ». typed : ce que le patron a tapé, où « lina » peut vouloir dire « à nous ». */
  const lone = (s, typed) => s.replace(WORD, (w, i, all) => {
    /* « لghita » : la petite lettre arabe collée à un nom latin. */
    const glued = typed && (/^([وفبلد]{1,2})([a-z]{3,})$/i.exec(w) || /^([ldfbw])([\u0621-\u065f\u0670\u0671]{2,})$/i.exec(w)); if (glued) return glued[1] + lone(glued[2], typed);
    if (w[0] === '[') return w; const k = flat(w), as = PLAIN.has(w) ? 'rien' : sort(k); if (as === 'rien') return w; let own = word.get(k); const exact = (kind) => token(w[0].toUpperCase() + w.slice(1), kind);
    /* « عمر », « نور », « رضا » : un prénom et un mot de tous les jours. L'équipe et ceux dont on parle déjà : caché, sauf tournure. Un client : caché
     * si la phrase parle de quelqu'un. Dans le doute sur l'équipe, on cache : un nom parti en clair ne revient pas. */
    const v = typed && !own ? nameIn(k) : ''; if (v) {
      const ar = ARABIC.test(v), kind = sort(v), c = around(all, i, w.length), soft = ar ? (WORDY.has(k) || (PHRASES[v] ? PHRASES[v](c, k) && !someone(c, v, true) && !BESIDE.has(c.q) : vague(v))) : !/^(?:autre|prenom)$/.test(kind), P = [...kin(v).values()], ours = P.filter(([n, t]) => t === 'E' || code.has(flat(n)));
      if (P.length && (!WORDY.has(k) || c.alone || who(c.p) || !/^ل/.test(c.q || '') && who(c.q) || someone(c, v, true))) {
        if (soft && !WORDY.has(k) && PHRASES[v]) return w;
        const spoken = v !== k && /^[lدلd]/.test(k) || someone(c, v, soft && !ar && kind !== 'double') || BY.has(c.p) || PERSON.test(` ${flat(all)} `) || (ar && (LATIN.test(c.p || '') || LATIN.test(c.q || '')));
        if (soft && !WORDY.has(k) && !spoken && !(ours.length && (ar || kind === 'double') && !idiom(c, v))) return w;
        /* Une seule personne, écrite pareil ou dans l'autre écriture : c'est elle. Une autre orthographe : le mot est caché tel quel, sans décider qui c'est. */
        const L = ours.length ? ours : P, N = flat(L[0][0]).split(' '), her = L.length === 1 && (N.includes(v) || !N.some((n) => ARABIC.test(n) === ar)); return w.slice(0, k.length - v.length) + (her ? token(L[0][0], L[0][1]) : token(v[0].toUpperCase() + v.slice(1), L[0][1]));
      }
    }
    if (as !== 'autre') {
      const us = mate.has(k), c = own && (first.has(k) || as === 'titre') ? around(all, i, w.length) : null; if (!c) return w; const yes = exact.bind(null, [...own.values()][0][1]);
      if (as === 'prenom') return yes(); if (as === 'titre') return !typed || someone(c, k) ? yes() : w;
      /* L'équipe : caché, sauf tournure. Un client : caché si la phrase parle de quelqu'un ou s'il est déjà dans la conversation. */
      if (as === 'double') return !typed || met.has(k) || someone(c, k) || PERSON.test(` ${flat(all)} `) || BY.has(c.p) || (us && !idiom(c, k)) ? yes() : w;
      if (as === 'grammaire') return us && (!typed || someone(c, k)) ? yes() : w;
      return us || met.has(k) || someone(c, k, true) || (whole.has(k) && (!typed || !/^\p{Ll}/u.test(w) || someone(c, k))) ? yes() : w;
    }
    /* « Karim2 », « 2karim » : le nom est dans les lettres. */
    if (!own && /\p{N}/u.test(k) && /\p{L}/u.test(k)) return w.replace(/[\p{L}\p{M}]{3,}/gu, (part) => (word.has(flat(part)) ? lone(part, typed) : part));
    /* « ولينا ؟ », « ميساج لعلي » : le petit mot collé devant. */
    const bare = typed && !own ? strip(k) : k, two = bare !== k && first.has(bare) && sort(bare); if ((two === 'double' || two === 'prenom') && (two === 'prenom' || /^[lدلd]/.test(k) || met.has(bare) || someone(around(all, i, w.length), bare))) return w.slice(0, k.length - bare.length) + token(bare, [...word.get(bare).values()][0][1]);
    if (!own && typed && sort(strip(k)) === 'autre') own = other(k); if (!own || !own.size) return w; const people = [...own.values()];
    /* Trois Karim au carnet : si l'un d'eux est déjà dans la conversation, c'est de lui qu'on parle. */
    if (typed) { const known = people.length === 1 ? people : people.filter(([n]) => code.has(flat(n))); if (known.length === 1) return token(known[0][0], known[0][1]); }
    return exact(people[0][1]);
  });
  /* « زينب الإدريسي », « Berrada Mehdi » : deux mots à la suite pour une seule personne du carnet, un seul code. Deux codes en faisaient deux clients. */
  const near = (k) => { const own = word.get(k); return own && own.size ? own : other(k, true); }, bears = (name, k, not) => flat(name).split(' ').some((n) => n !== not && n.length > 1 && (n === k || strip(k) === n || (ARABIC.test(n) !== ARABIC.test(k) && [k, strip(k)].some((f) => f.length > 2 && (sounds(f, n) || given(f) && given(f) === given(n))))));
  const pair = (x, y) => {
    if ([x, y].some((k) => k.length < 3 || sort(k) === 'rien' || sort(strip(k)) === 'rien')) return null; const A = near(x), B = near(y), hit = new Map();
    for (const [k, v] of A) if (k.split(' ').some((n) => bears(n, x) && bears(v[0], y, n))) hit.set(k, v); if (!hit.size) for (const [k, v] of B) if (k.split(' ').some((n) => bears(n, y) && bears(v[0], x, n))) hit.set(k, v);
    return hit.size === 1 ? [...hit.values()][0] : null;
  };
  const twos = (s) => { const T = [...s.matchAll(WORD)]; let out = '', at = 0; for (let i = 0; i + 1 < T.length; i++) { const p = T[i], q = T[i + 1], e = p.index + p[0].length; if (p[0][0] === '[' || q[0][0] === '[' || !/^\s+$/.test(s.slice(e, q.index))) continue; const w = pair(flat(p[0]), flat(q[0])); if (!w) continue; const and = /^وو/.test(p[0]) || /^و./.test(p[0]) && !flat(w[0]).split(' ').some((n) => /^(?:w|ou|v|و)/.test(n)); out += s.slice(at, p.index) + (and ? 'و' : '') + token(w[0], w[1]); at = q.index + q[0].length; i++; } return out + s.slice(at); };
  /* Ce que le patron a tapé : la question, une note, le réglage d'une recherche. */
  const abd = (s) => s.replace(/(?<![\u0621-\u064a])([وبل]?)(عبد)\s+(ال[\u0621-\u064a]{2,})/g, (t, g, x, y) => { const k = servant(x, flat(y)); return k && near(k).size ? g + k : t; });
  const question = (text) => lone(twos(abd(wholes(String(text || '').replace(PHONE, (p) => { const t = `[T${++count.T}]`; real.set(t, p); return t; })))), true);
  /* Les faits d'une recherche et les réponses déjà écrites : un nom exact, un nom dans une phrase, un prénom. */
  const line = (s) => { const k = flat(s), w = whole.get(k); return w && !/^\d{1,4}$/.test(k) ? token(w[0], w[1]) : lone(wholes(s.replace(PHONE, '[number hidden]')), false); };
  const isName = (k) => /^\p{Lu}|[\u0600-\u06ff]/u.test(k) || (whole.has(flat(k)) && (k.includes(' ') || /^(?:autre|prenom|double)$/.test(sort(flat(k)))));
  const deep = (v) => (typeof v === 'string' ? line(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [isName(k) ? line(k) : k, deep(x)])) : v);
  /* Ces noms-là s'apprennent avant que les faits partent, et restent cachés dans la suite de la conversation. */
  const facts = (v) => { const L = named(v).filter((n) => typeof n === 'string' && flat(n).length > 1 && !whole.has(flat(n))); if (L.length) { learn(L, 'E'); heard = null; for (const n of L) for (const w of flat(n).split(' ')) if (w.length > 2) mates.add(w); } return deep(v); };
  /* Les réglages d'une recherche, tels que le modèle les verra. spec : { clé: { e: [valeurs fixes] } } ; une date ou une valeur fixe n'est pas un nom. */
  const typed = (v) => (typeof v === 'string' ? question(v) : Array.isArray(v) ? v.map(typed) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typed(x)])) : v);
  const args = (a, spec = {}) => Object.fromEntries(Object.entries(a || {}).map(([k, v]) => [k, (spec[k] && (spec[k].e || (spec[k].of && spec[k].of.enum))) || /^(?:period|compare|date|month)$/.test(k) ? v : typed(v)]));
  /* Le chemin du retour, sur du texte et sur les réglages d'une recherche. Un code inventé ne montre rien d'étrange. */
  /* Le modèle perd parfois les crochets en rangeant un code (« person: E1 ») : sans eux aussi, un code donné ici redevient son nom. */
  const clad = (s) => s.replace(/(?<![\p{L}\p{N}[])([CET])(\d+)(?![\p{L}\p{N}\]])/gu, (t, k, n) => (real.has(`[${k}${n}]`) ? `[${k}${n}]` : t));
  const show = (s) => clad(String(s)).replace(/(\b[Dd]e|\b[Qq]ue) (?=\[([CE])\s?(\d+)\])/g, (t, w, k, n) => (/^[aeiouàâéèêëîïôûAEIOUÀÂÉÈÊËÎÏÔÛ]/.test(real.get(`[${k}${n}]`) || '') ? w.slice(0, -1) + '’' : t)).replace(/\[([CET])\s?(\d+)\]/g, (t, k, n) => real.get(`[${k}${n}]`) || '');
  const back = (v) => (typeof v === 'string' ? show(v) : Array.isArray(v) ? v.map(back) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, back(x)])) : v);
  return { question, facts, args, show, back, size: () => code.size };
}
