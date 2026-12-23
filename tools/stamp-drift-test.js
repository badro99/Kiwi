#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · un asset modifié sans son estampille est une régression, pas un détail.
 *
 * `pwa-shell-test.js` vérifie déjà que les copies d'une MÊME estampille
 * s'accordent entre le shell et kiwi-sw.js. Il ne peut pas voir le bug le plus
 * fréquent du dépôt : avoir édité assets/foo.js et n'avoir bumpé nulle part.
 * Rien ne diverge alors — tout est cohérent, sur l'ANCIENNE URL. La page rend
 * 200, la console reste vide, et le navigateur qui revient exécute l'ancien
 * fichier au premier chargement après le déploiement (kiwi-sw.js sert en
 * stale-while-revalidate). Le correctif « ne marche pas », sans une erreur.
 *
 * D'où ce garde : `tools/asset-stamps.json` retient, pour chaque asset
 * estampillé, l'estampille ET le sha du contenu au moment où elle a été posée.
 * Le contenu bouge ⇒ l'estampille doit avoir bougé ⇒ le manifeste doit avoir
 * été re-scellé. Une seule commande fait les trois :
 *
 *     node tools/bump-stamp.js assets/foo.js
 * ─────────────────────────────────────────────────────────────────────────── */
'use strict';

const S = require('./stamps');
const { execFileSync } = require('child_process');

let passed = 0;
const failed = [];
const ok = (label, condition) => condition ? passed++ : failed.push(label);

const manifest = S.readManifest();
const scanned = S.scan();
const names = Object.keys(manifest);

/* Le hook pre-commit fournit le manifeste de HEAD. Sans cette comparaison,
   quelqu'un peut "reparer" une derive avec --sync (ou en editant le JSON) :
   le nouveau hash est alors coherent avec le fichier, mais l'URL publique n'a
   pas bouge et les navigateurs gardent l'ancienne copie. */
const baselinePath = process.env.KIWI_STAMP_BASELINE;
let baseline = null;
if (baselinePath) {
  try { baseline = JSON.parse(require('fs').readFileSync(baselinePath, 'utf8')); }
  catch (_) { baseline = null; }
}
/* `check.js` is also a release gate and may run from a checkout where the
   local pre-commit hook was never installed (notably a fresh worktree). Use
   HEAD as the default baseline there, so re-sealing the manifest without a
   public URL bump cannot turn the full gate green. The hook still supplies an
   explicit index-safe baseline when it runs. */
if (!baseline && !baselinePath) {
  try {
    baseline = JSON.parse(execFileSync('git', ['show', `HEAD:${S.MANIFEST}`], {
      cwd: S.ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }));
  } catch (_) { baseline = null; }
}

ok('le manifeste des estampilles existe et n’est pas vide', names.length > 0);
if (!names.length) {
  console.error('  ✗ tools/asset-stamps.json est absent ou vide — `node tools/bump-stamp.js --sync`');
  process.exit(1);
}

/* 1 · le contenu a-t-il bougé sans que l'URL bouge ? */
for (const asset of names) {
  if (!S.exists(asset)) {
    failed.push(`${asset} est au manifeste mais absent du dépôt — \`node tools/bump-stamp.js --sync\``);
    continue;
  }
  const now = S.sha(asset);
  const was = manifest[asset];
  if (now === was.sha) { passed++; continue; }

  const entry = scanned.get(asset);
  const stamps = entry ? [...entry.stamps] : [];
  const moved = stamps.length && !stamps.includes(was.v);
  if (moved) {
    failed.push(`${asset} a été bumpé (?v=${was.v} → ?v=${stamps.join('/')}) mais tools/asset-stamps.json n’a pas été re-scellé — \`node tools/bump-stamp.js --sync\``);
  } else {
    failed.push(`${asset} a changé de contenu en gardant ?v=${was.v} — le navigateur qui revient exécutera l’ancien fichier · \`node tools/bump-stamp.js ${asset}\``);
  }
}

/* 1b · un manifeste re-scelle ne doit jamais masquer un changement de contenu
   qui garde la meme estampille entre HEAD et l'index. */
