/* Kiwi · les logos des réseaux sur le reçu · KiwiReceipt.ext.social
 *
 * Mabs Outfitters, 28 nov. 2026 : la ligne « Réseaux sociaux » du reçu
 * (« Facebook, Instagram & TikTok @mabs.outfitters ») imprime « Suivez-nous »,
 * puis les logos des réseaux nommés, puis le @compte en grand. receipt.js est à
 * son plafond de taille : il appelle ces trois fonctions sur ses lignes déjà
 * là, et sans ce fichier il imprime les noms en texte comme avant.
 *
 * Les formes sont celles de Simple Icons (CC0, simpleicons.org). Pour la tête
 * thermique, chaque logo est déjà tramé en bandes ESC * 33 (24 points) :
 * aucune toile au moment d'imprimer, et un test node lit les octets exacts.
 * tools/build-receipt-social-icons.mjs refait les trames depuis ces tracés.
 */
(function () {
  'use strict';
  var K = window.KiwiReceipt;
  if (!K || !K.ext) return;

  var PATHS = {
    facebook: 'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z',
    instagram: 'M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077',
    tiktok: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
  };
  var NAMES = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok' };
  /* Le pied « contact » (Mabs, 29 nov. 2026) : WhatsApp (Simple Icons, CC0) et
     téléphone (Material Symbols « call », Apache 2.0, assets/icons/material).
     Chaque numéro sur sa ligne, son icône devant, sur la même ligne de texte. */
  var CONTACT = {
    whatsapp: { box: '0 0 24 24', d: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z' },
    phone: { box: '0 -960 960 960', d: 'M798-120q-125 0-247-54.5T329-329Q229-429 174.5-551T120-798q0-18 12-30t30-12h162q14 0 25 9.5t13 22.5l26 140q2 16-1 27t-11 19l-97 98q20 37 47.5 71.5T387-386q31 31 65 57.5t72 48.5l94-94q9-9 23.5-13.5T670-390l138 28q14 4 23 14.5t9 23.5v162q0 18-12 30t-30 12ZM241-600l66-66-17-94h-89q5 41 14 81t26 79Zm358 358q39 17 79.5 27t81.5 13v-88l-94-19-67 67ZM241-600Zm358 358Z' },
  };
  var CONTACT_NAMES = { whatsapp: 'WhatsApp', phone: 'Téléphone' };

  /* SMALL_BITMAPS (tools/build-receipt-social-icons.mjs) */
  var SSIZE = 24;
  var SBITS = {
    facebook: '003e0001ff8007ffe00ffff01ffff83ffffc3ffffc7ff0fe7ff0fefe0000fc0000f80000f80000f800007070ff70f0fe70f0fe38fffe3ffffc1ffff80ffff007ffe003ff80007c00',
    instagram: '07ffe01ffff838001c600006600006c00003c03c03c0ff03c1c383c18183c300c3c300c3c300c3c300c3c18183c1c383c0ff03c43c03ce000364000660000638001c1ffff807ffe0',
    tiktok: '0000000000000007f0000ff8001ffc003ffe003e1e007c0f00780f00780f00000f00001e00003efffffcfffff8fffff07f00001f000007800007800003c00003c000000000000000',
  };
  /* /SMALL_BITMAPS */
  /* CONTACT_BITMAPS (tools/build-receipt-social-icons.mjs) */
  var CSIZE = 24;
  var CBITS = {
    whatsapp: '003c0001ff8f0783fe0e004618000630000630e00c61f80661fc06c0ce02c00602c00303c00183c0018340038640038660038630010c30001c1800180e00700781e003ff80007c00',
    phone: '0000000000000000000f00001fc00019f0001878001cce001f87000103800001800000c00000600000600000f00001b00003100001180001180001f80001f0000000000000000000',
  };
  /* /CONTACT_BITMAPS */

  var GAP = 16;   // points entre deux logos (2 mm)
  var WORD = /\b(facebook|fb|instagram|insta|ig|tik\s?tok)\b/gi;
  var JOIN = /^(?:[\s&+\/,·|•:–-]|\bet\b|\band\b|\by\b|و)*$/i;
  var keyOf = function (w) { w = w.toLowerCase().replace(/\s/g, ''); return w === 'fb' ? 'facebook' : (w === 'insta' || w === 'ig') ? 'instagram' : w; };

  K.ext.social = {
    /* « Facebook, Instagram & TikTok » → names [facebook, instagram, tiktok], left ''.
       Ce qui n'est ni un réseau ni un mot de liaison reste dans left (« Suivez-nous · left »). */
    parse: function (rest) {
      var names = [];
      var left = String(rest || '').replace(WORD, function (w) { var k = keyOf(w); if (names.indexOf(k) < 0) names.push(k); return ' '; });
      left = JOIN.test(left) ? '' : left.replace(/\s+/g, ' ').replace(/^[\s&+\/,·|•:–-]+|[\s&+\/,·|•:–-]+$/g, '').trim();
      return { names: names, left: left };
    },
    /* Une rangée de logos centrée (le pied est déjà en align center), en bandes ESC * 33.
       Mabs, 7 déc. 2026 : les logos de 48 points (6 mm) étaient trop gros ; le pied
       prend les petits de 24 points (3 mm), ceux de la ligne sous le nom. */
    escpos: function (names) {
      var list = (names || []).filter(function (k) { return SBITS[k]; });
      if (!list.length) return [];
      var w = list.length * SSIZE + (list.length - 1) * GAP;
      var cols = list.map(function (k) { var h = SBITS[k], a = []; for (var i = 0; i < h.length; i += 2) a.push(parseInt(h.substr(i, 2), 16)); return a; });
      var out = [0x1B, 0x33, 24];
      for (var band = 0; band < SSIZE / 24; band++) {
        out.push(0x1B, 0x2A, 33, w & 255, (w >> 8) & 255);
        cols.forEach(function (a, n) {
          if (n) for (var g = 0; g < GAP * 3; g++) out.push(0);
          var from = band * SSIZE * 3; for (var j = from; j < from + SSIZE * 3; j++) out.push(a[j]);
        });
        out.push(0x0A);
      }
      out.push(0x1B, 0x32);
      return out;
    },
    /* La même rangée pour l'aperçu et l'impression navigateur. */
    html: function (names) {
      var list = (names || []).filter(function (k) { return PATHS[k]; });
      if (!list.length) return '';
      return '<div class="kr-c kr-icons" style="display:flex;justify-content:center;gap:2mm;margin:1.2mm 0 .8mm">' + list.map(function (k) {
        return '<svg role="img" aria-label="' + NAMES[k] + '" viewBox="0 0 24 24" width="12" height="12" style="width:3.2mm;height:3.2mm"><path fill="currentColor" d="' + PATHS[k] + '"/></svg>';
      }).join('') + '</div>';
    },
    /* Sous le nom du commerce (socialAt 'top', Vogue Home, 5 déc. 2026) : une seule
       ligne de texte, les petits logos de 24 points devant le @compte, à la taille
       du texte. lead() ouvre la ligne (interligne + logos) ; receipt.js écrit le
       @compte avec line() puis rétablit l'interligne (ESC 2). */
    lead: function (names) {
      var list = (names || []).filter(function (k) { return SBITS[k]; });
      var out = [0x1B, 0x33, 26];
      list.forEach(function (k, n) {
        var h = SBITS[k];
        if (n) out.push(0x20);
        out.push(0x1B, 0x2A, 33, SSIZE & 255, (SSIZE >> 8) & 255);
        for (var i = 0; i < h.length; i += 2) out.push(parseInt(h.substr(i, 2), 16));
      });
      if (list.length) out.push(0x20, 0x20);
      return out;
    },
    /* La même ligne, dessinée d'un bloc (mise en page « épurée »). L'imprimante de Vogue
       Home laisse en blanc un logo posé sur une ligne de texte (ticket 12771), mais sort
       très bien le grand logo : des bandes ESC * 33 seules sur leur ligne. null sans toile
       ou si le @compte déborde : receipt.js revient à lead(). */
    leadRaster: function (names, handle, dots) {
      try {
        var list = (names || []).filter(function (k) { return PATHS[k]; }), H = 48, I = 32;
        if (!list.length || typeof document === 'undefined' || typeof Path2D === 'undefined') return null;
        var c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), F = '700 27px "Inter Tight", Arial, sans-serif';
        if (!x) return null;
        x.font = F; var W = Math.ceil(list.length * (I + 10) + x.measureText(handle).width) + 2;
        if (!(W > I && W <= (dots || 576) - 16)) return null;
        c.width = W; c.height = H; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#000';
        list.forEach(function (k, n) { x.save(); x.translate(n * (I + 10), (H - I) / 2); x.scale(I / 24, I / 24); x.fill(new Path2D(PATHS[k])); x.restore(); });
        x.font = F; x.textBaseline = 'middle'; x.fillText(handle, list.length * (I + 10), H / 2 + 1);
        var px = x.getImageData(0, 0, W, H).data, out = [0x1B, 0x33, 24];
        for (var y = 0; y < H; y += 24) {
          out.push(0x1B, 0x2A, 33, W & 255, (W >> 8) & 255);
          for (var i = 0; i < W; i++) for (var s = 0; s < 3; s++) { var b = 0; for (var q = 0; q < 8; q++) if (px[((y + s * 8 + q) * W + i) * 4] < 150) b |= 0x80 >> q; out.push(b); }
          out.push(0x0A);
        }
        return out.concat([0x1B, 0x32]);
      } catch (_) { return null; }
    },
    /* Le @compte à écrire sous le nom ; en mise en page « épurée », le logo tient lieu de @. */
    handle: function (so, doc) { var h = so.handle || doc.foot.social; return doc.layout === 'clean' && so.names && so.names.length ? h.replace(/^@/, '') : h; },
    leadHtml: function (names, handle) {
      var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
      return '<div class="kr-c kr-sm" style="display:flex;justify-content:center;align-items:center;gap:1.2mm;font-weight:700;margin:.4mm 0 .8mm">' + (names || []).filter(function (k) { return PATHS[k]; }).map(function (k) {
        return '<svg role="img" aria-label="' + NAMES[k] + '" viewBox="0 0 24 24" width="12" height="12" style="width:3.2mm;height:3.2mm"><path fill="currentColor" d="' + PATHS[k] + '"/></svg>';
      }).join('') + '<span>' + esc(handle) + '</span></div>';
    },
    names: function (k) { return NAMES[k] || k; },
    /* L'éditeur du reçu (receipt-ui.js) : les réseaux qu'on peut cocher, et leur logo seul. */
    keys: function () { return Object.keys(PATHS); },
    icon: function (k) { return PATHS[k] ? '<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="' + PATHS[k] + '"/></svg>' : ''; },
    /* WhatsApp puis téléphone : une icône de 24 points (ESC * 33, une bande)
       suivie du numéro en gras sur la MÊME ligne, centrée par l'alignement du pied. */
    contact: {
      rows: function (foot) {
        return [['whatsapp', foot && foot.whatsapp], ['phone', foot && foot.phone]]
          .map(function (r) { return [r[0], String(r[1] || '').replace(/[^\x20-\x7E]/g, '').trim()]; })
          .filter(function (r) { return r[1]; });
      },
      escpos: function (foot) {
        var rows = this.rows(foot);
        if (!rows.length) return [];
        var out = [0x1B, 0x33, 26];
        rows.forEach(function (r) {
          var h = CBITS[r[0]];
          if (h) {
            out.push(0x1B, 0x2A, 33, CSIZE & 255, (CSIZE >> 8) & 255);
            for (var i = 0; i < h.length; i += 2) out.push(parseInt(h.substr(i, 2), 16));
            out.push(0x20, 0x20);
          } else {
            var word = r[0] === 'phone' ? 'Tel ' : 'WhatsApp ';
            for (var c = 0; c < word.length; c++) out.push(word.charCodeAt(c));
          }
          out.push(0x1B, 0x45, 1);
          for (var j = 0; j < r[1].length; j++) out.push(r[1].charCodeAt(j));
          out.push(0x1B, 0x45, 0, 0x0A);
        });
        out.push(0x1B, 0x32);
        return out;
      },
      html: function (foot) {
        var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
        return this.rows(foot).map(function (r) {
          var ic = CONTACT[r[0]];
          return '<div class="kr-c kr-contact" style="display:flex;justify-content:center;align-items:center;gap:1.6mm;margin:.5mm 0;font-weight:700">'
            + '<svg role="img" aria-label="' + CONTACT_NAMES[r[0]] + '" viewBox="' + ic.box + '" width="14" height="14" style="width:3.6mm;height:3.6mm"><path fill="currentColor" d="' + ic.d + '"/></svg>'
            + '<span>' + esc(r[1]) + '</span></div>';
        }).join('');
      },
    },
  };
})();
