/* Écran client · côté caisse (21 déc. 2026).
 *
 * Un deuxième écran branché sur l'ordinateur de caisse montre au client ce qui
 * est tapé : les articles, le total, puis la monnaie. Les caisses annoncent leur
 * ticket par l'évènement « kiwi:cart » ; ce fichier le relaie à la fenêtre
 * kiwi-ecran-client.html, sur le même appareil, sans passer par le serveur.
 * Il marche donc hors ligne, et rien ne sort du comptoir.
 *
 * Il ne calcule rien : les montants sont ceux que la caisse affiche. Il ne dit
 * jamais qui est le client, qui tient la caisse, ni l'addition d'une table que
 * personne n'est en train de payer (detail.show, caisse/till-frame.js).
 *
 * Le menu du caissier l'ouvre par l'évènement « kiwi:client-screen ». Il ne
 * propose la ligne que si <html data-client-screen="libellé"> est posé, ce qui
 * n'arrive pas dans l'app iPad ni sur un téléphone : une seule fenêtre y tient.
 * Test : tools/client-screen-browser-test.mjs. */
(function () {
  'use strict';
  if (window.__kiwiClientScreenTill) return;
  window.__kiwiClientScreenTill = true;
  var ua = navigator.userAgent || '';
  var single = /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!window.BroadcastChannel || window.Capacitor || window.__kiwiPublicDemo || single) return;

  var LABEL = { fr: 'Écran client', en: 'Customer screen', ar: 'شاشة الزبون' };
  /* Les noms de couleurs de color-palette.js, que la caisse ne charge pas (français, anglais, arabe).
     Pour la ligne taille et couleur seulement : « Orange » à l'épicerie est un article. */
  var COLORS = {};
  'Noir,Black,أسود|Blanc,White,أبيض|Gris,Grey,رمادي|Marron,Brown,بني|Beige,Beige,بيج|Rouge,Red,أحمر|Orange,Orange,برتقالي|Jaune,Yellow,أصفر|Vert,Green,أخضر|Bleu,Blue,أزرق|Violet,Purple,بنفسجي|Rose,Pink,وردي|Multicolore,Multicolour,متعدد|Transparent,Transparent,شفاف'
    .split('|').forEach(function (r) { r = r.split(','); COLORS[r[0].toLowerCase()] = { fr: r[0], en: r[1], ar: r[2] }; });
  var HOLD_MS = 12000;
  var chan = new BroadcastChannel('kiwi-client-screen');
  var cart = { lines: [], cut: '', total: '' }, cartSig = '', paid = null, paidSig = '', timer = 0, last = '', win = null;

  function lang() { var l = window.KiwiCaisseLang; return ((l && l.get && l.get()) || document.documentElement.lang || 'fr').slice(0, 2); }
  function money(n) {
    var v = Math.round((Number(n) || 0) * 100) / 100, K = window.KiwiKit;
    if (K && K.money) return K.money(v, 2);
    return v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MAD';
  }
  function shop() {
    try {
      var R = window.KiwiReceipt, b = R.business() || {}, look = (R.config() || {}).look || {};
      return { name: String(look.header || b.tradeName || b.name || ''), logo: look.logoOn && /^data:image\//.test(look.logo || '') ? look.logo : '' };
    } catch (_) { return { name: '', logo: '' }; }
  }
  /* Les tailles et couleurs suivent la langue de la caisse, au moment de l'envoi ;
     les noms d'articles restent ceux du commerçant. */
  function said(c) {
    var L = window.KiwiCaisseLang, tr = function (x) { var k = COLORS[x.trim().toLowerCase()]; return k ? k[lang()] || x : L && L.tr ? L.tr(x) : x; };
    return Object.assign({}, c, { lines: c.lines.map(function (l) { return Object.assign({}, l, { s: l.s.split(' · ').map(tr).join(' · ') }); }) });
  }
  function send(force) {
    var s = { t: 'state', lang: lang(), shop: shop(), view: paid ? 'paid' : cart.lines.length || cart.due ? 'cart' : 'idle', cart: paid ? null : said(cart), paid: paid };
    var sig = JSON.stringify(s);
    if (!force && sig === last) return;
    last = sig;
    try { chan.postMessage(s); } catch (_) {}
  }

  window.addEventListener('kiwi:cart', function (e) {
    var d = e.detail || {}, on = d.show !== false;
    var lines = (on && d.lines || []).map(function (l) {
      return { n: String(l.name || ''), s: String(l.sub || ''), q: Number(l.qty) || 0, w: String(l.weight || ''), p: money(l.price), was: l.was > l.price ? money(l.was) : '' };
    });
    var due = !!(on && d.due), sig = JSON.stringify(lines);
    cart = { lines: lines, due: due, cut: on && d.cut > 0 ? money(d.cut) : '', total: money(on ? d.total : 0) };
    /* Le ticket qu'on vient de payer se repeint une dernière fois avant de se
       vider : il n'efface pas le merci. Le suivant, si. */
    if (paid && lines.length && sig !== paidSig) thanks(null);
    cartSig = lines.length ? sig : cartSig;
    send();
  });
  function thanks(p) {
    clearTimeout(timer);
    paid = p;
    if (!p) return;
    paidSig = cartSig;
    timer = setTimeout(function () { paid = null; send(); }, HOLD_MS);
  }
  window.addEventListener('kiwi:sale-paid', function (e) {
    var d = e.detail || {};
    thanks({ total: money(d.total), change: paid && paid.early ? paid.change : '' });
    send();
  });
  window.addEventListener('kiwi:sale-change', function (e) {
    var n = Number((e.detail || {}).change) || 0;
    if (!(n > 0)) return;
    /* Le restaurant dit la monnaie avant ou après la vente : les deux se rejoignent. */
    if (paid) { paid.change = money(n); send(); } else { thanks({ total: '', change: money(n), early: true }); send(); }
  });
  /* Maison et épicerie n'avaient pas d'annonce de vente payée. */
  window.addEventListener('kiwi:client-paid', function (e) {
    var d = e.detail || {};
    thanks({ total: money(d.total), change: d.change > 0.004 ? money(d.change) : '' });
    send();
  });

  chan.onmessage = function (e) { if (e.data && e.data.t === 'hello') send(true); };
  window.addEventListener('pagehide', function () { try { chan.postMessage({ t: 'bye' }); } catch (_) {} });
  window.addEventListener('pageshow', function (e) { if (e.persisted) send(true); });

  function mark() { document.documentElement.setAttribute('data-client-screen', LABEL[lang()] || LABEL.fr); }
  mark();
  new MutationObserver(function () { mark(); send(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  window.addEventListener('kiwi:client-screen', function () {
    if (win && !win.closed) { try { win.focus(); } catch (_) {} send(true); return; }
    win = window.open('/kiwi-ecran-client.html', 'kiwi-ecran-client', 'popup,width=1100,height=700');
    /* Deux écrans branchés : la fenêtre part sur l'autre. Le navigateur demande
       l'accord une fois ; refusé, on la glisse à la main. */
    if (win && window.screen.isExtended && window.getScreenDetails) {
      window.getScreenDetails().then(function (d) {
        var other = d.screens.filter(function (s) { return s !== d.currentScreen; })[0];
        if (other && win && !win.closed) { win.moveTo(other.availLeft, other.availTop); win.resizeTo(other.availWidth, other.availHeight); }
      }).catch(function () {});
    }
  });
})();
