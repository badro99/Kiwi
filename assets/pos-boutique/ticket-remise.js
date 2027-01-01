/* La remise de TICKET et le libellé du bouton « Clientes » du pied 2027,
 * sortis de sales.js (plafond de taille, tools/file-size-ratchet-test.mjs).
 * Rien n'est importé : sales.js passe ses propres fonctions, donc c'est SON
 * code qui tourne (openApprove, le rendu, le propriétaire du ticket). */
import { spreadTicket, maxPct, floorUnit } from './bargain.js?v=3';
import { mountBargain } from './bargain-ui.js?v=4';

import { walkIn } from './market.js?v=69';
export function ticketRemise(d) {
  const { state, root, $, $$, tr, icons, toast, clById, firstName, ticketOwner,
    renderTicket, renderGrid, renderBadges, openVeil, closeVeil, openApprove } = d;

  /* Le nom porté par le bouton « Clientes » du pied 2027. */
  function ticketClientLabel(t) {
    if (!t.client) return tr('Clients');
    if (t.client === 'passage') return tr(walkIn());
    const c = clById(t.client);
    return c && c.name ? firstName(c.name) || c.name : tr('Clients');
  }

  /* ---------- la remise de TICKET (pied 2027) ---------- */
  /* Le restaurant a « Remise » au pied de l'addition ; la boutique ne l'avait
     qu'à l'article, dans la feuille d'ajout, donc une ligne déjà au ticket ne
     pouvait plus être remisée (propriétaire, 2026-10-28). Ce choisisseur ne
     fabrique AUCUN chemin d'argent neuf : il repose le pourcentage sur chaque
     ligne, là où il vivait déjà, derrière le même portier gérante
     (openApprove) et la même liste de taux (KiwiDiscountPolicy).

     Le drapeau de peau ne se lit PAS ici : il appartient au fichier du métier
     (pos-boutique.js, bqKitSkin) et descend par import — boutique-2027-test
     l'exige, pour qu'une seule ligne au monde décide si la peau est là. */
  /* `only` : l'index d'UNE ligne. Un article scanné arrive au ticket sans
     passer par la feuille (et ses remises) : il n'avait plus aucun moyen
     d'être remisé (propriétaire, 2026-11-24). Le bouton « Remise » de la
     ligne ouvre ce même choisisseur, limité à elle. */
  function openTicketRemise(only) {
    const t = state.ticket;
    if (!t.lines.length) return;
    const one = Number.isInteger(only) && t.lines[only] ? only : null;
    const mine = one === null ? t.lines : [t.lines[one]];
    window.KiwiDiscountPolicy?.refresh?.(); // the owner may have lowered the allowed percentages
    const pcts = (window.KiwiDiscountPolicy?.percentages(d.bqKey()) || [5, 10, 15, 20]).filter((p) => p > 0);
    const cur = mine.every((l) => l.remise === mine[0].remise && !(l.agreed > 0)) ? (mine[0].remise || 0) : null;
    const apply = (pct, quiet) => {
      if (one === null) ticketOwner.discountAllLines(t, pct); else ticketOwner.discountLine(t, one, pct);
      renderTicket(); renderGrid(); renderBadges(); icons();
      if (!quiet) toast(pct >= 100 ? tr('Article offert') : pct ? tr('Remise') + ' −' + pct + ' %' : tr('Remise supprimée'));
    };
    const el = $('#bq-approvem', root);
    /* Le squelette d'abord, les mots ensuite, chacun par tr() : aucune
       phrase n'est collée dans le gabarit. */
    el.innerHTML = '<button class="bq-modal-x" data-bq-close><i data-icon="close"></i></button>'
      + '<h3 class="modal-title"></h3><div class="bq-bargain" id="bq-tkrem-bargain"></div>'
      + '<div class="bq-sheet-foot" id="bq-tkrem-foot" hidden><button class="bq-btn primary" id="bq-tkrem-apply" disabled></button></div>';
    $('.bq-modal-x', el).setAttribute('aria-label', tr('Fermer'));
    $('.modal-title', el).textContent = one === null ? tr('Remise sur le ticket') : tr('Remise') + ' · ' + (d.nameOf ? d.nameOf(t.lines[one]) : '');
    /* « Kolchi b 500 » : le total convenu ou les dirhams retirés du ticket,
       répartis sur les pièces par spreadTicket (bargain.js), derrière le même
       accord gérante que le pourcentage. */
    const rows = t.lines.map((ln, i) => ({ key: i, base: d.pieceBase(ln), qty: ln.qty })).filter((r) => one === null || r.key === one);
    /* Le ticket tel qu'il est : une remise déjà donnée à une ligne compte.
       « −100 MAD » se retire de CE total, pas du prix affiché (audit téléphone,
       2026-12-01 : ligne à −10 % puis −100 MAD au ticket remontait le total).
       La répartition reste sur les prix affichés, donc le plafond gérante tient. */
    const now = d.pieceNow || d.pieceBase;
    const Tnow = Math.round(t.lines.reduce((s, ln, i) => s + (one === null || i === one ? Math.round(now(ln) * 100) * ln.qty : 0), 0)) / 100;
    /* -n % sur chaque ligne telle qu'elle est (sa remise garde sa place) ; si une
       pièce tombait sous son prix minimum, la répartition du total reprend. */
    const stackPct = (pct, cap) => {
      const each = t.lines.map((ln, i) => ({ key: i, qty: ln.qty, base: d.pieceBase(ln), agreed: Math.round(now(ln) * (100 - pct)) / 100 })).filter((a) => now(t.lines[a.key]) > 0);
      if (each.length && each.every((a) => a.agreed > 0 && a.agreed >= floorUnit(a.base, cap))) return { assign: each.map(({ key, qty, agreed }) => ({ key, qty, agreed })) };
      return spreadTicket(rows, Math.round(Tnow * (100 - pct)) / 100, cap);
    };
    let last = null;
    mountBargain($('#bq-tkrem-bargain', el), {
      tr, fmt: d.fmt, base: Tnow,
      chipsHTML: '<div class="bq-chips" id="bq-tkrem-chips"></div>',
      evaluate: (mode, value) => {
        const target = mode === 'price' ? value : Math.round((Tnow - value) * 100) / 100;
        if (!(target > 0)) return { error: 'floor', floor: spreadTicket(rows, 0.01, maxPct(pcts)).floor || 0 };
        const r = spreadTicket(rows, target, maxPct(pcts));
        /* Sous le prix minimum : « Appliquer quand même », derrière l'accord
           gérante ; chaque pièce garde au moins un centime. */
        if (r.error === 'floor') {
          const f = spreadTicket(rows, target, 99.99);
          return f.error ? r : { ...r, forced: { after: target, cut: Math.round((Tnow - target) * 100) / 100, assign: f.assign } };
        }
        return r.error ? r : { after: target, cut: Math.round((Tnow - target) * 100) / 100, assign: r.assign };
      },
      onChange: (r) => {
        last = r;
        $('#bq-tkrem-foot', el).hidden = r.mode === 'pct';
        const btn = $('#bq-tkrem-apply', el);
        const forced = r.error === 'floor' && r.res && r.res.forced;
        btn.disabled = !r.ok && !forced;
        btn.textContent = r.ok ? tr('Appliquer') + ' · ' + d.fmt(r.res.after)
          : forced ? tr('Appliquer quand même') + ' · ' + d.fmt(forced.after) : tr('Appliquer');
      },
    });
    $('#bq-tkrem-apply', el).textContent = tr('Appliquer');
    $('#bq-tkrem-apply', el).onclick = () => {
      const r0 = last;
      const forced = r0 && r0.error === 'floor' && r0.res && r0.res.forced;
      if (!r0 || (!r0.ok && !forced)) return;
      const r = forced ? { ...r0, res: forced } : r0;
      const agree = () => {
        closeVeil('#bq-approve-veil');
        ticketOwner.agreeTicket(t, r.res.assign);
        renderTicket(); renderGrid(); renderBadges(); icons();
        toast(tr('Prix convenu') + ' ' + d.fmt(r.res.after));
      };
      if (t.remiseAuth) { agree(); return; }
      openApprove(0, agree, { mode: r.mode, value: r.value, label: tr('Prix convenu') + ' ' + d.fmt(r.res.after), cut: d.fmt(r.res.cut) });
    };
    /* « Offert » (100 %) : la pièce sort du stock et du journal à 0 MAD, avec
       sa valeur dans la remise ; un ticket entièrement offert s'enregistre
       en vente « Offerte » (pos-boutique.js › checkout). Visible sans liste du patron, ou si sa liste porte 100 %. */
    const pol = window.KiwiDiscountPolicy; [0].concat(pcts.filter((p) => p < 100), !pol?.configured?.(d.bqKey()) || pol.allowed(100, d.bqKey()) ? [100] : []).forEach((r) => {
      const b = document.createElement('button');
      b.className = 'bq-chip' + (cur === r ? ' on' : '') + (r === 100 ? ' bq-chip-offer' : '');
      b.dataset.bqTkrem = String(r);
      b.textContent = r === 100 ? tr('Offert') : r ? '−' + r + ' %' : tr('Sans');
      $('#bq-tkrem-chips', el).appendChild(b);
    });
    openVeil('#bq-approve-veil');
    icons();
    $$('[data-bq-close]', el).forEach((b) => { b.onclick = () => closeVeil('#bq-approve-veil'); });
    $('#bq-tkrem-chips', el).onclick = (e) => {
      const b = e.target.closest('[data-bq-tkrem]');
      if (!b) return;
      const pct = parseInt(b.dataset.bqTkrem, 10) || 0;
      /* Un pourcentage au ticket quand une ligne est déjà remisée s'AJOUTE :
         −5 % du total du moment, réparti en prix convenus (sinon −20 % sur
         une ligne puis −5 % au ticket rendait 15 % au client). « Sans » et
         « Offert » gardent leur sens : tout retirer, tout offrir. */
      const stacked = one === null && pct > 0 && pct < 100 && t.lines.some((l) => +l.remise > 0 || +l.agreed > 0);
      if (stacked) {
        const r = stackPct(pct, maxPct(pcts));
        if (r.error) { toast(r.error === 'floor' ? tr('Prix minimum') + ' ' + d.fmt(r.floor) : tr('Montant non valide')); return; }
        const agree = () => {
          closeVeil('#bq-approve-veil');
          ticketOwner.agreeTicket(t, r.assign);
          renderTicket(); renderGrid(); renderBadges(); icons();
          toast(tr('Remise') + ' −' + pct + ' %');
        };
        if (t.remiseAuth) { agree(); return; }
        openApprove(pct, agree);
        return;
      }
      /* Retirer la remise n'a jamais demandé d'accord ; l'accorder, si. */
      if (!pct || (t.remiseAuth && pct < 100)) { closeVeil('#bq-approve-veil'); apply(pct); return; }
      openApprove(pct, () => { closeVeil('#bq-approve-veil'); apply(pct, true); });   // openApprove dit déjà « Remise −n % »
    };
  }

  return { ticketClientLabel, openTicketRemise };
}
