/* Hotel · calendriers OTA. Corps recopiés sans modification. */
window.__kiwiHotelInternal.define('channels', (scope) => {
  'use strict';
  const { CHANNELS, DIRECT_TREND, MAD, cuChannelState, cuMerchantSlug, cuStarter, cuState, donutCss, esc, hxLocale, rerender, toast, tx, txk } = scope;
  function canauxBody() {
    const totFee = CHANNELS.reduce((a, c) => a + c.fee, 0);
    const donutParts = CHANNELS.map((c) => ({ pct: c.pct, color: c.color }));
    const rows = CHANNELS.map((c) => `<div class="r">
      <span class="sw" style="background:${c.color};"></span>
      <span>${c.label}<div style="font-size:12px;color:var(--n-500);">${c.nights} nuitées · ${MAD(c.rev)}</div></span>
      <span class="pc">${c.pct} %</span>
      <span class="am">${c.fee ? '−' + MAD(c.fee) : '0 MAD'}</span>
    </div>`).join('');
    const trend = DIRECT_TREND.map((v, i) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;">
      <div style="width:100%;max-width:34px;height:${v * 2.6}px;background:${i === DIRECT_TREND.length - 1 ? 'var(--atlas)' : 'var(--n-200)'};border-radius:6px 6px 0 0;align-self:center;"></div>
      <span style="font-size:12px;font-family:var(--mono);color:var(--n-500);">${['J', 'F', 'M', 'A', 'M', 'J'][i]}</span>
    </div>`).join('');
    return `<div class="hx-page">
      <div class="hx-content" data-zone="content">
      <div class="hx-row r-21">
        <div class="kpg-card">
          <div class="kpg-card-head hx-sec-head"><h2>Mix canaux · nuitées 30 jours</h2><span>547 nuitées vendues</span></div>
          <div class="hx-donut-wrap">
            <div class="hx-donut" style="${donutCss(donutParts)}"><div class="ctr"><b>54 %</b><span>Booking</span></div></div>
            <div class="hx-dlg">${rows}
              <div class="r" style="border-top:1px solid var(--n-200);padding-top:8px;margin-top:2px;">
                <span></span><span style="font-weight:600;color:var(--ink);">Commissions payées · 30 j</span><span></span>
                <span class="am" style="color:var(--danger);">−${MAD(totFee)}</span>
              </div>
            </div>
          </div>
        </div>
        <section class="kpg-card hx-bleed">
          <div class="lbl">La morsure Booking · 30 jours</div>
          <div class="big">−${MAD(56180)}</div>
          <div class="sub">17 % de commission sur 295 nuitées. La même Confort Médina à 950 MAD vous laisse
            <b style="color:var(--ink);">788,50 MAD via Booking</b>, et <b style="color:var(--atlas);">950 MAD en direct</b>.</div>
          <div style="margin-top:14px;">
            <div class="hx-bleed-row"><div>1 séjour direct de 3 nuits<div class="nt">au lieu de Booking</div></div><span class="am up">+484 MAD</span></div>
            <div class="hx-bleed-row"><div>22 clients fidèles encore sur OTA<div class="nt">relance « revenez en direct −10 % »</div></div><span class="am up">+4 100 MAD / mois</span></div>
          </div>
        </section>
      </div>
      <div class="hx-row r-2">
        <div class="kpg-card">
          <div class="kpg-card-head hx-sec-head"><h2>Part du direct · 6 mois</h2><span>18 % → 25 %</span></div>
          <div style="display:flex;align-items:flex-end;gap:8px;height:80px;">${trend}</div>
        </div>
        <div class="kpg-card">
          <div class="kpg-card-head hx-sec-head"><h2>Règles par canal</h2></div>
          <div style="font-size:13px;color:var(--n-500);line-height:1.9;">
            <div style="display:flex;justify-content:space-between;"><span>Booking.com, annulation flexible</span><b style="color:var(--ink);">no-show : 1ʳᵉ nuit retenue</b></div>
            <div style="display:flex;justify-content:space-between;"><span>Expedia, prépaiement virtuel (VCC)</span><b style="color:var(--ink);">encaissé à l'arrivée</b></div>
            <div style="display:flex;justify-content:space-between;"><span>Airbnb, versement J+1 après arrivée</span><b style="color:var(--ink);">frais hôte 3 %</b></div>
            <div style="display:flex;justify-content:space-between;"><span>Direct, acompte 30 % WhatsApp Pay</span><b style="color:var(--atlas);">0 % commission</b></div>
          </div>
        </div>
      </div>
      </div>
    </div>`;
  }

  function cuChannelMerchant() { return cuMerchantSlug(); }

  async function cuLoadChannels(sync) {
    const merchant = cuChannelMerchant(); if (!merchant || cuChannelState.loading) return;
    cuChannelState.loading = true; cuChannelState.error = ''; rerender();
    try {
      /* Bounded transport and body: a hung calendar request ends in the error
         state below, so refresh is enabled again instead of staying disabled. */
      const { deadlineFetch } = await import('./request-deadline.mjs');
      const res = sync
        ? await deadlineFetch('/api/hotel/channels', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ action:'sync', merchant }) }, 20000)
        : await deadlineFetch('/api/hotel/channels?merchant=' + encodeURIComponent(merchant), { headers:{Accept:'application/json'} }, 12000);
      let body = {};
      try { body = await res.json(); } catch (e) { if (e && e.code === 'request-timeout') throw e; if (res.ok) throw new Error('invalid-response'); }
      if (res.ok && (!body || typeof body !== 'object' || Array.isArray(body))) throw new Error('invalid-response');
      if (!res.ok) throw new Error(body.error || 'unavailable');
      cuChannelState.rows = Array.isArray(body.channels) ? body.channels : [];
      cuChannelState.loaded = true;
      if (sync) toast(tx('Calendriers actualisés'), { type:'success', desc: tx((body.processed || 0) === 1 ? '{n} connexion vérifiée.' : '{n} connexions vérifiées.', { n: body.processed || 0 }) });
    } catch (_) { cuChannelState.error = txk('Synchronisation indisponible. Vos réservations existantes restent intactes.'); }
    finally { cuChannelState.loading = false; rerender(); setTimeout(() => { try { const t = tx, sub = document.querySelector('.dash-genpage .genpage-head p'), n = cuChannelState.rows.filter((x) => x.status === 'active').length; if (sub && document.querySelector('[data-action="hx-channel-sync"]')) { const segs = sub.querySelectorAll('.seg'); if (segs.length) segs[segs.length - 1].textContent = t(n === 1 ? txk('{n} canal connecté', { n }) : txk('{n} canaux connectés', { n }), { n }); } } catch (_) {} }, 0); }
  }

  function cuChannelRoomLabel(id) {
    const room = Object.values(cuState().rooms || {}).find((x) => x.id === id);
    return room ? tx('Chambre {n}', { n: room.n }) : tx('Chambre supprimée');
  }

  function cuDirectOpen() {
    try { return window.KiwiReservations?.get?.()?.settings?.published === true; } catch (_) { return false; }
  }

  function cuCanauxBody() {
    const lang = hxLang();
    const text = (fr, en, ar) => lang === 'ar' ? ar : lang === 'en' ? en : fr;
    const connected = cuChannelState.rows.map((c) => `<div class="hx-arr">
      <span class="tm">${({ airbnb: 'Airbnb', expedia: 'Expedia', agoda: 'Agoda' })[c.channel] || 'Booking'}</span>
      <div class="who"><b>${esc(c.label)}</b><div class="sub">${esc(cuChannelRoomLabel(c.roomId))} · ${c.lastError ? `<span class="kpg-badge warn">${tx('Synchronisation en échec')}</span> ${tx(/40[13]|refus|denied|forbidden/i.test(String(c.lastError)) ? 'le fournisseur a refusé le lien, vérifiez le lien iCal' : 'le calendrier n’a pas pu être lu, réessayez plus tard')}` : c.lastSyncAt ? tx('actualisé {when}', { when: new Date(c.lastSyncAt).toLocaleString(hxLocale()) }) : tx('première synchronisation en attente')}</div>${c.exportUrl ? `<div style="margin-top:8px"><b>${text('Exporter le calendrier Kiwi','Export the Kiwi calendar','تصدير تقويم Kiwi')}</b><div class="sub">${text(`Collez ce lien dans ${site(c.channel)} › Calendrier › Synchroniser`,`Paste this link into ${site(c.channel)} › Calendar › Sync`,`الصق هذا الرابط في ${site(c.channel)} › التقويم › المزامنة`)}</div><input readonly dir="ltr" value="${esc(c.exportUrl)}" aria-label="${text('Lien du calendrier','Calendar link','رابط التقويم')}" style="max-width:100%;width:400px"><button class="kb" data-hx-channel-copy>${text('Copier','Copy','نسخ')}</button></div>` : ''}</div>
<div class="hx-row-acts">
      <button data-activation=write class="kb sm" data-action="hx-channel-status" data-arg="${esc(c.id)}:${c.status === 'paused' ? 'active' : 'paused'}">${c.status === 'paused' ? tx('Réactiver') : tx('Pause')}</button>
      <button data-activation=write class="kb sm" data-action="hx-channel-delete" data-arg="${esc(c.id)}">${tx('Retirer')}</button>
      </div>
    </div>`).join('');
    const failed = cuChannelState.rows.filter((x) => x.lastError).length;
    const choices = [{id:'booking',name:'Booking.com'},{id:'airbnb',name:'Airbnb'},{id:'expedia',name:'Expedia'},{id:'agoda',name:'Agoda'}].map((c)=>`<div class="hx-arr"><span class="tm">iCal</span><div class="who"><b>${c.name}</b><div class="sub">${tx('Import des dates bloquées, chambre par chambre, si le fournisseur propose un lien iCal')}</div></div><div class="hx-row-acts"><button data-activation=write class="kb sm" data-action="hx-cb-connect" data-arg="${c.id}">${tx('Importer un calendrier')}</button><button type="button" class="kb sm" data-hx-kiwi-links="${c.id}">${text('Donner le calendrier Kiwi', 'Give the Kiwi calendar', 'إعطاء تقويم Kiwi')}</button></div></div>`).join('');
    return `<div class="hx-page">
      ${cuDirectOpen() ? '' : `<div class="kpg-notice" data-zone="notice"><i data-icon="event_available" aria-hidden="true"></i><div><b>${tx('Réservation directe fermée')}</b><p>${tx('Le lien de réservation est fermé : ouvrez-le dans Réservations & RDV pour recevoir les arrivées dans la Réception.')}</p></div></div>`}
      ${failed ? `<div class="kpg-notice warn" data-zone="notice"><i data-icon="warning" aria-hidden="true"></i><div><b>${tx(failed === 1 ? '{n} calendrier n’a pas pu se synchroniser' : '{n} calendriers n’ont pas pu se synchroniser', { n: failed })}</b><p>${tx('Vérifiez le lien iCal de la plateforme concernée, puis actualisez.')}</p></div><button class="kb sm" type="button" data-action="hx-channel-sync">${tx('Actualiser maintenant')}</button></div>` : ''}
      <div class="hx-content" data-zone="content">
      <div class="kpg-card"><div class="kpg-card-head hx-sec-head"><h2>${tx('Calendriers connectés')}</h2>${failed ? '' : `<button class="kb sm" data-action="hx-channel-sync" ${cuChannelState.loading?'disabled':''}>${cuChannelState.loading ? tx('Actualisation…') : tx('Actualiser maintenant')}</button>`}</div><div class="hx-list">${cuChannelState.error?`<div class="kpg-notice warn"><i data-icon="warning" aria-hidden="true"></i><div><b>${tx('Synchronisation indisponible')}</b><p>${esc(tx(cuChannelState.error))}</p></div><button class="kb sm" type="button" data-action="hx-channel-sync">${tx('Réessayer')}</button></div>`:connected||`<div class="hx-empty">${tx('Aucun calendrier connecté.')}</div>`}</div></div>
      <div class="kpg-card"><div class="kpg-card-head hx-sec-head"><h2>${tx('Connecter un canal')}</h2><span>${tx('Kiwi bloque les dates OTA dans la disponibilité directe')}</span><button class="kb sm" data-action="hx-channel-guide">${tx('Où trouver le lien ?')}</button></div><div class="hx-list">${choices}</div></div>
      ${cuStarter(
          text('Import et export iCal par chambre.', 'iCal import and export per room.', 'استيراد وتصدير iCal لكل غرفة.'),
          text('Ajoutez le lien d’export sur chaque plateforme. Les prix ne sont pas synchronisés et la mise à jour dépend de la plateforme.', 'Add the export link on each platform. Prices are not synced and updates depend on the platform.', 'أضف رابط التصدير في كل منصة. لا تتم مزامنة الأسعار ويعتمد التحديث على المنصة.'),
          [tx('Les détails clients, prestations et montants sont à vérifier sur la réservation d’origine'), tx('JumboTours et centrales B2B sans iCal : saisie manuelle via + Réservation'), tx('Les commissions réelles ne sont pas fournies par ces calendriers')]
        )}
      </div>
    </div>`;
  }


  /* after the moved bodies, so the split proof (tools/fixtures/hotel/split-2.json) keeps its offsets */
  const { hxLang } = scope;
  const site = (channel) => ({ airbnb: 'Airbnb', expedia: 'Expedia', agoda: 'Agoda' })[channel] || 'Booking.com';
  const COPIED = { fr: 'Lien copié', en: 'Copied', ar: 'تم النسخ' };
  if (typeof document !== 'undefined') document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-hx-channel-copy]');
    if (!button) return;
    const input = button.previousElementSibling;
    try { await navigator.clipboard.writeText(input.value); toast(COPIED[hxLang()] || COPIED.fr, {type:'success'}); }
    catch (_) { input.focus(); input.select(); }
  });

  /* Le calendrier Kiwi se donne sans rien connecter d'abord (31 déc. 2026) : la plateforme demande souvent ce lien
     avant de montrer le sien. Un lien par chambre et par plateforme : ses propres séjours n'y sont pas, sinon ils
     lui reviendraient comme des dates bloquées que plus personne ne libère. */
  const text = (fr, en, ar) => ({ en, ar })[hxLang()] || fr;
  const quiet = 'min-height:44px;padding:0 18px;border:0;border-radius:12px;background:var(--n-100);color:var(--ink);font:inherit;font-size:14px;font-weight:600;cursor:pointer';
  async function readLinks(channel, replace) {
    const { deadlineFetch } = await import('./request-deadline.mjs');
    const res = await deadlineFetch('/api/hotel/channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: replace ? 'replace-links' : 'links', merchant: cuMerchantSlug(), channel }) }, 12000), body = await res.json();
    if (!res.ok || !Array.isArray(body.links)) throw new Error('unavailable');
    const order = new Map(Object.values(cuState().rooms || {}).map((r) => [r.id, r.n]));
    return body.links.filter((l) => order.has(l.roomId)).sort((a, b) => order.get(a.roomId) - order.get(b.roomId));
  }
  const linkRows = (links) => links.map((l) => `<div style="display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px;padding:10px 0"><b style="white-space:nowrap;font-weight:600" data-hx-link-room>${esc(cuChannelRoomLabel(l.roomId))}</b><input readonly dir="ltr" value="${esc(l.url)}" aria-label="${esc(cuChannelRoomLabel(l.roomId))}" style="min-width:0;width:100%;border:0;background:none;font:inherit;font-size:13px;color:var(--n-500);text-overflow:ellipsis"><button type="button" data-hx-channel-copy style="${quiet}">${text('Copier', 'Copy', 'نسخ')}</button></div>`).join('');
  const failed = () => toast(text('Lien indisponible', 'Link unavailable', 'الرابط غير متاح'), { type: 'error', desc: text('Réessayez dans un instant.', 'Try again in a moment.', 'حاول مرة أخرى بعد لحظات.') });
  async function kiwiLinks(button) {
    const channel = button.dataset.hxKiwiLinks, name = site(channel);
    button.disabled = true;
    try {
      const links = await readLinks(channel);
      if (!links.length) { toast(text('Ajoutez d’abord vos chambres', 'Add your rooms first', 'أضف غرفك أولاً'), { type: 'warn' }); return; }
      const m = scope.K().modal({ tag: tx('CALENDRIER OTA'), width: 600, title: text(`Le calendrier Kiwi pour ${name}`, `The Kiwi calendar for ${name}`, `تقويم Kiwi لـ ${name}`),
        desc: text(`${name} y lit les dates déjà prises et ferme la chambre. Un lien par chambre : collez-le dans ${name} › Calendrier › Synchroniser.`, `${name} reads the dates already taken and closes the room. One link per room: paste it into ${name} › Calendar › Sync.`, `يقرأ ${name} التواريخ المحجوزة ويغلق الغرفة. رابط لكل غرفة: الصقه في ${name} › التقويم › المزامنة.`),
        body: `<div data-hx-link-list>${linkRows(links)}</div><div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding-top:18px"><span style="flex:1 1 240px;font-size:13px;color:var(--n-500)" data-hx-link-note role="status">${text('Un lien a circulé ? Remplacez-les tous.', 'Has a link been passed around? Replace them all.', 'هل انتشر رابط؟ استبدلها كلها.')}</span><button type="button" data-hx-link-replace style="${quiet}">${text('Remplacer les liens', 'Replace the links', 'استبدال الروابط')}</button></div>` });
      const box = m.el.querySelector('.kiwi-modal'), note = m.el.querySelector('[data-hx-link-note]'), swap = m.el.querySelector('[data-hx-link-replace]');
      box?.classList.add('hx-hotel-modal');
      /* Deux appuis : le premier dit ce qui s'arrête, le second le fait. */
      swap.addEventListener('click', async () => {
        if (!swap.dataset.sure) { swap.dataset.sure = '1'; note.textContent = text(`Les liens déjà donnés à ${name} s’arrêtent aussitôt. Il faudra y coller les nouveaux.`, `The links already given to ${name} stop at once. You will need to paste the new ones there.`, `تتوقف فوراً الروابط المعطاة لـ ${name}، ويجب لصق الجديدة هناك.`); swap.textContent = text('Oui, les remplacer', 'Yes, replace them', 'نعم، استبدلها'); return; }
        swap.disabled = true;
        try { m.el.querySelector('[data-hx-link-list]').innerHTML = linkRows(await readLinks(channel, true)); note.textContent = text(`Nouveaux liens prêts. Collez-les dans ${name}.`, `New links ready. Paste them into ${name}.`, `الروابط الجديدة جاهزة. الصقها في ${name}.`); swap.remove(); }
        catch (_) { failed(); swap.disabled = false; }
      });
    } catch (_) { failed(); }
    finally { button.disabled = false; }
  }
  if (typeof document !== 'undefined') document.addEventListener('click', (event) => { const b = event.target.closest('[data-hx-kiwi-links]'); if (b) kiwiLinks(b); });

  return Object.freeze({ canauxBody, cuChannelMerchant, cuLoadChannels, cuChannelRoomLabel, cuDirectOpen, cuCanauxBody });
});
