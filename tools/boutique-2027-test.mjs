#!/usr/bin/env node
/* La peau 2027 de la boutique ne change que la peinture.
 *
 * Le propriétaire a posé la contrainte le 2026-10-27, après avoir vu la peau
 * casser des choses au café : « faire une version boutique de la nouvelle peau,
 * sans changer ni enlever de boutons ou de fonctionnalités ». La caisse
 * boutique a sept vues, un ticket, les échanges, les avoirs, les acomptes et
 * l'inventaire — trois mois de corrections de clients vivent dedans.
 *
 * Le cadre 2027 du restaurant (assets/caisse/till-frame.js) masque la barre
 * livrée et ré-expose ses commandes depuis TILL_KIT_MORE, une liste de
 * sélecteurs écrits à la main. Une ligne dont le sélecteur ne correspond plus
 * est retirée SANS ERREUR : c'est comme ça que « envoyer en cuisine » a
 * disparu. On ne fait donc pas ça à la boutique. On repeint le livré, et ce
 * banc tient cette promesse mécaniquement.
 *
 * 1. AUCUN JS. Si un jour quelqu'un ajoute une branche 2027 dans le JS de la
 *    boutique, un bouton peut redevenir injoignable. Le banc l'interdit.
 * 2. TOUT EST PORTÉ. Chaque sélecteur de la feuille commence par le drapeau :
 *    éteint, la boutique est exactement celle qui est livrée.
 * 3. PAS DE COULEUR EN DUR. Uniquement des jetons --k-*, sinon le mode sombre
 *    ment (règle K1 du kit).
 * 4. LE RAIL EST COUVERT. C'est la panne qu'on vient de réparer : le rail livré
 *    est SOMBRE et porte de l'encre blanche en dur. La peau passe le sol au
 *    papier. Toute règle du rail qui garde du blanc devient invisible — c'est
 *    exactement ce qui est arrivé aux pastilles du fond d'ouverture
 *    (.ci-float-chip, blanc sur blanc sur la tablette d'Amira). Le banc relit
 *    pos-boutique.css, retrouve TOUT CE QUI PORTE DU BLANC dans la famille du
 *    rail, et exige que la feuille 2027 reprenne chacune de ces classes. Un
 *    blanc ajouté demain au rail fera rougir ce banc.
 * 5. C'EST CÂBLÉ. La feuille est dans la porte 2027 de kiwi-caisse.html et dans
 *    le précache du service worker, avec la MÊME estampille, sinon la tablette
 *    hors ligne sert une version et le réseau une autre.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import retailSource from './pos-retail-test-source.cjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

let pass = 0;
const fails = [];
const check = (ok, what) => { if (ok) pass++; else fails.push(what); };

const SKIN = 'assets/pos-boutique-2027.css';
const skin = read(SKIN);
const skinCode = strip(skin);
const shipped = strip(read('assets/pos-boutique.css'));

/* ── 1 · la boutique n'ADOPTE PAS le cadre 2027 ───────────────────────────── */
/* C'est l'interdit qui compte. KiwiTillFrame masque la barre livrée et ré-expose
 * ses commandes depuis une liste de sélecteurs écrits à la main qui laisse
 * tomber une ligne SANS ERREUR : c'est comme ça qu'« envoyer en cuisine » a
 * disparu. La boutique a sept vues ; elle garde les siennes.
 * UNE seule chose est permise au JS du métier : ouvrir la feuille de comptage
 * du kit pour le fond d'ouverture, parce que la boutique dessine son propre
 * écran d'ouverture (#bq-clockin) et ne passe donc pas par openService(). Elle
 * n'ajoute aucun bouton et n'en retire aucun — elle remplace un parcours de
 * saisie par celui du restaurant. Le banc la borne. */
const jsFiles = ['assets/pos-boutique.js',
  ...fs.readdirSync(path.join(ROOT, 'assets/pos-boutique')).map((f) => 'assets/pos-boutique/' + f)]
  .filter((p) => p.endsWith('.js'));
