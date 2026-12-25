/* Le reçu par WhatsApp · KiwiReceipt.ext.wa
 *
 * Le site le promet à la boutique (« Le reçu part sur WhatsApp, la remise écrite
 * juste avant le total »), et la caisse ne le proposait qu'après une LIVRAISON :
 * une vente ordinaire ferme la fenêtre de paiement tout de suite, le bouton
 * n'existait pas. Et un numéro noté « 06 12 34 56 78 » ouvrait wa.me/0612…,
 * que WhatsApp refuse (25 déc. 2026).
 *
 * Un seul texte pour toutes les caisses : le ticket que le commerce a réglé
 * (KiwiReceipt.build, ou le ticket figé de la vente), écrit pour une
 * conversation. KiwiReceipt.text() aligne les montants sur 40 colonnes ; dans
 * une bulle, sans chasse fixe, ils tombaient au hasard.
 *
 * WhatsApp s'ouvre sur la conversation du client, ou sur le choix du contact
 * quand son numéro n'est pas connu. C'est la caisse qui appuie sur envoyer.
 *
 * Ici aussi, KiwiReceipt.ext.client : le client d'une vente et sa carte, posés sous
 * un ticket déjà figé (la page des caisses est à son plafond de balises <script>). */
(function () {
  'use strict';
  var K = window.KiwiReceipt;
  if (!K || !K.ext) return;

  var WORDS = {
    fr: { ask: 'Envoyer le reçu à {x} ?', any: 'Envoyer le reçu ?', go: 'WhatsApp', sent: 'WhatsApp ouvert pour {x}', open: 'WhatsApp ouvert',
      tap: 'Appuyez sur envoyer.', pick: 'Choisissez le contact, puis envoyez.', none: 'Aucun ticket à envoyer', off: 'WhatsApp ne s’est pas ouvert' },
    en: { ask: 'Send the receipt to {x}?', any: 'Send the receipt?', go: 'WhatsApp', sent: 'WhatsApp open for {x}', open: 'WhatsApp open',
      tap: 'Tap send.', pick: 'Pick the contact, then send.', none: 'No receipt to send', off: 'WhatsApp did not open' },
    ar: { ask: 'إرسال الوصل إلى {x}؟', any: 'إرسال الوصل؟', go: 'واتساب', sent: 'واتساب مفتوح لـ {x}', open: 'واتساب مفتوح',
      tap: 'اضغط على إرسال.', pick: 'اختر جهة الاتصال ثم أرسل.', none: 'لا يوجد وصل لإرساله', off: 'لم يُفتح واتساب' },
  };
  function words() {
    try { return WORDS[window.KiwiCaisseLang.get()] || WORDS.fr; } catch (_) { return WORDS.fr; }
  }

  /* ── le texte ── une ligne par article, la remise juste avant le total. */
  function text(doc) {
    if (!doc) return '';
    var T = doc.T, t = doc.totals, back = doc.kind === 'refund', a = doc.acompte, c = doc.customer || {}, out = [];
    var mad = function (n) { return K.moneyMAD(n, doc); };
    var put = function (label, n, minus) { out.push(label + ' · ' + (minus ? '−' : '') + mad(n)); };
    if (doc.shop.name) out.push('*' + doc.shop.name + '*');
    out.push([back ? T.refund : '', doc.meta.ref ? T.no + ' ' + doc.meta.ref : '', doc.meta.date + ' ' + doc.meta.time].filter(Boolean).join(' · '), '');
    (doc.lines || []).forEach(function (l) {
      if (l.formulaChoice) out.push('   + ' + l.name + (l.total > 0 ? ' · ' + mad(l.total) : ''));   // le choix d'une formule, sous son plat
      else put(l.qty + ' × ' + l.name, l.total);
    });
    if ((doc.lines || []).length) out.push('');
    if (t.promo > 0 || t.discount > 0) put(T.subtotal, t.subtotal);
    if (t.promo > 0) put(t.promoLabel || T.promo, t.promo, true);
    if (t.tip > 0) put(T.tip, t.tip);
    if (t.discount > 0) put(T.discount, t.discount, true);
    out.push('*' + (back ? T.totalRefund : T.total) + ' · ' + (back ? '−' : '') + mad(t.total + (t.tip || 0)) + '*');
    if (t.vat) put(T.vat + ' ' + t.vat.rate + ' %', t.vat.tva);
    (doc.pay || []).forEach(function (p) { put(p.label, p.amount); if (p.left != null) put(p.leftLabel, p.left); });
    if (a && !a.brief) { put(T.billTotal, a.total); put(T.paidSoFar, a.paid); }
    if (a && !(a.brief >= 2)) put(T.leftToPay, a.remaining);
    if (a && a.until && a.remaining > 0) out.push(T.heldUntil + ' ' + a.until);
    if (c.owed > 0) put(T.owed, c.owed);
    if (c.points != null) out.push(T.points + ' · ' + c.points + (c.earned ? ' (+' + c.earned + ')' : ''));
    if (c.of) out.push(T.stampCard + ' · ' + c.stamps + '/' + c.of);
    if (c.toGo != null) out.push(c.toGo > 0 ? T.toGo.replace('{n}', c.toGo) : T.ready);
    out.push('', (doc.foot && doc.foot.thanks) || T.thanks);
    if (doc.foot && doc.foot.policy) out.push(doc.foot.policy);
    var shop = (doc.shop.contact || []).concat(doc.shop.legal || []);
    if (shop.length) out.push('', shop.join(' · '));
    return out.join('\n');
  }

  /* ── le numéro ── tel que WhatsApp l'attend : l'indicatif, sans + ni espaces (assets/phone.js). */
  function digits(phone) {
    try { return (window.KiwiPhone && window.KiwiPhone.whatsapp(phone)) || ''; } catch (_) { return ''; }
  }
  function say(title, desc, kind) {
    try { window.KiwiCaisseToast(title, 5000, kind || 'info', desc || ''); } catch (_) {}
  }
  function first(who) { return String((who && who.name) || '').trim().split(/\s+/)[0]; }

  /* La fiche du client de la vente, dans le carnet de cette caisse. */
  function bookOf(id) { try { return (id && window.KiwiClients.get(id)) || null; } catch (_) { return null; } }

  function send(doc, who) {
    var rec = bookOf(who && who.clientId);
    if (rec && rec.phone) who = { phone: rec.phone, name: rec.name };
    var W = words(), txt = '', n = digits(who && who.phone), name = first(who);
    try { txt = text(doc); } catch (_) {}
    if (!txt) { say(W.none, '', 'warn'); return false; }
    try { window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(txt), '_blank', 'noopener'); }
    catch (_) { say(W.off, '', 'danger'); return false; }
    say(n && name ? W.sent.replace('{x}', name) : W.open, n ? W.tap : W.pick);
    return true;
  }

  /* ── juste après la vente ── le client a laissé son numéro : un message le
     propose, jamais une fenêtre de plus. Il part au premier geste ailleurs
     (l'article suivant, un scan), comme la monnaie à rendre. `note` : ce que la
     caisse avait à dire du ticket papier. Rend vrai quand il est posé. */
  function offer(doc, who, note) {
    var stack = document.getElementById('toast-stack'), W = words(), name = first(who), born = Date.now();
    if (!stack || !doc || !digits(who && who.phone)) return false;
    var old = stack.querySelector('[data-kiwi-wa]');
    if (old) old.remove();
    var span = function (cls, words) { var s = document.createElement('span'); s.className = cls; if (words) s.textContent = words; return s; };
    var el = document.createElement('div'), copy = span('toast-copy'), btn = document.createElement('button');
    el.className = 'toast is-info';
    el.setAttribute('data-kiwi-wa', '');
    el.setAttribute('role', 'status');
    copy.appendChild(span('toast-title', name ? W.ask.replace('{x}', name) : W.any));
    if (note) copy.appendChild(span('toast-desc', note));
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = W.go;
    copy.appendChild(btn);
    el.appendChild(copy);
    function close() {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', elsewhere, true);
      document.removeEventListener('keydown', elsewhere, true);
      el.remove();
    }
    /* Le geste qui a validé le paiement, ou son double, ne le ferme pas. */
    function elsewhere(e) { if (Date.now() - born > 700 && !el.contains(e.target)) close(); }
    var timer = setTimeout(close, 20000);
    btn.addEventListener('click', function () { close(); send(doc, who); });
    document.addEventListener('pointerdown', elsewhere, true);
    document.addEventListener('keydown', elsewhere, true);
    stack.appendChild(el);
    return true;
  }

  /* La vente qui se termine (boutique, maison) : le ticket figé, sinon `input`, ce
     que la caisse donne à l'imprimante ; le numéro de la vente, sinon celui de la livraison. */
  function sale(how, opts, parts, input, note) {
    var card = ((parts || []).filter(function (x) { return x && x.card; })[0] || {}).card || {}, doc = null;
    try { doc = opts.sale && opts.sale.rc ? K.fromSnapshot(opts.sale.rc) : K.build(input); } catch (_) {}
    var who = { phone: opts.waPhone || card.phone, name: opts.waName || card.name };
    return how === 'offer' ? offer(doc, who, note) : send(doc, who);
  }

  /* La caisse restaurant compte le passage APRÈS avoir figé la vente : « Client » et
     « Fidélité & points » du reçu s'y posent alors, rien d'autre du ticket ne bouge. */
  function client(entry, won) {
    var rec = bookOf(entry.clientId), PS = window.KiwiPosSale;
    if (!entry.rc || !rec) return;
    var card = PS && PS.cardState ? PS.cardState(rec, null, won) : null;
    var block = K.snapshot(K.build({ lines: [], total: 0, pay: [], customer: Object.assign({ name: rec.name, phone: rec.phone }, card) })).customer;
    if (block) entry.rc.customer = block;
  }

  K.ext.wa = { text: text, send: send, offer: offer, sale: sale, WORDS: WORDS };
  K.ext.client = client;
})();
