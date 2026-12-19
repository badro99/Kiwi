/* assets/admin/console-board.js · « Le dernier ticket », le tableau des départs de la console.
   Une ligne par établissement, un ticket par ligne : il est à droite quand la boutique vient
   de vendre, il recule avec le temps, il revient à droite à la vente suivante. Aucune courbe
   inventée, aucun battement : la seule donnée est l'heure de la dernière vente reçue.
   Pur (ni réseau, ni horloge, ni texte) sauf `morph`, qui recopie un nouveau rendu dans la page
   sans la reconstruire : le focus, le défilement et un volet ouvert restent, et un ticket
   glisse au lieu de sauter. tools/console-board-test.mjs. */
(function(root, factory){
  var board = factory();
  if (typeof module === 'object' && module.exports) module.exports = board;
  else root.KiwiConsoleBoard = board;
})(typeof window === 'object' ? window : globalThis, function(){
  'use strict';
  var MIN = 60000, H = 60 * MIN, D = 24 * H;
  /* Cinq bandes de même largeur ; à l'intérieur le ticket avance en continu. */
  var BANDS = [[0, 15 * MIN], [15 * MIN, H], [H, 6 * H], [6 * H, D]];
  var GUIDES = [.2, .4, .6, .8], PATH = 'M4 .5H54A3.5 3.5 0 0 1 57.5 4V7.5A3.5 3.5 0 0 0 57.5 14.5V18A3.5 3.5 0 0 1 54 21.5H4A3.5 3.5 0 0 1 .5 18V14.5A3.5 3.5 0 0 0 .5 7.5V4A3.5 3.5 0 0 1 4 .5Z';
  /* 1 = maintenant, 0 = deux semaines et plus, ou jamais. */
  function place(age){
    if (!(age >= 0)) return age < 0 ? 1 : 0;
    for (var i = 0; i < BANDS.length; i++) if (age < BANDS[i][1]) return 1 - .2 * (i + (age - BANDS[i][0]) / (BANDS[i][1] - BANDS[i][0]));
    return Math.max(0, .2 * (1 - Math.log(age / D) / Math.log(14)));
  }
  function tone(age){ return !(age >= 0) && !(age < 0) ? 'never' : age < 15 * MIN ? 'now' : age < H ? 'hour' : age < 6 * H ? 'day' : age < D ? 'old' : 'cold'; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function at(x){ return 'inset-inline-start:calc(' + x.toFixed(4) + '*(100% - 58px)'; }
  var LEVEL = { bad:'error', warn:'warning' };
  /* rows : {merchant, name, level, last, amount, sold, tab, tip:[…], label}. t : les mots, déjà traduits. */
  function html(rows, now, t){
    var guides = GUIDES.map(function(x, i){ return '<i style="' + at(x) + ' + 29px)"></i>'; }).join('');
    return '<div class="lt-head"><h3 title="' + esc(t.hint) + '">' + esc(t.title) + '</h3><p>' + esc(t.count) + '</p></div>'
      + '<div class="lt-axis" aria-hidden="true"><span></span><div>' + GUIDES.map(function(x, i){ return '<b style="' + at(x) + ' + 29px)">' + esc(t.axis[i]) + '</b>'; }).join('') + '<b class="now">' + esc(t.axis[4]) + '</b></div><span>' + esc(t.amount) + '</span></div>'
      + '<div class="lt-rows">' + rows.map(function(r){
        var age = r.last ? now - r.last : NaN, x = place(age);
        return '<button type="button" class="lt-row l-' + esc(r.level) + (r.sold ? ' sold' : '') + '" data-key="lt-' + esc(r.merchant) + '" data-op="merchant" data-value="' + esc(r.merchant) + '" data-tab="' + esc(r.tab) + '">'
          + '<span class="lt-name">' + (LEVEL[r.level] ? '<i class="lt-ic ' + LEVEL[r.level] + '"></i>' : '') + '<bdi>' + esc(r.name) + '</bdi></span>'
          + '<span class="lt-track">' + guides + '<span class="lt-trail" style="' + at(x) + ' + 58px)"></span>'
          + '<span class="lt-ticket t-' + tone(age) + '" style="' + at(x) + ')"><svg viewBox="0 0 58 22" aria-hidden="true"><path d="' + PATH + '"/></svg><bdi>' + esc(r.age) + '</bdi></span></span>'
          + '<span class="lt-amount"><bdi>' + esc(r.amount) + '</bdi></span>'
          + (r.tip && r.tip.length ? '<span class="lt-tip" aria-hidden="true">' + r.tip.map(function(line, i){ return '<span' + (i < (r.bad || 0) ? ' class="bad"' : '') + '>' + esc(line) + '</span>'; }).join('') + '</span>' : '')
          + '<span class="lt-sr">' + esc(r.label) + '</span></button>';
      }).join('') + '</div>' + (rows.length > 6 ? '<button type="button" class="lt-all" data-op="all-tickets">' + esc(t.all) + '</button>' : '');
  }

  /* ── Recopie d'un rendu ────────────────────────────────────────────────── */
  function keyOf(n){ return n.nodeType === 1 ? n.getAttribute('data-key') || n.id || '' : ''; }
  function same(a, b){ return a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b); }
  function sync(a, b){
    if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    var i, list = a.attributes;
    for (i = list.length - 1; i >= 0; i--) { var name = list[i].name; if (!b.hasAttribute(name) && !(name === 'open' && a.nodeName === 'DETAILS')) a.removeAttribute(name); }
    for (i = 0; i < b.attributes.length; i++) { var at = b.attributes[i]; if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value); }
    children(a, b);
  }
  function children(host, next){
    var cur = host.firstChild, want = next.firstChild;
    while (want) {
      var following = want.nextSibling, found = cur;
      while (found && !same(found, want)) found = keyOf(want) ? found.nextSibling : null;
      if (found) { if (found !== cur) host.insertBefore(found, cur); else cur = cur.nextSibling; sync(found, want); }
      else host.insertBefore(want, cur);
      want = following;
    }
    while (cur) { var gone = cur; cur = cur.nextSibling; host.removeChild(gone); }
  }
  function morph(host, markup){
    if (!host.firstChild) { host.innerHTML = markup; return; }
    var box = host.ownerDocument.createElement('template'); box.innerHTML = markup;
    children(host, box.content);
  }
  return { place:place, tone:tone, html:html, morph:morph };
});