check(jsFiles.length >= 4, `le dossier pos-boutique/ est introuvable ou vide (${jsFiles.length} fichier(s))`);
for (const f of jsFiles) {
  const src = read(f);
  for (const needle of ['KiwiTillFrame', 'data-k-till', 'TILL_KIT_MORE']) {
    check(!src.includes(needle),
      `${f} parle de « ${needle} » : la boutique ne doit pas adopter le cadre 2027, elle garde ses sept vues`);
  }
}
/* La seule branche 2027 tolérée, et seulement dans le fichier du métier. */
/* pos-boutique/register.js is the métier file's register day, split out on
   2026-12-09: it is read back in place, so the one flag test is still counted once. */
const bq = retailSource.inlineRegister(read('assets/pos-boutique.js'));
for (const f of jsFiles.filter((x) => x !== 'assets/pos-boutique.js' && x !== 'assets/pos-boutique/register.js')) {
  check(!read(f).includes('data-skin-2027'), `${f} ne doit porter aucune branche 2027`);
}
check((bq.match(/data-skin-2027/g) || []).length === 1,
  'la branche 2027 de la boutique doit tenir en UN test de drapeau (bqKitSkin), pas se répandre dans le métier');
check(/function bqKitSkin\b/.test(bq) && /function bqKitFloat\b/.test(bq),
  'bqKitSkin/bqKitFloat ont disparu : le fond d\'ouverture ne se compte plus sur le kit');
check(/k-cash-count/.test(bq) && /mode', 'open'|mode", "open/.test(bq.replace(/\s/g, '')) || /setAttribute\('mode', 'open'\)/.test(bq),
  'la feuille d\'ouverture doit être <k-cash-count mode="open">, la même que la caisse restaurant');
/* Drapeau éteint, le parcours livré doit rester atteignable : la feuille rend
   false et le bouton retombe sur les pastilles. */
check(/if \(!bqKitSkin\(\)\) return false;/.test(bq),
  'bqKitFloat doit rendre false quand le drapeau est éteint, sinon la boutique livrée perd son fond d\'ouverture');
