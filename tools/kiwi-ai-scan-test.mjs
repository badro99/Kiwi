/* Kiwi AI · la photo d'une facture, dans un vrai navigateur : du bouton appareil photo à la dépense enregistrée, et retour.
 *
 *   node tools/kiwi-ai-scan-test.mjs [morceau du nom]
 *
 * Les vraies routes (lire, enregistrer, garder la photo) sur une base en mémoire ; seul le modèle est faux : il rend ce que le
 * vrai a répondu pour les factures d'essai (bills-seen.json). Ce qui compte : rien ne part sans permission, rien n'est
 * enregistré avant le bouton, la photo suit la dépense, et une panne laisse toujours une façon de finir. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { openPreview } from './kiwi-ai/preview.mjs';

/* Une image d'essai : le modèle est faux, elle n'a rien à montrer. */
function png(w, h, tint) {
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const o = y * (w * 3 + 1) + 1 + i * 3, on = i > w * 0.12 && i < w * 0.88 && y > h * 0.08 && y < h * 0.92; raw[o] = on ? 250 : tint; raw[o + 1] = on ? 248 : 90; raw[o + 2] = on ? 240 : 60; }
  const part = (t, d) => { const b = Buffer.concat([Buffer.from(t, 'latin1'), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([n, b, c]); }, head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlib.deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-scan-')), file = (name, data) => { const f = path.join(dir, name); fs.writeFileSync(f, data); return f; };
const A = file('a.png', png(600, 800, 130)), B = file('b.png', png(600, 800, 90)), WIDE = file('c.png', png(800, 600, 110)), JUNK = file('notes.txt', 'pas une image'), BROKEN = file('cassee.jpg', 'pas une image non plus');

const V = await openPreview(), atlas = V.L.shops.atlas.merchant, nap = (ms) => new Promise((r) => setTimeout(r, ms));
const book = () => JSON.parse(V.L.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'expenses'").get(atlas).data).list, mine = () => book().filter((e) => /^kai_/.test(e.id)), live = () => mine().filter((e) => !e.deleted), last = () => mine()[mine().length - 1];
const iceOf = (name) => (V.L.db.prepare('SELECT ice FROM suppliers WHERE merchant = ? AND lower(name) = lower(?)').get(atlas, name) || {}).ice;
const kit = (p) => {
  const k = {
    text: () => p.in((root) => (root.querySelector('.talk .it:last-child') || root).innerText.replace(/[\u202f\u00a0]/g, ' ')),
    /* Un vrai doigt : l'élément doit être visible, sous rien, et assez grand. */
    tap: async (label, sel = '.it:last-child button', at = 0) => {
      const e = (await p.evaluateHandle(([l, s, n]) => { const root = document.querySelector('kiwi-ai').shadowRoot, L = [...root.querySelectorAll(s)].filter((x) => x.offsetWidth && (!l || (x.innerText.trim() || x.getAttribute('aria-label') || '').startsWith(l))); return L[n < 0 ? L.length + n : n] || null; }, [label, sel, at])).asElement(); if (!e) throw new Error(`pas de « ${label} » (${sel}) : ${await k.text()}`);
      await e.evaluate((x) => x.scrollIntoView({ block: 'center' })); await nap(60); await e.click();
    },
    put: (i, v) => p.in((root, app, n, t) => { const f = [...root.querySelectorAll('.it:last-child .spend .fld')].filter((x) => x.offsetWidth)[n].querySelector('input,select'); f.value = t; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('blur')); }, i, v),
    fields: () => p.in((root) => [...root.querySelectorAll('.it:last-child .spend .fld')].filter((x) => x.offsetWidth).map((x) => x.querySelector('span').firstChild.textContent)),
    until: async (re, ms = 9000) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = await k.text(); if (re.test(t)) return t; await nap(60); } throw new Error(`« ${re} » n'arrive pas. À l'écran : ${t.slice(0, 500)}`); }, clean: () => assert.deepEqual(p.errors, []),
  }; return k;
};
let n = 0, bad = 0; const jobs = [], test = (name, fn) => jobs.push([name, fn]), only = process.argv[2];

