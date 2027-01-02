/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · ESC/POS ENCODER — window.KiwiEscPos
 * ---------------------------------------------------------------------------
 * Builds real ESC/POS byte streams for thermal printers (receipts, kitchen
 * tickets, barcode labels). Dependency-free, offline. The bytes are handed to
 * the Kiwi Printer Bridge (assets/printer-bridge.js → bridge/server.js), which
 * relays them to the printer over TCP.
 *
 * Text is encoded as Windows-1252 (CP1252) and the printer is set to code page
 * 16 (WPC1252) so French accents (é è à ç ù …) print correctly.
 *
 * API
 *   KiwiEscPos.builder()                      → chainable Builder (see below)
 *   KiwiEscPos.toB64(bytes)                   → base64 string for the bridge
 *   KiwiEscPos.receipt(o)                     → Uint8Array (sales receipt)
 *   KiwiEscPos.kitchenTicket(o)               → Uint8Array (kitchen/prep ticket)
 *   KiwiEscPos.label(o)                       → Uint8Array (barcode étiquette)
 *   KiwiEscPos.testSlip(o)                    → Uint8Array (printer test)
 *   o.paper: '58' | '80'  (mm; default '80')
 *   o.label: { w, h }     (mm; barcode labels only)
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var ESC = 0x1B, GS = 0x1D;
  var PLATFORM_CREDIT = 'Powered by kiwi-os.com';

  // Windows-1252 upper-range specials (0x80–0x9F) that differ from Latin-1.
  var CP1252 = {
    '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85,
    '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8A,
    '‹': 0x8B, 'Œ': 0x8C, 'Ž': 0x8E, '‘': 0x91, '’': 0x92,
    '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '·': 0x97,
    '˜': 0x98, '™': 0x99, 'š': 0x9A, '›': 0x9B, 'œ': 0x9C,
    'ž': 0x9E, 'Ÿ': 0x9F,
  };

  /* La devise du pays du commerce, posée par assets/kiwi-country.js (setCurrency) ; le dirham sans lui. « € » existe en CP1252 (0x80). */
  var currency = 'MAD';
  function cur() { return currency; }
  function encodeCp1252(str) {
    var out = [];
    str = String(str == null ? '' : str);
    for (var i = 0; i < str.length; i++) {
      var ch = str[i], cc = str.charCodeAt(i);
      if (cc <= 0xFF) out.push(cc);            // ASCII + Latin-1 map 1:1
      else if (CP1252[ch] != null) out.push(CP1252[ch]);
      else out.push(0x3F);                     // '?' for anything unmappable
    }
    return out;
  }

  /* ── CE QUE LE CODE PAGE NE PORTE PAS ─────────────────────────────────────
   * CP1252 n'a pas l'arabe. Un reçu réglé en arabe (print.lang = 'ar'), un plat
   * nommé « طاجين » ou un client « سعاد » sortaient en « ????? » : l'aperçu à
   * l'écran était juste, le papier illisible, et en cuisine un bon illisible
   * envoie un autre plat. Une telle ligne est donc DESSINÉE : le navigateur
   * met l'arabe en forme (liaisons, sens de lecture), et la ligne part en
   * image ESC * 33 (bandes de 24 points), la commande que receipt.js a déjà
   * retenue pour le logo parce que plusieurs imprimantes de comptoir ignorent
   * GS v 0. La géométrie suit celle du texte : 12 points par colonne en
   * Police A, × la largeur choisie par size() ; une ligne « libellé ⋯ montant »
   * garde ses deux colonnes, inversées quand le libellé est en arabe (le
   * libellé à droite, comme le reçu à l'écran). Une ligne trop large est
   * resserrée, jamais coupée. Sans canvas (Node, tests), on retombe sur le
   * texte d'avant : l'encodeur ne lève jamais. Mais il le DIT : chaque ligne
   * qui n'a pas pu être dessinée est comptée, et les octets rendus portent ce
   * compte (unsupportedLines). Le pont d'impression refuse d'envoyer un tel
   * ticket et l'annonce, plutôt que de laisser sortir « ????? » en silence. */
  function needsRaster(str) {
    str = String(str == null ? '' : str);
    for (var i = 0; i < str.length; i++) {
      var cc = str.charCodeAt(i);
      if (cc > 0xFF && CP1252[str[i]] == null) return true;
    }
    return false;
  }
  /* Le sens d'une ligne : celui de sa première lettre « forte ». × et ÷
     (U+00D7, U+00F7) sont dans la plage Latin-1 mais ne sont pas des lettres :
     « 2× طاجين » est une ligne arabe. */
  var RTL_FIRST = /^[^A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]*[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
  var ARABIC_FONT = '"IBM Plex Sans Arabic", "Noto Sans Arabic", "Geeza Pro", Tahoma, "Segoe UI", sans-serif';
  function rasterLine(str, st) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    var canvas = document.createElement('canvas');
    var ctx = canvas && canvas.getContext && canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || !ctx.measureText || !ctx.fillText || !ctx.getImageData) return null;
    var cw = 12 * st.w, dots = st.dots, band = 24 * st.h;
    var lead = (/^ */.exec(str) || [''])[0].length;
    var body = str.replace(/\s+$/, '');
    var extent = Math.min(dots, body.length * cw);
    var m = /^ *(\S.*?\S|\S) {2,}(\S.*)$/.exec(body);
    var segs = m ? [m[1], m[2]] : [body.slice(lead)];
    var rtl = RTL_FIRST.test(segs[0]);
    canvas.width = dots; canvas.height = band;
    /* Une taille par hauteur de police, la même pour toutes les lignes : on la
       règle sur un texte de référence fixe (pas sur les lettres de la ligne),
       la plus grande dont ascendantes et points sous la ligne tiennent dans la
       bande. Sinon « 240 MAD » et « 180 MAD » sortaient en deux tailles. */
    var font = function (p) { return (st.bold ? '700 ' : '500 ') + p + 'px ' + ARABIC_FONT; };
    var px = Math.round(26 * st.h), fa = 0, fd = 0;
    for (; px > 8; px--) {
      ctx.font = font(px);
      /* Les extrêmes réels de l'écriture : la hampe et la hamza de « لأ »,
         la boucle de « ج », la queue de « ق » et la tanwin au-dessus. */
      var fm = ctx.measureText('لأإجقيٌ240');
      fa = fm.actualBoundingBoxAscent || px * 0.9; fd = fm.actualBoundingBoxDescent || px * 0.4;
      if (fa + fd <= band) break;
    }
    ctx.font = font(px);
    var widths = segs.map(function (t) { return ctx.measureText(t).width * st.w; });
    var room = Math.max(cw, extent - lead * cw);
    var need = widths.reduce(function (a, b) { return a + b; }, 0) + (segs.length > 1 ? cw : 0);
    var squeeze = need > room ? room / need : 1;
    var baseline = Math.round((band - fa - fd) / 2 + fa);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, dots, band);
    ctx.fillStyle = '#000'; ctx.textBaseline = 'alphabetic';
    /* Dans une ligne arabe, « 20 MAD », « TEST-0001 » ou « 12/10/2026 »
       gardent leur propre sens de lecture (isolats LRI … PDI), comme les
       <bdi> du reçu à l'écran : sans eux « وفّرت 20 MAD » sortait
       « MAD 20 ». */
    var isolate = function (t) {
      return RTL_FIRST.test(t) ? t.replace(/[0-9A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F][0-9A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F.,:\/ +%'-]*[0-9A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F%]|[0-9A-Za-z]/g, function (m) { return '\u2066' + m + '\u2069'; }) : t;
    };
    var draw = function (t, x, align) {
      t = isolate(t);
      var w = ctx.measureText(t).width * st.w * squeeze;
      var left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      ctx.save();
      ctx.direction = RTL_FIRST.test(t.replace(/\u2066[^\u2069]*\u2069/g, '')) ? 'rtl' : 'ltr';
      ctx.textAlign = 'left';
      ctx.translate(left, 0);
      ctx.scale(st.w * squeeze, 1);
      if (ctx.direction === 'rtl') { ctx.textAlign = 'right'; ctx.fillText(t, ctx.measureText(t).width, baseline); }
      else ctx.fillText(t, 0, baseline);
      ctx.restore();
    };
    var x0 = lead * cw, x1 = extent;
    if (segs.length > 1) {
      if (rtl) { draw(segs[0], x1, 'right'); draw(segs[1], x0, 'left'); }
      else { draw(segs[0], x0, 'left'); draw(segs[1], x1, 'right'); }
    } else if (st.align === 1) draw(segs[0], dots / 2, 'center');
    else if (st.align === 2 || rtl) draw(segs[0], st.align === 2 ? dots : dots - x0, 'right');
    else draw(segs[0], x0, 'left');
    var px4 = ctx.getImageData(0, 0, dots, band).data;
    var out = [ESC, 0x61, 0, ESC, 0x33, 24];
    for (var y0 = 0; y0 < band; y0 += 24) {
      out.push(ESC, 0x2A, 33, dots & 255, (dots >> 8) & 255);
      for (var x = 0; x < dots; x++) {
        for (var slice = 0; slice < 3; slice++) {
          var bits = 0;
          for (var bit = 0; bit < 8; bit++) {
            var y = y0 + slice * 8 + bit;
            if (y >= band) continue;
            var i = (y * dots + x) * 4;
            var lum = 0.299 * px4[i] + 0.587 * px4[i + 1] + 0.114 * px4[i + 2];
            if (lum < 150) bits |= (0x80 >> bit);
          }
          out.push(bits);
        }
      }
      out.push(0x0A);
    }
    /* L'interligne d'une ligne de texte (≈ 30 points) : 24 de bande + 6. */
    out.push(ESC, 0x32, ESC, 0x4A, 6, ESC, 0x61, st.align);
    return out;
  }

  function Builder(paper) { this._ = []; this.lost = 0; this._st = { align: 0, bold: false, w: 1, h: 1, dots: cols(paper) * 12 }; }
  Builder.prototype.raw = function (arr) { for (var i = 0; i < arr.length; i++) this._.push(arr[i] & 0xFF); return this; };
  Builder.prototype.init = function () { this._st.align = 0; this._st.bold = false; this._st.w = 1; this._st.h = 1; return this.raw([ESC, 0x40]).raw([ESC, 0x74, 16]); }; // reset + CP1252
  /* Un nom de client ou d'article est du TEXTE : un ESC p (tiroir), un GS V
     (coupe) ou un ESC @ glissé dedans pilotait l'imprimante (CodeRabbit #180).
     Les codes de contrôle C0 et DEL deviennent des espaces ; les commandes
     passent par raw(), jamais par text(). */
  function plain(s) { return String(s == null ? '' : s).replace(/[\u0000-\u001F\u007F]/g, ' '); }
  /* Un logo déjà tramé : { w, d }, des bandes de 24 points, 3 octets par colonne, en base64. Jamais plus large que le papier. */
  Builder.prototype.mark = function (m) {
    var w = Math.round(m.w), n = w * 3, d;
    try { d = atob(m.d); } catch (_) { return this; }
    if (!(w > 0) || w > this._st.dots || !d.length || d.length % n) return this;
    var st = this._st, a = st.w, c = st.h;
    this.size(1, 1).raw([ESC, 0x4A, 16, ESC, 0x33, 24]);
    for (var at = 0; at < d.length; at += n) {
      this.raw([ESC, 0x2A, 33, w & 255, (w >> 8) & 255]);
      for (var i = at; i < at + n; i++) this._.push(d.charCodeAt(i));
      this._.push(0x0A);
    }
    return this.raw([ESC, 0x32, ESC, 0x4A, 10]).size(a, c);
  };
  Builder.prototype.text = function (s) { return this.raw(encodeCp1252(plain(s))); };
  Builder.prototype.line = function (s) {
    s = plain(s);
    if (needsRaster(s)) {
      var img = null;
      try { img = rasterLine(s, this._st); } catch (_) { img = null; }
      if (img) return this.raw(img);
      this.lost++;
    }
    return this.text(s).raw([0x0A]);
  };
  Builder.prototype.feed = function (n) { return this.raw([ESC, 0x64, Math.max(0, n | 0)]); };   // ESC d n
  Builder.prototype.feedDots = function (n) { return this.raw([ESC, 0x4A, Math.max(0, Math.min(255, n | 0))]); }; // ESC J n
  Builder.prototype.align = function (a) { var m = a === 'center' ? 1 : a === 'right' ? 2 : 0; this._st.align = m; return this.raw([ESC, 0x61, m]); };
  Builder.prototype.bold = function (on) { this._st.bold = !!on; return this.raw([ESC, 0x45, on ? 1 : 0]); };
  // GS ! n — width multiplier in high nibble, height in low nibble (1–8 → 0–7).
  Builder.prototype.size = function (w, h) {
    var wm = Math.min(8, Math.max(1, w || 1)) - 1, hm = Math.min(8, Math.max(1, h || 1)) - 1;
    this._st.w = wm + 1; this._st.h = hm + 1;
    return this.raw([GS, 0x21, (wm << 4) | hm]);
  };
  /* Le tiroir se branche sur la broche 2 ou la broche 5 du connecteur RJ11 de
     l'imprimante, selon le câble. On envoie l'impulsion aux deux, comme le font
     les caisses du marché : un tiroir câblé sur la 5 ne s'ouvrait jamais. */
  Builder.prototype.drawer = function () { return this.raw([ESC, 0x70, 0x00, 0x19, 0xFA, ESC, 0x70, 0x01, 0x19, 0xFA]); };    // kick pins 2 and 5
  Builder.prototype.cut = function () { return this.feed(5).raw([GS, 0x56, 0x00]); };            // feed + full cut
  Builder.prototype.cutNow = function () { return this.raw([GS, 0x56, 0x00]); };                  // full cut, no receipt feed

  // Barcode via GS k format 2 (length-prefixed). HRI text below.
  //   ean13: 12 or 13 ASCII digits (m=67).   code128: "{B"+data (m=73).
  Builder.prototype.barcode = function (value, opts) {
    opts = opts || {};
    var height = opts.height || 70, hri = opts.hri === false ? 0 : 2; // 2 = below
    this.raw([GS, 0x68, height]);          // GS h — height
    this.raw([GS, 0x77, opts.module || 2]); // GS w — module width
    this.raw([GS, 0x48, hri]);             // GS H — HRI position
    this.raw([ESC, 0x61, 1]);              // center
    var fmt = opts.format || 'ean13';
    if (fmt === 'ean13') {
      var digits = String(value).replace(/\D/g, '');
      var bytes = encodeCp1252(digits);
      this.raw([GS, 0x6B, 67, bytes.length]).raw(bytes);
    } else {
      var data = '{B' + String(value);
      var b = encodeCp1252(data);
      this.raw([GS, 0x6B, 73, b.length]).raw(b);
    }
    return this.raw([ESC, 0x61, 0]); // back to left
  };

  /* QR via GS ( k, model 2 : the printer draws it itself, sharp at any size,
     no picture to rasterise. ECC M; `module` = dot size of one square (1-16).
     Used by the receipt for the Wallet loyalty-card link (receipt.js › cardUrl). */
  Builder.prototype.qr = function (text, opts) {
    opts = opts || {};
    var data = encodeCp1252(String(text || '')), len = data.length + 3;
    this.raw([ESC, 0x61, 1]);                                            // center
    this.raw([GS, 0x28, 0x6B, 4, 0, 49, 65, 50, 0]);                     // model 2
    this.raw([GS, 0x28, 0x6B, 3, 0, 49, 67, Math.max(1, Math.min(16, opts.module || 6))]); // module size
    this.raw([GS, 0x28, 0x6B, 3, 0, 49, 69, 49]);                        // error correction M
    this.raw([GS, 0x28, 0x6B, len & 0xFF, len >> 8, 49, 80, 48]).raw(data); // store
    this.raw([GS, 0x28, 0x6B, 3, 0, 49, 81, 48]);                        // print
    return this.raw([ESC, 0x61, 0]);
  };

  Builder.prototype.bytes = function () { var u = new Uint8Array(this._); if (this.lost) u.unsupportedLines = this.lost; return u; };

  // ── helpers ────────────────────────────────────────────────────────────────
  /* Character columns per roll width, Font A (12 dots wide). These are the widths
   * actually sold for POS in Morocco, plus the impact/kitchen sizes:
   *   44 mm  → 24  small label / parking-style rolls
   *   57 mm  → 32  the SAME roll as 58 mm — suppliers label it either way, so
   *   58 mm  → 32  both are offered rather than making the owner guess
   *   76 mm  → 40  dot-matrix kitchen printers (Epson TM-U220 and friends)
   *   80 mm  → 48  the standard thermal receipt roll
   *   110 mm → 66  measured, not guessed: the WD8210 datasheet gives a 104 mm
   *                 print width at 203 dpi = 800 dots max, and Font A is 12 dots
   *                 wide, so 800/12 = 66 columns (792 dots, inside the head)
   *   112 mm → 64  wide report rolls
   * The wide sizes are deliberately CONSERVATIVE: those heads are usually 832
   * dots (69 columns Font A) but some are 720 (60). Under-counting prints a
   * slightly narrow ticket; over-counting wraps every line and garbles it.
   * Anything unknown falls back to 48 so a bad value can never produce a garbled
   * ticket — it just prints as standard 80 mm. */
  var COLS = { '44': 24, '57': 32, '58': 32, '76': 40, '80': 48, '110': 66, '112': 64 };
  function cols(paper) { return COLS[String(paper)] || 48; }
  function cell(v) {
    return String(v == null ? '' : v).replace(/[\r\n\t\x00-\x1F\x7F]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }
  function fit(v, paper, widthMultiplier) {
    var cap = Math.max(1, Math.floor(cols(paper) / Math.max(1, widthMultiplier || 1)));
    return cell(v).slice(0, cap);
  }
  /* `fit` COUPE. C'est le bon geste sur un en-tête ou une colonne de prix, et
   * le mauvais sur le nom d'un plat : « 1× Spaghetti Fruits de Mer » sortait en
   * cuisine comme « 1× Spaghetti Fruits de M » (24 colonnes en double largeur
   * sur 80 mm), et un cuisinier qui lit un nom coupé envoie un autre plat.
   * Ce qu'un humain doit LIRE passe donc à la ligne · mot par mot, avec un
   * retrait sur les suites pour qu'on voie tout de suite que c'est le même
   * article. Un mot plus large que le papier se coupe quand même : il n'y a
   * pas d'autre issue, mais aucun texte ne disparaît. */
  function wrap(v, paper, widthMultiplier, cont) {
    var cap = Math.max(1, Math.floor(cols(paper) / Math.max(1, widthMultiplier || 1)));
    var text = cell(v);
    if (!text) return [];
    if (text.length <= cap) return [text];
    var indent = String(cont == null ? '' : cont);
    if (indent.length >= cap) indent = '';
    var out = [], cur = '', words = text.split(' ');
    function room() { return out.length ? cap - indent.length : cap; }
    function flush() { if (cur) { out.push(out.length ? indent + cur : cur); cur = ''; } }
    while (words.length) {
      var w = words.shift();
      while (w.length > room()) {
        if (cur) { flush(); continue; }
        out.push((out.length ? indent : '') + w.slice(0, room()));
        w = w.slice(room());
      }
      if (!w) continue;
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= room()) cur += ' ' + w;
      else { flush(); cur = w; }
    }
    flush();
    return out;
  }
  // "name .......... price" padded to the paper width.
  function row(left, right, paper, indent) {
    var w = cols(paper) - (indent || 0);   /* `cell` retire les espaces du début : un retrait se demande */
    left = cell(left);
    right = cell(right);
    /* Never let a merchant-entered label or an unexpectedly long amount push a
       fixed-width row past the configured roll. The right column is kept first
       because it carries the accounting value. */
    if (right.length >= w) right = right.slice(0, w - 1);
    if (left.length + right.length + 1 > w) left = left.slice(0, Math.max(0, w - right.length - 1));
    var gap = Math.max(1, w - left.length - right.length);
    return new Array((indent || 0) + 1).join(' ') + left + new Array(gap + 1).join(' ') + right;
  }
  function rule(paper) { return new Array(cols(paper) + 1).join('-'); }
  function toB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    try { return btoa(s); } catch (_) { return ''; }
  }

  // ── high-level tickets ───────────────────────────────────────────────────
  function receipt(o) {
    o = o || {}; var paper = o.paper || '80';
    var b = new Builder(paper).init().bold(true); // one weight on the whole receipt
    b.align('center').size(2, 2).line(fit(o.shop || 'Kiwi', paper, 2)).size(1, 1);
    if (o.address) b.line(fit(o.address, paper));
    if (o.phone) b.line(fit(o.phone, paper));
    if (o.ref || o.date) b.line(fit([o.ref, o.date].filter(Boolean).join('  '), paper));
    if (o.copy) b.size(1, 2).line(fit(o.copy, paper)).size(1, 1);
    b.align('left').line(rule(paper));
    (o.lines || []).forEach(function (l) {
      var name = (l.qty ? l.qty + '× ' : '') + (l.name || '');
      b.line(row(name, l.price != null ? String(l.price) : '', paper));
    });
    b.line(rule(paper));
    b.size(1, 2).line(row('TOTAL', (o.total != null ? o.total : '') + '', paper)).size(1, 1);
    if (o.method) b.line(row('Paiement', o.method, paper));
    if (o.footer) b.feed(1).align('center').line(fit(o.footer, paper));
    b.align('center').feed(1).line(PLATFORM_CREDIT);
    b.cut();
    if (o.openDrawer) b.drawer();
    return b.bytes();
  }

  function kitchenTicket(o) {
    o = o || {}; var paper = o.paper || '80';
    /* Une seule graisse (gras, du premier trait à la coupe) et deux tailles :
     * GRAND pour ce qu'on cherche de loin (poste, table, plat), normal pour le
     * reste. Chaque détail sous un plat (choix de formule, option, note) commence
     * par le même « > », au même alignement : un bon homogène se lit d'un coup
     * d'œil (Browse, 19 nov. 2026 : gras et maigre, trois tailles sur un bon). */
    var b = new Builder(paper).init().bold(true);
    /* Options, ingrédients et notes sous un plat : en double hauteur, la largeur
     * d'une ligne normale (Jon's Burgers, 26 nov. 2026 : « les options en plus
     * grand, que la cuisine les lise »). Le plat reste en double taille. */
    var detail = function (text) { b.size(1, 2); wrap('> ' + text, paper, 1, '  ').forEach(function (l) { b.line(l); }); b.size(1, 1); };
    b.align('center').size(2, 2).line(fit(o.title || 'CUISINE', paper, 2));
    if (o.table || o.order) b.line(fit([o.table, o.order].filter(Boolean).join('  ·  '), paper, 2));
    /* Sur place / à emporter, demandé à l'encaissement : lu de loin. */
    /* Le logo de la marque : assets/delivery.js dépose la question ici (marks) ; lu au moment d'imprimer, il ne voyage pas dans chaque bon. */
    var ink = o.mark || (o.brand && window.KiwiEscPos.marks && window.KiwiEscPos.marks(o.brand));
    if (ink) b.mark(ink);
    if (o.service) wrap(o.service, paper, 2).forEach(function (l) { b.line(l); });
    /* « RÉIMPRIMÉ 16:40 » : le même bon, ressorti à la main. Pas « DUPLICATA » : le
     * premier papier n'est peut-être jamais sorti (bourrage), il ne faut pas jeter celui-ci. */
    if (o.reprint) b.line(fit(o.reprint, paper, 2));
    b.size(1, 1);
    if (o.time) b.line(fit(o.time, paper));
    b.align('left').line(rule(paper));
    /* Le commentaire de la commande (allergies, demandes) : avant les plats,
     * en double hauteur, encadré, pour qu'aucun cuisinier ne le rate. */
    if (o.comment) {
      b.size(1, 2);
      wrap('!! ' + o.comment, paper, 1, '   ').forEach(function (l) { b.line(l); });
      b.size(1, 1).line(rule(paper));
    }
    (o.items || []).forEach(function (it) {
      b.size(2, 2);
      wrap((it.qty ? it.qty + '× ' : '') + (it.name || ''), paper, 2, '   ').forEach(function (l) { b.line(l); });
      b.size(1, 1);
      (it.formulaChoices || []).forEach(function (choice) {
        var label = typeof choice === 'string' ? choice : (choice && choice.name);
        var note = typeof choice === 'object' && choice ? choice.note : '';
        if (label) detail(label + (note ? ' · ' + note : ''));
      });
      if (it.note) detail(it.note);
    });
    /* Ce que la table a commandé pour plus tard (« À suivre ») : la cuisine
     * le sait sans le lancer. Taille normale, après un trait : rien ici ne doit
     * pouvoir se lire comme un plat à faire maintenant. */
    /* Service par plats (caisse/courses.js) : chaque service qui attend a son
     * titre, « EN ATTENTE · PLATS », dans l'ordre du repas. */
    if (o.following && o.following.length) {
      var head = '';
      o.following.forEach(function (it, i) {
        var title = it.course ? 'EN ATTENTE · ' + it.course : 'À SUIVRE';
        if (!i || title !== head) { b.line(rule(paper)).line(fit(title, paper)); head = title; }
        wrap((it.qty ? it.qty + '× ' : '') + (it.name || ''), paper, 1, '   ').forEach(function (l) { b.line(l); });
      });
    }
    b.line(rule(paper)).feed(3).cut();
    return b.bytes();
  }

  function label(o) {
    o = o || {}; var paper = o.paper || '80';
    var b = new Builder(paper).init().align('center');
    var compact = o.label && Number(o.label.h) <= 24;
    /* L'espace fine des milliers n'existe pas en CP1252 : « 1 250 » partait en image. */
    var price = String(o.price == null ? '' : o.price).replace(/\s+/g, ' ').trim();
    /* Un nom long garde sa hauteur mais pas sa double largeur : deux fois plus de lettres avant la coupe. */
    var wide = cell(o.title).length * 2 <= cols(paper) ? 2 : 1;
    // A 50 × 20 mm label has room for one dominant identifier and two compact
    // operational lines. Retail labels keep their barcode; pressing labels can
    // explicitly trade it for a large customer name while retaining the piece
    // reference in plain text. Compact stock still cuts after a few dots.
    if (compact) {
      if (o.title) b.bold(true).size(wide, 2).line(fit(o.title, paper, wide)).size(1, 1).bold(false);
      if (o.sub) b.bold(true).line(fit(o.sub, paper)).bold(false);
      if (o.detail) b.line(fit(o.detail, paper));
      if (price) b.bold(true).size(2, 2).line(fit(price + ' ' + cur(), paper, 2)).size(1, 1).bold(false);
      if (!o.hideBarcode) b.barcode(o.code, { format: o.format || 'ean13', height: 32, module: 2 });
      if (o.footer) b.line(fit(o.footer, paper));
      /* Rouleau de tickets (supermarché) : la lame est plus haut que la tête d'impression. Sans avance, elle tombe
         dans le code-barres ; une vraie imprimante à étiquettes, elle, perdrait une étiquette à chaque avance. */
      if (o.roll) b.cut(); else b.feedDots(4).cutNow();
      return b.bytes();
    }
    if (o.title) b.bold(true).line(fit(o.title, paper)).bold(false);
    if (o.sub) b.line(fit(o.sub, paper));
    if (o.detail) b.line(fit(o.detail, paper));
    if (price) b.bold(true).size(1, 2).line(fit(price + ' ' + cur(), paper)).size(1, 1).bold(false);
    if (!o.hideBarcode) b.feed(1).barcode(o.code, { format: o.format || 'ean13', height: 60 });
    if (o.footer) b.line(fit(o.footer, paper));
    b.feed(1).cut();
    return b.bytes();
  }

  /* ── RAPPORT JOURNALIER (le « Z ») ────────────────────────────────────────
   * Le ticket qu'on agrafe dans le classeur le soir. Il doit tenir dans une
   * main et pourtant suffire tout seul : un contrôleur, un comptable ou le
   * patron six mois plus tard doivent pouvoir le lire sans rouvrir Kiwi.
   *
   * D'où l'ordre : d'abord QUI et QUAND (établissement, journée commerciale,
   * heures d'ouverture et de fermeture, qui a ouvert et qui a fermé), puis
   * l'argent (total, moyens de paiement), puis le détail par catégorie et par
   * produit, puis le tiroir (attendu, compté, écart) qui est la seule partie
   * qu'on signe. Le net de la journée ferme le ticket.
   *
   * Ce qui est VOLONTAIREMENT compact : pas de ligne vide décorative, pas de
   * logo, les catégories en gras et les produits en police normale indentés de
   * deux espaces. Sur 80 mm une journée à huit catégories et quarante
   * références tient sur une trentaine de centimètres de papier ; sur 58 mm la
   * mise en page se resserre toute seule (row() borne à la largeur du papier).
   *
   * `o` est le rapport rendu par KiwiDayReport.build() plus l'habillage :
   *   { report, shop, address, title, fmt(n) → '1 400', paper }
   * fmt est injecté pour que le ticket et l'écran formatent les montants de la
   * même façon — un rapport imprimé qui n'a pas les mêmes séparateurs que le
   * tableau de bord fait douter de tout le reste. */
  /* Le bloc TVA du rapport : calculé ici pour les deux papiers, le thermique et la feuille du
     système (printer-bridge.js). */
  /* L'écart compté aux passations, compris dans l'attendu : ce que les autres lignes du
     tiroir n'expliquent pas. Même calcul que KiwiDayReport.drawerGap (day-report-conflicts-test). */
  function drawerGapOf(c) {
    if (!c || c.expected == null) return 0;
    return (Math.round((+c.expected || 0) * 100) - Math.round(((+c.opening || 0) + (+c.sales || 0) + (+c.tips || 0) + (+c.movesIn || 0) - (+c.movesOut || 0)) * 100)) / 100;
  }

  function vatBlockOf(r, o, money) {
    return r.vat && typeof window !== 'undefined' && window.KiwiDayReportVat
      ? window.KiwiDayReportVat.ticketBlock(r.vat, o.lang, money) : null;
  }

  function dayReport(o) {
    o = o || {}; var paper = o.paper || '80';
    var r = o.report || {};
    /* Intl.NumberFormat('fr-FR') separates thousands with U+202F (narrow
       no-break space). ESC/POS CP1252 cannot encode it and used to print
       `1?000` / `1?163` in the cash-drawer block. Keep the dashboard's
       formatting, but translate every Unicode spacing character to the plain
       ASCII space the printer supports. */
    var sourceFmt = o.fmt || function (n) { return String(Math.round(+n || 0)); };
    var f = function (n) { return String(sourceFmt(n)).replace(/[\s\u00A0\u202F]+/g, ' '); };
    var money = function (n) { return f(n) + ' ' + cur(); };
    var b = new Builder(paper).init();

    /* En-tête — l'identité du commerce et la journée décrite. */
    b.align('center').bold(true).size(2, 2).line(fit(o.shop || (r.store && r.store.name) || 'Kiwi', paper, 2)).size(1, 1);
    b.line(fit(o.title || 'RAPPORT JOURNALIER', paper)).bold(false);
    if (o.address || (r.store && r.store.location)) b.line(fit(o.address || r.store.location, paper));
    if (o.dateLabel) b.line(fit(o.dateLabel, paper));
    /* Une réimpression doit se voir : deux exemplaires du même Z qui circulent
       sans le dire, c'est une pièce comptable qu'on ne peut plus rapprocher. */
    if (o.copy) b.bold(true).line('·' + o.copy + '·').bold(false);
    b.align('left').line(rule(paper));

    if (o.openedLabel) b.line(row('Ouverture', o.openedLabel, paper));
    if (o.closedLabel) b.line(row('Fermeture', o.closedLabel, paper));
    if (r.openedBy) b.line(row('Ouvert par', r.openedBy, paper));
    if (r.closedBy) b.line(row('Fermé par', r.closedBy, paper));
    b.line(rule(paper));

    /* itemsOnly — « qu'est-ce que j'ai vendu aujourd'hui, et combien de chaque ».
       Le même document, amputé de tout ce qui n'est pas la marchandise : ni
       moyens de paiement, ni tiroir, ni net. C'est un ticket qu'on sort EN PLEIN
       SERVICE pour savoir s'il reste du tajine, pas une pièce comptable — et
       comme il ne porte pas le net, il ne peut pas être confondu avec le Z.
       Une variante du même encodeur plutôt qu'un second : deux mises en page
       pour un même tableau finissent toujours par diverger. */
    var itemsOnly = !!o.itemsOnly;

    /* Un restaurant qui livre (assets/delivery.js) : VENTES dit d'où vient le
       chiffre, PAIEMENTS comment il est réglé, toutes espèces ensemble. Sans
       livraison, le ticket ne change pas d'un octet. */
    var DZ = !itemsOnly && r.deliveries && typeof document !== 'undefined' ? (function (d) { try { document.dispatchEvent(new CustomEvent('kiwi-delivery-z', { detail: d })); } catch (_) {} return d.out || null; })({ op: 'view', report: r, lang: 'fr', labels: o.methodLabels }) : null;

    /* L'argent. */
    if (!itemsOnly) {
      b.line(row('Transactions', String(r.txns || 0), paper));
      /* Le titre suit ce que le chiffre contient : une créance dedans (livraison
         en compte, crédit) et « ENCAISSÉ » ment. On annonce FACTURÉ, on
         retranche, on redonne le net. Sans créance, sortie inchangée. */
      var recv = +r.receivable || 0;
      /* Un remboursement ne se range pas APRÈS le total : `gross` ne le porte
         pas, `methods` le porte déjà en négatif. Imprimé plus bas, le ticket
         annonçait « TOTAL ENCAISSÉ 12 651 » au-dessus d'un « Espèces 12 321 »
         · son propre détail démentait son propre total, à l'exact montant des
         remboursements, et le commerçant a passé la nuit à chercher les 330 MAD
         qui manquaient. La déduction remonte donc AVANT le total, et le total
         devient la somme de ce qui est listé dessous. Sans remboursement, pas
         un octet ne change. */
      var refundAmt = (r.refunds && r.refunds.count) ? (+r.refunds.amount || 0) : 0;
      var collected = Math.round((r.gross - refundAmt) * 100) / 100;
      var signed = function (n) { return (n < 0 ? '- ' : '') + money(Math.abs(n)); };
      if (DZ) DZ.sections.forEach(function (s) {
        b.line(rule(paper));
        b.align('center').bold(true).line(s.title.toUpperCase()).bold(false).align('left');
        s.lines.forEach(function (x) { b.bold(!!x.b).line(row(x.l, x.v == null ? '' : signed(x.v), paper, x.sub ? 2 : 0)).bold(false); });
        b.bold(true).line(row(s.total.l.toUpperCase(), signed(s.total.v), paper)).bold(false);
        s.after.forEach(function (x) { b.line(row(x.l, signed(x.v), paper, 2)); });
      });
      if (DZ) b.line(rule(paper));
      else {
      if (refundAmt) {
        b.line(row('Ventes brutes', money(r.gross), paper));
        b.line(row('Remboursements (' + r.refunds.count + ')', '- ' + money(refundAmt), paper));
      }
      b.bold(true).line(row(recv > 0 ? 'TOTAL FACTURÉ' : 'TOTAL ENCAISSÉ', money(collected), paper)).bold(false);
      var M = o.methodLabels || {};
      Object.keys(r.methods || {}).forEach(function (k) {
        if (!r.methods[k]) return;
        b.line(row('  ' + (M[k] || k), money(r.methods[k]), paper));
      });
      if (recv > 0) {
        b.line(row('dont à recevoir', '- ' + money(recv), paper));
        b.bold(true).line(row('NET ENCAISSÉ', money(Math.round((collected - recv) * 100) / 100), paper)).bold(false);
      }
      }
      if (r.basket) b.line(row('Ticket moyen', money(r.basket), paper));
      if (r.tips) b.line(row('Pourboires', money(r.tips), paper));
      if (r.discounts && r.discounts.amount) {
        b.line(row('Remises accordées', '- ' + money(r.discounts.amount), paper));
      }
      /* Hors du total encaissé, et imprimés quand même : un avoir sort de la
         marchandise sans faire sonner le tiroir. */
      if (r.avoirs && r.avoirs.used) {
        b.line(row('Réglé en avoir (' + (r.avoirs.usedCount || 0) + ')', money(r.avoirs.used), paper));
      }
      if (r.avoirs && r.avoirs.issued) {
        b.line(row('Avoirs émis (' + (r.avoirs.issuedCount || 0) + ')', money(r.avoirs.issued), paper));
      }
      /* Le détail par rayon compte ce qui a été vendu ; ce qui est revenu au
         magasin (retour ou échange) se dit ici, sinon le papier l'ignore. */
      if (+r.itemsReturned > 0) b.line(row('Pièces rendues ou échangées', String(+r.itemsReturned), paper));
      if (r.avoirs && r.avoirs.gifts) b.line(row('Cartes cadeaux vendues (' + (r.avoirs.giftsCount || 0) + ')', money(r.avoirs.gifts), paper));   // déjà dans le total encaissé
      if (r.acomptes && r.acomptes.received) b.line(row('Acomptes reçus', money(r.acomptes.received), paper));
      if (r.acomptes && r.acomptes.outstanding) b.line(row('Soldes restant à régler', money(r.acomptes.outstanding), paper));
      if (r.cancels) b.line(row('Annulations', String(r.cancels), paper));
    }

    /* Le détail. Sauté entièrement s'il n'y a rien à détailler — un titre
       « DÉTAIL » suivi du vide laisse croire à une panne. */
    if ((r.categories || []).length) {
      b.line(rule(paper));
      /* Sur le ticket « ventes par article » le détail EST le document : un
         second titre « DÉTAIL PAR CATÉGORIE » sous « VENTES PAR PLAT » répète
         l'en-tête sur un papier où chaque ligne coûte. */
      if (!itemsOnly) {
        b.align('center').bold(true).line(o.detailTitle || 'DÉTAIL PAR CATÉGORIE').bold(false).align('left');
      }
      /* « = 1 plats ». Le pluriel bâclé sur un total est exactement le détail qui
         fait douter des chiffres au-dessus. L'arabe ne marque pas le pluriel de
         la même façon : sans forme singulière fournie, on ne touche à rien. */
      var unit = function (n) {
        return (Math.abs(+n || 0) === 1 && o.unitWordOne) ? o.unitWordOne : (o.unitWord || 'articles');
      };
      r.categories.forEach(function (c) {
        b.bold(true).line(row(c.name, money(c.total), paper)).bold(false);
        (c.products || []).forEach(function (p) {
          b.line(row('  ' + p.qty + '× ' + p.name, money(p.total), paper));
        });
        b.line(row('  = ' + c.qty + ' ' + unit(c.qty), money(c.total), paper));
      });
      /* L'honnêteté du classement : si un tiers du chiffre n'a pas de panier
         détaillé, le détail ci-dessus n'est pas la journée entière et doit le
         dire au lieu d'avoir l'air complet. */
      if (r.coverage != null && r.coverage < 100) {
        b.line('* détail portant sur ' + r.coverage + '% du chiffre');
      }
      /* Le ticket « ventes par article » se ferme sur SON total à lui : combien
         de pièces sont sorties, pour combien. Sans cette ligne il s'arrêtait sur
         la dernière catégorie et n'avait pas l'air terminé. */
      if (itemsOnly) {
        var totQ = 0, totV = 0;
        r.categories.forEach(function (c) { totQ += (+c.qty || 0); totV += (+c.total || 0); });
        b.line(rule(paper));
        b.bold(true).line(row('TOTAL ' + String(o.unitWord || 'articles').toUpperCase(),
          totQ + ' · ' + money(totV), paper)).bold(false);
      }
    } else if (itemsOnly) {
      /* Rien à détailler : le dire, plutôt que de sortir un ticket vide qui
         ressemble à une panne d'imprimante. */
      b.line(rule(paper));
      b.align('center').line(o.noItemsWord || 'Aucun article détaillé').align('left');
    }

    if (itemsOnly) {
      b.align('center').feed(1).line('Kiwi · ' + (r.day || ''));
      b.cut();
      return b.bytes();
    }

    /* La TVA par taux, pour que le comptable passe la journée en écriture. */
    var vatBlock = vatBlockOf(r, o, money);
    if (vatBlock) {
      b.line(rule(paper));
      b.align('center').bold(true).line(vatBlock.title).bold(false).align('left');
      vatBlock.lines.forEach(function (l) { b.line(row(l[0], l[1], paper)); });
    }

    /* Le tiroir — la partie qu'on compte et qu'on signe. noDrawer : le Z des
       livraisons de la boutique, où rien n'entre au tiroir ni au terminal. */
    if (!o.noDrawer) {
    var cash = r.cash || {};
    b.line(rule(paper));
    b.align('center').bold(true).line(o.drawerTitle || 'TIROIR-CAISSE').bold(false).align('left');
    b.line(row("Fond d'ouverture", money(cash.opening), paper));
    b.line(row('Espèces encaissées', '+ ' + money(cash.sales), paper));
    if (cash.refunds > 0) b.line('  après ' + money(cash.refunds) + ' remboursés');   /* déjà déduits : dits, pas retranchés deux fois */
    var away = Math.round((+(r.methods || {}).cash || 0) * 100) - Math.round((+cash.sales || 0) * 100);   /* pris par une autre caisse, ou à un service déjà clôturé : le total du jour, lui, le compte */
    if (away > 0) b.line('  ' + money(away / 100) + ' hors de ce service');
    if (DZ) DZ.drawer(cash.sales).forEach(function (x) { b.line(row(x.l, money(x.v), paper, 2)); });
    if (cash.tips) b.line(row('Pourboires espèces', '+ ' + money(cash.tips), paper));
    (cash.movements || []).forEach(function (m) {
      b.line(row('  ' + (m.ts ? new Date(m.ts).toTimeString().slice(0, 5) + ' ' : '') + (m.reason || (m.type === 'in' ? 'Entrée' : 'Sortie')) + (m.who ? ' · ' + m.who : ''),
        (m.type === 'in' ? '+ ' : '- ') + money(m.amount), paper));
    });
    /* L'écart compté à une passation est dans l'attendu : on le dit, sinon le ticket ne s'additionne pas. */
    var hg = drawerGapOf(cash);
    if (hg) b.line(row('Écart à la passation', (hg > 0 ? '+ ' : '- ') + money(Math.abs(hg)), paper));
    /* Les espèces que la JOURNÉE doit laisser, fond d'ouverture à part :
       ventes en espèces moins les sorties (frais, fournisseur), plus les
       entrées. Demandé par un commerçant (29 nov.) : « 1 500 de ventes, 100 de
       frais, il me faut 1 400 attendus ». Le fond, lui, reste dans le tiroir. */
    var dayCash = Math.round(((+cash.expected || 0) - (+cash.opening || 0)) * 100) / 100;
    b.bold(true).line(row(o.dayCashWord || 'ESPÈCES DU JOUR', (dayCash < 0 ? '- ' : '') + money(Math.abs(dayCash)), paper)).bold(false);
    b.bold(true).line(row('ATTENDU EN CAISSE', money(cash.expected), paper)).bold(false);
    if (cash.counted != null) {
      b.line(row('Compté', money(cash.counted), paper));
      var e = cash.ecart || 0;
      b.bold(true).line(row('ÉCART', (e > 0 ? '+ ' : e < 0 ? '- ' : '') + money(Math.abs(e)), paper)).bold(false);
    } else {
      b.line(row('Compté', o.notCounted || 'non compté', paper));
    }

    /* Le Z du terminal est une source indépendante : le ticket nomme le côté
       qui porte l'écart, au lieu d'imprimer un nombre signé à interpréter. */
    var card = r.cardReconciliation || {}, kiwiCard = card.kiwi != null ? card.kiwi : (r.methods && r.methods.card);
    if (card.terminal != null || Math.round((+kiwiCard || 0) * 100)) {   /* ni vente carte ni Z recopié : rien à rapprocher, rien à imprimer */
    b.line(rule(paper));
    b.align('center').bold(true).line(o.cardTitle || 'RAPPROCHEMENT CARTE').bold(false).align('left');
    b.line(row('Kiwi', money(kiwiCard), paper));
    if (card.terminal == null) {
      b.line(row('Z terminal', o.notEntered || 'non saisi', paper));
    } else {
      b.line(row('Z terminal', money(card.terminal), paper));
      var cg = +card.gap || 0;
      var cv = cg === 0 ? (o.cardMatched || 'RAPPROCHÉ')
        : (cg > 0 ? 'TERMINAL + ' : 'KIWI + ') + money(Math.abs(cg));
      b.bold(true).line(row('RÉSULTAT', cv, paper)).bold(false);
    }
    }
    }

    /* Le net ferme le ticket : c'est le chiffre qu'on reporte. */
    b.line(rule(paper));
    b.bold(true).size(1, 2).line(row(o.netLabel || 'NET DU JOUR', money(r.net), paper)).size(1, 1).bold(false);

    /* Les passations et les réouvertures — la trace, en petit, tout en bas. */
    if ((r.handovers || []).length) {
      b.line(rule(paper));
      (r.handovers || []).forEach(function (h) {
        b.line(row((o.handoverWord || 'Passation') + ' ' + h.from + ' > ' + h.to, f(h.ecart), paper));
      });
    }
    if ((r.closedCount || 0) > 1) {
      b.line(rule(paper));
      b.line((o.reopenWord || 'Clôture n°') + ' ' + r.closedCount);
    }

    b.align('center').feed(1).line('Kiwi · ' + (r.day || ''));
    b.cut();
    return b.bytes();
  }

  function testSlip(o) {
    o = o || {}; var paper = o.paper || '80';
    var b = new Builder(paper).init();
    b.align('center').bold(true).size(2, 2).line('Kiwi').size(1, 1).bold(false);
    b.line('Test d’impression').line(rule(paper));
    b.align('left');
    b.line(row('Imprimante', o.ip || '', paper));
    b.line(row('Largeur', paper + ' mm', paper));
    b.line(rule(paper));
    b.line('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    b.line('0123456789  éèàçùâêîôû €');
    b.feed(1).align('center').barcode('2000000000015', { format: 'ean13', height: 60 });
    b.feed(1).line('Imprimante connectée ✓');
    b.cut();
    return b.bytes();
  }

  window.KiwiEscPos = {
    builder: function (paper) { return new Builder(paper); },
    setCurrency: function (sym) { currency = String(sym || 'MAD').slice(0, 4); },
    needsRaster: needsRaster,
    /* Lignes que ce ticket n'a pas pu dessiner (arabe sans canvas) : 0 = tout
       le texte sortira lisible. */
    unsupportedLines: function (bytes) { return (bytes && bytes.unsupportedLines) | 0; },
    encodeCp1252: encodeCp1252,
    toB64: toB64,
    receipt: receipt,
    kitchenTicket: kitchenTicket,
    label: label,
    dayReport: dayReport,
    vatBlock: vatBlockOf, drawerGap: drawerGapOf,
    testSlip: testSlip,
    /* Single source of truth for the settings dropdown, so the widths the owner
     * can pick and the widths the encoder knows how to lay out can never drift. */
    paperWidths: [
      { value: '80', label: '80 mm (standard)' },
      { value: '58', label: '58 mm' },
      { value: '57', label: '57 mm' },
      { value: '76', label: '76 mm (matricielle / cuisine)' },
      { value: '110', label: '110 mm (large)' },
      { value: '112', label: '112 mm (large)' },
      { value: '44', label: '44 mm (étiquettes)' },
    ],
    paperCols: cols,
  };
})();