check(/bqKitFloat\(el,/.test(bq), 'bqKitFloat n\'est pas appelé par le bouton « Ouvrir la caisse »');

/* ── 2 · chaque sélecteur est porté par le drapeau ────────────────────────── */
const GATE = 'html[data-skin-2027="till"]';
/* Découper sur les virgules de PREMIER NIVEAU seulement : `:is(a, b)` est un
   seul sélecteur, et le couper en deux ferait rougir ce banc à tort. */
const topLevelSplit = (list) => {
  const out = []; let depth = 0, cur = '';
  for (const ch of list) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
};
const selectors = skinCode
  .split('}')
  .map((b) => b.split('{')[0].trim())
  .filter(Boolean)
  .flatMap(topLevelSplit)
  .filter((s) => s && !s.startsWith('@'));
check(selectors.length > 40, `trop peu de sélecteurs lus (${selectors.length}) : le découpage du banc est cassé`);
for (const sel of selectors) {
  check(sel.startsWith(GATE), `« ${sel} » ne commence pas par ${GATE} : drapeau éteint, la boutique doit être intacte`);
}

/* ── 3 · pas de couleur en dur ────────────────────────────────────────────── */
const RAW = /(#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\bcolor-mix\()/g;
for (const hit of skinCode.match(RAW) || []) {
  check(false, `couleur en dur « ${hit} » dans ${SKIN} : seuls les jetons --k-* gardent le mode sombre honnête`);
}

/* ── 4 · le rail livré est ÉTEINT, jamais repeint ──────────────────────────
   La leçon de la tablette d'Amira (propriétaire, 2026-10-28). La barre livrée
   est SOMBRE : son logo est la version inverse (kiwi-newlogo-inverse.svg) et
   son enseigne est en #fff. Toute règle 2027 qui la rallume en clair laisse ce
   blanc en place — blanc sur blanc, le logo et le nom du magasin disparaissent
   — et toute règle qui impose une colonne à ses libellés en ligne les fait se
   chevaucher. Les deux défauts étaient sur les captures du propriétaire.
   La caisse restaurant ne l'a jamais fait : elle monte le rail du kit dans une
   boîte NEUVE et éteint l'ancienne barre (till-frame.js › tillKitOn, puis
   kit.css). Ce banc exige la même recette, et refuse le repeint qui a causé
   le défaut — la version précédente de ce fichier EXIGEAIT le repeint, c'est
   dire combien un banc peut garder la mauvaise invariante. */
const RAIL_PAINTED = ['bq-brand', 'bq-venue', 'bq-venue-name', 'bq-venue-sub',
  'bq-nav-it', 'bq-nav-badge', 'bq-rail-foot', 'bq-lock', 'bq-net',
  'bq-net-dot', 'bq-net-label', 'bq-net-queue'];
for (const cls of RAIL_PAINTED) {
  check(!new RegExp('\\.' + cls + '\\b').test(skinCode),
    `.${cls} est repeinte par ${SKIN} : la barre livrée s'éteint, elle ne se repeint pas (son logo inverse et son enseigne #fff resteraient blancs sur fond clair)`);
}
/* Et elle s'éteint vraiment. #bq-nav reste, sans pixels : la délégation de
   clic du métier y vit et le panneau Plus est son enfant. */
for (const need of [
  '#pos-boutique > #bq-kit-rail',
  '#pos-boutique > .bq-rail > :not(#bq-nav)',
  '#pos-boutique #bq-nav > :not(.bq-more)',
]) {
  check(skinCode.includes(need), `${SKIN} ne porte pas « ${need} » : la barre livrée n'est pas éteinte`);
}
/* Le rail visible est le composant du kit, pas une copie faite à la main.
   Il vit dans son propre module depuis la vague 11 ; si ce fichier repart
   ailleurs, ce banc doit le dire tout haut plutôt que de passer au vert sur
   un fichier qui n'existe plus. */
const RAILJS = 'assets/pos-boutique/kit-2027.js';
const railSrc = fs.existsSync(path.join(ROOT, RAILJS)) ? read(RAILJS) : '';
check(railSrc !== '', `${RAILJS} est introuvable : le rail 2027 a changé de fichier, relire ce banc`);
check(/createElement\('k-rail'\)/.test(railSrc),
  `${RAILJS} ne monte pas <k-rail> : le rail doit être le composant du kit, comme au restaurant`);
check(/customElements\.get\('k-rail'\)/.test(railSrc),
  'bqKitRail ne vérifie pas que <k-rail> est défini avant de monter');
check(/k\.rail\.select/.test(railSrc), `${RAILJS} n'écoute pas k.rail.select`);
/* Et il CLIQUE le bouton livré : aucune destination n'est réimplémentée, donc
   aucune ne peut perdre son écouteur en route. */
check(/\bb\.click\(\)/.test(railSrc),
  'le rail ne clique pas le bouton livré : une destination réimplémentée perdrait son écouteur');
/* Les libellés du rail passent par le dictionnaire de la caisse (vague 15) :
   « Plus » et « Moins » ne sont pas écrits en dur. */
check(/tr\('Plus'\)/.test(railSrc) && /tr\('Moins'\)/.test(railSrc),
  `${RAILJS} écrit « Plus » ou « Moins » en dur : les libellés passent par tr()`);
/* Chaque icône du rail existe dans le sprite de la caisse : une icône absente
   dessine un vide, en silence (§21.3, l'URL du sprite est littérale). */
const sprite = read('assets/icons/material/sprite.till.svg');
for (const ic of ['shopping_bag', 'sync_alt', 'inventory_2', 'group', 'more_horiz', 'close']) {
  check(new RegExp('id="' + ic + '"').test(sprite),
    `l'icône « ${ic} » manque à sprite.till.svg : le rail dessinerait un vide`);
}
/* Le tiroir aussi : chaque commande nommée dans BQ_MORE_ICONS doit exister
   au sprite, et Fin de service, Code de pointage et Réimprimer sont reconnus
   sur leurs vrais boutons, sinon ils retombent sur « more_horiz ». */
for (const [, ic] of railSrc.matchAll(/\['[^']+', '([a-z_0-9]+)'\],/g)) {
  check(new RegExp('id="' + ic + '"').test(sprite),
    `l'icône « ${ic} » manque à sprite.till.svg : le tiroir dessinerait un vide`);
}
check(/\['#bq-close-day', 'power_settings_new'\]/.test(railSrc)
  && /\['\.kx-attendance-code', 'key'\]/.test(railSrc)
  && /\['\.kx-reprint', 'receipt'\]/.test(railSrc),
  'Fin de service, Code de pointage ou Réimprimer ne sont plus reconnus : le tiroir dessinerait « ••• »');
/* L'ordre du tiroir (propriétaire, 2026-10-28) : Service puis Cet appareil,
   la fin de service et Verrouiller chacun en dernier de son groupe, et chaque
   rangée garde l'index LIVRÉ de son bouton (sinon elle cliquerait le voisin). */
{
  const rank = (sel) => { const m = railSrc.match(new RegExp("\\['" + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "[^']*', (\\d+)\\]")); return m ? +m[1] : NaN; };
  const r = ['#bq-open-drawer', '.kx-reprint', '.kx-attendance-code', '#bq-close-day', '[data-action="printer-connect"]', '#bq-fs', '.kx-refresh', '#bq-lock'].map(rank);
  check(r.every((n, i) => Number.isFinite(n) && (i === 0 || n > r[i - 1])) && r[3] < 10 && r[4] >= 10,
    `le tiroir n'est plus rangé Service (tiroir, réimpression, pointage, fin de service) puis Cet appareil (imprimantes, plein écran, rafraîchir, verrouiller) : ${r.join(',')}`);
  check(/id: 'act:' \+ i[^\n]*at: bqMoreRank\(el\), i(?: \}|, badge: bqActDot\(el\) \})/.test(railSrc) && /till\.more\.shift/.test(railSrc) && /till\.more\.device/.test(railSrc),
    "le tri du tiroir ne garde plus l'index livré de chaque rangée, ou ses titres ne viennent plus des clés du kit");
}

/* ── 4b · le fond d'ouverture tombe en marche ──────────────────────────────
   La feuille de peau est portée par le SEUL drapeau de page, posé en ligne
   dans kiwi-caisse.html. Si assets/kit/*.js n'arrive pas (réseau, service
   worker), bqKitFloat() rend false et « Ouvrir la caisse » reste éteint — or
   les pastilles livrées, elles, étaient déjà cachées par la feuille. Plus
   aucun chemin pour saisir le fond : caisse morte au démarrage, le pire
   défaut possible sur un comptoir. Les pastilles ne s'effacent donc que
   derrière .bq-float-kit, que gate() pose d'après bqKitSkin() — « le kit est
   LÀ », jamais « la peau est demandée ». */
check(/#bq-clockin\.bq-float-kit .clockin-float/.test(skinCode),
  `${SKIN} cache les pastilles du fond sur le drapeau de page seul : sans le kit, la caisse ne pourrait plus ouvrir`);
check(/classList\.toggle\('bq-float-kit', kit\)/.test(bq),
  "pos-boutique.js ne pose pas .bq-float-kit d'après bqKitSkin() : la feuille ne saurait pas si le kit est vraiment là");

/* ── 5 · câblage et estampilles ───────────────────────────────────────────── */
const html = read('kiwi-caisse.html');
const sw = read('kiwi-sw.js');
const stamps = JSON.parse(read('tools/asset-stamps.json'));
const inHtml = html.match(/assets\/pos-boutique-2027\.css\?v=(\d+)/);
const inSw = sw.match(/\/assets\/pos-boutique-2027\.css\?v=(\d+)/);
check(!!inHtml, 'la feuille n\'est pas écrite par la porte 2027 de kiwi-caisse.html');
check(!!inSw, 'la feuille n\'est pas dans le précache de kiwi-sw.js : la tablette hors ligne perdrait la peau');
if (inHtml && inSw) {
  check(inHtml[1] === inSw[1],
    `estampilles divergentes : ?v=${inHtml[1]} dans la page, ?v=${inSw[1]} dans le service worker`);
  const sealed = stamps[SKIN] && String(stamps[SKIN].v);
  check(sealed === inHtml[1], `le manifeste scelle ?v=${sealed}, la page écrit ?v=${inHtml[1]}`);
}
/* La porte 2027 est le SEUL endroit qui charge la feuille : si elle apparaissait
   dans une balise ordinaire, la boutique livrée la recevrait aussi. */
check((html.match(/pos-boutique-2027\.css/g) || []).length === 1,
  'la feuille est citée plus d\'une fois dans kiwi-caisse.html : une seule porte, celle du drapeau');

for (const f of fails) console.log('  ✗ ' + f);
if (fails.length) { console.log(`\n✗ ${fails.length} échec(s) · ${pass} vert(s)`); process.exit(1); }
console.log(`✓ ${pass} contrôles verts · la boutique n'adopte pas le cadre, son fond d'ouverture se compte sur le kit, et la barre livrée s'éteint au lieu de se repeindre`);