test('une facture : rien avant le bouton, puis la dépense, son ICE et sa photo ; annuler reprend tout', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p), was = mine().length, pics = V.MEDIA.all.size; V.reads.push('boissons'); await p.photo(A); const t = await k.text(); assert.match(t, /Facture de Sahel Boissons SARL : 1 902 MAD/); assert.match(t, /317 MAD de TVA à récupérer/); assert.match(t, /22 décembre · Boissons · Virement/); assert.equal(mine().length, was); assert.equal(V.MEDIA.all.size, pics);
  await k.tap('Enregistrer la dépense'); await k.until(/Enregistrée/); await k.until(/La photo est gardée/); const e = last(); assert.deepEqual([e.amountCents, e.vatCents, e.date, e.supplier, e.category, e.method, e.source], [190200, 31700, '2026-12-22', 'Sahel Boissons SARL', 'drinks', 'transfer', 'scan']); assert.match(e.note, /^Facture n° FA-2026-1187/); assert.equal(iceOf('Sahel Boissons SARL'), '002514789000018');
  assert.equal(V.MEDIA.all.size, pics + 1); const key = `private/expenses/${atlas}/${e.id}.jpg`; assert.equal(last().receiptKey, key); assert.deepEqual([...V.MEDIA.all.get(key).v.subarray(0, 3)], [255, 216, 255]);
  await k.tap('Annuler'); await k.until(/Tout est comme avant/); assert.equal(last().deleted, true); assert.equal(V.MEDIA.all.has(key), false, 'la photo part avec la dépense');
  await k.tap('Remettre'); await k.until(/La photo est gardée/); assert.equal(!!last().deleted, false); assert.equal(V.MEDIA.all.has(key), true); await k.tap('Annuler'); await k.until(/Tout est comme avant/); k.clean();
});
test('un doigt trop rapide n’enregistre pas deux fois', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p), was = live().length; V.reads.push('energie'); await p.photo(A); await k.tap('Virement'); await p.in((root) => { const b = [...root.querySelectorAll('.it:last-child .act button')].find((x) => x.innerText.trim().startsWith('Enregistrer')); b.click(); b.click(); b.click(); }); await k.until(/La photo est gardée/); assert.equal(live().length, was + 1); assert.equal(last().amountCents, 272880); assert.equal(last().method, 'transfer'); k.clean();
});
test('la même facture deux fois : Kiwi le dit', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); V.reads.push('energie'); await p.photo(A); assert.match(await k.text(), /déjà dans vos dépenses/); k.clean();
});
test('sans permission, rien ne part ; permise, elle se lit ; la question vaut pour la suite', async () => {
  const p = await V.page(), k = kit(p), asked = V.seen.length; await p.photo(A, false); await k.until(/Kiwi lit vos factures avec une IA/); assert.equal(V.seen.length, asked, 'rien n’est parti');
  const hid = await p.in((root) => { const b = [...root.querySelectorAll('.it:last-child .card button')].pop().getBoundingClientRect(), bar = root.querySelector('.ask').getBoundingClientRect(); return Math.round(b.bottom - bar.top); }); await nap(500); assert.ok(hid < 60, 'les deux choix se voient : ' + hid);
  V.reads.push('boissons', 'boissons'); await k.tap('Autoriser'); await k.until(/1 902 MAD/); assert.equal(V.seen.length, asked + 1); await p.photo(B); assert.match(await k.text(), /1 902 MAD/); assert.equal(V.seen.length, asked + 2); k.clean();
});
test('permise pour les questions seulement : la photo redemande', async () => {
  const p = await V.page({ ai: 'on' }), k = kit(p), asked = V.seen.length; await p.photo(A, false); await k.until(/Kiwi lit vos factures/); assert.equal(V.seen.length, asked); k.clean();
});
test('refusée : la photo sert quand même, à remplir soi-même', async () => {
  const p = await V.page(), k = kit(p), asked = V.seen.length, was = live().length; await p.photo(A, false); await k.until(/Rester en mode privé/); await k.tap('Rester en mode privé'); await k.until(/mode privé est activé/); assert.equal(V.seen.length, asked, 'rien n’est parti');
  assert.deepEqual(await k.fields(), ['Total (MAD)', 'Payé à', 'Date', 'Type', 'Payé en', 'TVA comprise', 'N° de facture ou note']); assert.match(await k.text(), /Il manque le montant/); await k.put(0, '1 250,50'); await k.put(1, 'Quincaillerie du Port'); await k.put(4, 'cash'); await k.tap('Enregistrer la dépense'); await k.until(/La photo est gardée/); assert.equal(live().length, was + 1); assert.deepEqual([last().amountCents, last().supplier, last().method, last().source], [125050, 'Quincaillerie du Port', 'cash', 'scan']); k.clean();
});
test('la photo ne part pas : la dépense reste, et « Réessayer » suffit', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); V.reads.push('loyer'); await p.photo(A); V.till.photo = 'refuse'; await k.tap('Enregistrer la dépense'); await k.until(/La photo n’est pas partie/); assert.equal(!!last().deleted, false); assert.equal(last().receiptKey || null, null); V.till.photo = ''; await k.tap('Réessayer'); await k.until(/La photo est gardée/); assert.match(String(last().receiptKey), /\.jpg$/); p.errors = p.errors.filter((e) => !/503/.test(e)); k.clean();
});
test('l’IA est occupée, puis à sa limite, puis en panne : il reste toujours une façon de finir', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); V.reads.push({ status: 429 }, { status: 429 }, { status: 429 }, { status: 429 }); await p.photo(A); const t = await k.text(); assert.match(t, /Réessayer/); assert.match(t, /Saisir à la main/); V.reads.length = 0; V.reads.push('boissons'); await k.tap('Réessayer'); await k.until(/1 902 MAD/);
  V.reads.push({ status: 500 }, { status: 500 }, { status: 500 }, { status: 500 }); await p.photo(B); assert.match(await k.text(), /Saisir à la main/); V.reads.length = 0; await k.tap('Saisir à la main'); await k.until(/Il manque le montant/); p.errors = p.errors.filter((e) => !/50[23]/.test(e)); k.clean();
});
test('illisible, menu, devis, avoir : une phrase, et rien à enregistrer', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p), was = mine().length; V.reads.push('je ne vois rien', 'je ne vois rien'); await p.photo(A); assert.match(await k.text(), /Je n’arrive pas à lire cette photo/); V.reads.length = 0;
  V.reads.push('carte'); await p.photo(A); assert.match(await k.text(), /Je ne vois pas de facture/); V.reads.push('devis'); await p.photo(A); assert.match(await k.text(), /C’est un devis de Peinture Moderne/i); V.reads.push('avoir'); await p.photo(A); const t = await k.text(); assert.match(t, /avoir de Sahel Boissons SARL : 331,20 MAD/); assert.match(t, /55,20 MAD/); assert.equal(await p.in((root) => root.querySelectorAll('.it:last-child .card').length), 0); assert.equal(mine().length, was); p.errors = p.errors.filter((e) => !/422/.test(e)); k.clean();
});
test('de travers : la photo est redressée et relue', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p), asked = V.seen.length; V.reads.push('cote', 'boissons'); await p.photo(WIDE); assert.equal(V.seen.length, asked + 2); const size = (i) => { const b = Buffer.from(V.seen[i].p.messages[1].content[1].image_url.url.split(',')[1], 'base64'); for (let o = 2; o < b.length;) { if (b[o] !== 255) return null; const m = b[o + 1], L = b.readUInt16BE(o + 2); if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(o + 7), b.readUInt16BE(o + 5)]; o += 2 + L; } return null; };
  const [w1, h1] = size(asked), [w2, h2] = size(asked + 1); assert.ok(w1 > h1 && w2 < h2, 'tournée d’un quart'); assert.match(await k.text(), /1 902 MAD/); const s = await p.in((root) => { const i = root.querySelector('.it:last-child .shots img') || root.querySelector('.shots img'); return [i.naturalWidth, i.naturalHeight]; }); assert.ok(s[0] < s[1], 'la bulle montre la photo droite'); k.clean();
});
test('trois papiers sur une photo : trois lignes, un seul bouton, et chacune s’ouvre', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p), was = live().length; V.reads.push('trois'); await p.photo(A); const t = await k.text(); assert.match(t, /3 papiers/); assert.match(t, /2 383,17 MAD/); assert.equal(await p.in((root) => root.querySelectorAll('.it:last-child .card.fold').length), 3);
  await k.tap('', '.it:last-child .foldrow', 1); await nap(200); assert.equal(await p.in((root) => root.querySelectorAll('.it:last-child .card.fold').length), 2); assert.match(await k.text(), /Carburant : la TVA ne se récupère pas/); await k.tap('Enregistrer les 3'); await k.until(/Enregistrée[\s\S]*Enregistrée[\s\S]*Enregistrée/); assert.equal(live().length, was + 3); assert.equal(await p.in((root) => root.querySelector('.it:last-child .every').hidden), true); k.clean();
});
test('deux photos : chacune sa fiche, celle à qui il manque quelque chose reste ouverte', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); V.reads.push('marche', 'arabe'); await p.photo([A, B]); const t = await k.text(); assert.match(t, /2 papiers/); assert.deepEqual(await p.in((root) => [...root.querySelectorAll('.it:last-child .card.propose')].map((c) => c.classList.contains('fold'))), [true, false]); assert.match(t, /Comment l’avez-vous payée/); assert.equal(await p.in((root) => root.querySelector('.it:last-child .every').hidden), true, 'une seule est prête'); await k.tap('Espèces', '.it:last-child .ways button'); await nap(150); assert.equal(await p.in((root) => root.querySelector('.it:last-child .every').hidden), false); k.clean();
});
test('la même photo deux fois dans le même envoi : la deuxième le dit', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); V.reads.push('remise', 'remise'); await p.photo([A, B]); assert.match(await k.text(), /déjà/); k.clean();
});
test('corriger : toutes les cases, et la TVA se recompte', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); V.reads.push('timbre'); await p.photo(A); await k.tap('Corriger'); const F = await k.fields(); assert.equal(F.length, 8); assert.equal(F[7], 'ICE du fournisseur'); await k.put(5, '700'); assert.match(await k.text(), /taux/i); await k.put(0, '4 800'); await k.put(5, '5000'); assert.match(await k.text(), /TVA doit être plus petite/); await k.put(5, '800'); await k.put(7, '1234'); assert.match(await k.text(), /15 chiffres/); await k.put(7, '003210456000089'); await k.tap('Enregistrer la dépense'); await k.until(/Enregistrée/); assert.equal(last().amountCents, 480000); k.clean();
});
test('voir la photo en grand, et revenir', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); V.reads.push('boissons'); await p.photo(A); await k.tap('Voir la photo', '.card .shot'); await nap(350); assert.equal(await p.in((root) => !!root.querySelector('.viewer img')), true); await p.keyboard.press('Escape'); await nap(200); assert.equal(await p.in((root) => !!root.querySelector('.viewer')), false); assert.equal(await p.in((root, app) => app.isConnected), true, 'Échap ferme la photo, pas Kiwi AI'); k.clean();
});
test('la conversation rouverte montre la dépense, et sa photo revient du serveur', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); V.reads.push('sombre'); await p.photo(A); const t0 = await k.text(); if (/Comment l’avez/.test(t0)) await k.tap('Espèces'); await k.tap('Enregistrer la dépense'); await k.until(/La photo est gardée/); const q = await V.page({ ai: 'all', box: p.box }), z = kit(q); await q.in((root, app) => app.menu(true)); await q.settle(500); await z.tap('Facture · Froid Technique Atlas', '.rail button, .menu button, nav button'); await q.settle(700); assert.match(await z.text(), /Enregistrée/); await z.tap('Voir la photo', '.card button'); await nap(600); assert.equal(await q.in((root) => !!root.querySelector('.viewer img')), true); z.clean();
});
test('collée ou déposée, une photo se lit pareil', async () => {
  const p = await V.page({ ai: 'all', view: 'desktop' }), k = kit(p), bytes = fs.readFileSync(A).toString('base64'); V.reads.push('boissons'); await p.in((root, app, b) => { const f = new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], 'x.png', { type: 'image/png' }), d = new DataTransfer(); d.items.add(f); root.querySelector('.k').dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, bytes); await k.until(/1 902 MAD/); k.clean();
});
test('un fichier qui n’est pas une photo, une image cassée', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p), asked = V.seen.length; await p.photo(BROKEN); assert.match(await k.text(), /Ce fichier ne s’ouvre pas/); assert.equal(V.seen.length, asked); await p.photo(JUNK); assert.equal(V.seen.length, asked); p.errors = p.errors.filter((e) => !/libheif|Failed to load/.test(e)); k.clean();
});
test('hors ligne : rien ne se perd', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); await p.setOfflineMode(true); await p.photo(A, false); await k.until(/connexion|hors ligne|réseau/i); assert.match(await k.text(), /Saisir à la main/); await p.setOfflineMode(false); V.reads.push('boissons'); await k.tap('Réessayer'); await k.until(/1 902 MAD/); p.errors = p.errors.filter((e) => !/ERR_INTERNET/.test(e)); k.clean();
});
test('arrêter pendant la lecture', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); V.reads.push({ wait: 2500, say: 'boissons' }); await p.photo(A, false); await k.until(/Je lis la facture/); await p.in((root, app) => app.asker.stop()); await nap(300); assert.equal(await p.in((root) => !!root.querySelector('.shot.read, .mark.work')), false); await nap(2600); assert.doesNotMatch(await k.text(), /1 902 MAD/); k.clean();
});
test('la photo d’une boutique ne sort pas de sa boutique', async () => {
  const p = await V.page({ ai: 'all' }), k = kit(p); V.reads.push('boissons'); await p.photo(A); await k.until(/1 902 MAD/); assert.equal(await p.in((root, app) => app.shots.size > 0), true); await p.in((root, app) => app.forget()); assert.equal(await p.in((root, app) => app.shots.size), 0); k.clean();
});
test('en arabe, en anglais', async () => {
  const p = await V.page({ ai: 'all', lang: 'ar' }), k = kit(p); V.reads.push('arabe'); await p.photo(A); const t = await k.text(); assert.match(t, /فاتورة من مخبزة النخيل/); assert.match(t, /كيف أديت ثمنها/); assert.match(t, /فاتورة رقم 88/); k.clean(); assert.match(V.seen[V.seen.length - 1].p.messages[0].content, /en arabe,/);
  const q = await V.page({ ai: 'all', lang: 'en' }), z = kit(q); V.reads.push('ticket'); await q.photo(A); const e = await z.text(); assert.match(e, /Till receipt from/); assert.match(e, /52\.06 MAD of VAT is lost/); z.clean();
});

try { for (const [name, fn] of jobs) { if (only && !name.includes(only)) continue; const t0 = Date.now(); V.reads.length = 0; V.till.photo = ''; try { await fn(); n++; if (only || process.env.KIWI_SAY) console.log('✓', name, Date.now() - t0, 'ms'); } catch (e) { bad++; console.log('✗', name, '\n   ', String(e && e.stack).split('\n').slice(0, 6).join('\n    ').slice(0, 1200)); } } } finally { await V.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
console.log(`${bad ? '✗' : '✓'} kiwi-ai · la photo d'une facture : ${n} parcours sur ${n + bad}`); if (bad) process.exitCode = 1;