if (baseline) {
  for (const [asset, now] of Object.entries(manifest)) {
    const before = baseline[asset];
    if (!before || before.sha === now.sha) continue;
    ok(`${asset} a change de contenu et d'estampille depuis HEAD`, before.v !== now.v);
    if (before.v === now.v) {
      failed[failed.length - 1] = `${asset} a change de contenu mais le manifeste a ete re-scelle en gardant ?v=${now.v} — les navigateurs executeront l'ancienne copie · \`node tools/bump-stamp.js ${asset}\``;
    }
  }
}

/* 2 · les copies d'une même estampille s'accordent-elles ?
   Redondant avec pwa-shell-test pour les entrées SHELL, mais celui-ci couvre
   aussi les assets estampillés dans un shell sans être pré-cachés. */
for (const [asset, entry] of scanned) {
  const stamps = [...entry.stamps];
  ok(`${asset} porte la même estampille partout`,
    stamps.length === 1 ||
    /* un rev de verticale POS peut légitimement différer du .css jumeau
       seulement si l'un des deux n'est pas estampillé ailleurs */
    stamps.length === 0);
  if (stamps.length > 1) {
    const sites = entry.sites.map((s) => `${s.file}:?v=${s.stamp}`).join(' · ');
    failed[failed.length - 1] = `${asset} porte des estampilles différentes selon le fichier — ${sites}`;
  }
}

/* 3 · un asset estampillé absent du manifeste = un trou dans la garde */
for (const asset of scanned.keys()) {
  if (!S.exists(asset)) continue;
  ok(`${asset} est couvert par le manifeste`, Object.prototype.hasOwnProperty.call(manifest, asset));
}

/* 4 · un import() du paquet de l'app serveur sans estampille : le module est
   chargé à la demande, le cache le sert sous l'URL nue, et un contenu changé
   ne serait vu par aucune des règles ci-dessus (il n'a pas de site). */
for (const imp of S.serveurImports()) {
  ok(`${imp.file} importe ${imp.written} avec une estampille`, !!imp.stamp);
  if (!imp.stamp) {
    failed[failed.length - 1] = `${imp.file} importe '${imp.written}' sans ?v= — un changement de ${imp.asset} ne serait jamais vu · \`node tools/bump-stamp.js --precache ${imp.asset}\``;
  }
}

/* 5 · même règle pour les modules de l'hôtel : un import local nu d'une
   section de la réception (ou d'un .mjs, ou du paquet assets/hotel.js) est
   servi depuis le cache sous l'URL nue. Le 29 nov. 2026, views.js?v=13
   appelait departure() d'un checkout-proof.mjs périmé : le départ et le
   no-show cassés jusqu'au rechargement de l'onglet. */
for (const imp of S.hotelImports()) {
  ok(`${imp.file} importe ${imp.written} avec une estampille`, !!imp.stamp);
  if (!imp.stamp) {
    failed[failed.length - 1] = `${imp.file} importe '${imp.written}' sans ?v= — un changement de ${imp.asset} ne serait jamais vu · \`node tools/bump-stamp.js --precache ${imp.asset}\``;
  }
}

/* 6 · un numéro écrit à la main dans un script (import relatif, src posé au
   moment du besoin) dit la version scellée. En retard, l'appareil garde
   l'ancien fichier, ou charge le même sous deux adresses. */
for (const w of S.writtenStamps()) {
  const sealed = manifest[w.asset];
  if (!sealed) continue;
  ok(`${w.file} nomme ${w.asset} dans sa version scellée`, String(sealed.v) === w.stamp);
  if (String(sealed.v) !== w.stamp) failed[failed.length - 1] = `${w.file} nomme ${w.asset}?v=${w.stamp}, scellé en ?v=${sealed.v} — corriger le numéro, puis \`node tools/bump-stamp.js ${w.file}\``;
}

if (failed.length) {
  failed.forEach((l) => console.error('  ✗ ' + l));
  process.exit(1);
}
console.log(`✓ ${passed} contrôles d’estampille verts (${names.length} assets scellés)`);
