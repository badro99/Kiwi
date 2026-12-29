/* assets/admin/desk-directory.js · « Annuaire », le regard du visiteur (19 déc. 2026).
   Remplace assets/admin-directory.js : mêmes routes (/api/admin/directory), mêmes décisions. La
   fiche se lit comme le public la lira ; le contact privé reste à part, derrière un cadenas. Un
   signalement se lit à côté de la fiche qu'il vise, et se corrige sur place. */
(function () {
  'use strict';
  var D = window.KiwiDesk; if (!D) return;
  var t = D.t, esc = D.esc, trades = [], cities = [];
  var VIEWS = { pending: 'À vérifier', requests: 'Signalements', approved: 'Publiées', clients: 'Clients Kiwi', removed: 'Retirées', rejected: 'Refusées' };
  var STATUS = { pending: 'En attente', approved: 'Publiée', rejected: 'Refusée', removed: 'Retirée', off: 'Éteinte par le client' };
  var SAID = { approve: 'publiée', reject: 'refusée', remove: 'retirée', restore: 'rétablie' }, BASE = { fr: '/fr/annuaire/', en: '/en/directory/', ar: '/ar/annuaire/' };
  var FIELDS = { name: 'Nom', trade: 'Métier', city: 'Ville', description: 'Présentation', website: 'Site web', phone: 'Téléphone' };
  function word(list, id) { var x = list.find(function (y) { return y[0] === id; }); return x ? x[1][D.lang()] || x[1].fr : id ? id.charAt(0).toUpperCase() + id.slice(1) : ''; }
  function publicUrl(slug) { return BASE[D.lang()] + encodeURIComponent(slug) + '/'; }
  function current(S) { return (S.list || []).find(function (x) { return x.id === S.shown; }); }
  function told(l, on) { return patch({ id: l.id, action: 'told', on: on }); }
  function patch(body) { return D.api('/directory', { method: 'PATCH', body: JSON.stringify(body) }); }

  /* « Votre fiche est en ligne », prêt à partir de la messagerie de l'opérateur, dans la langue de l'inscription.
     Le logo n'est demandé que s'il manque, le téléphone que s'il n'est pas sur la fiche. Sans prénom : certains sont faux. */
  var MAIL = {
    fr: { subject: 'Votre fiche {n} est en ligne', lines: ['Bonjour,', 'Merci d’avoir inscrit {n} dans l’annuaire Kiwi. Votre fiche est en ligne :', '{u}'], bye: 'Bien cordialement,\nL’équipe Kiwi',
      logo: 'Si vous le souhaitez, envoyez-nous votre logo en réponse à cet e-mail et nous l’ajouterons à votre fiche. Une image PNG ou JPEG suffit, idéalement en format large avec le nom de l’entreprise.',
      hidden: 'Votre numéro de téléphone n’est pas affiché pour le moment. Si vous voulez que les clients puissent vous appeler directement depuis la fiche, dites-le-nous et nous l’activerons.',
      none: 'Vous pouvez aussi nous envoyer un numéro de téléphone ou WhatsApp si vous voulez que les clients puissent vous contacter directement depuis la fiche.',
      end: 'L’inscription est gratuite. Si vous voyez quelque chose à corriger, il suffit de nous répondre.' },
    en: { subject: 'Your {n} listing is online', lines: ['Hello,', 'Thank you for adding {n} to the Kiwi directory. Your listing is online:', '{u}'], bye: 'Kind regards,\nThe Kiwi team',
      logo: 'If you like, reply to this email with your logo and we’ll add it to your listing. A PNG or JPEG image is enough, ideally a wide one with the business name.',
      hidden: 'Your phone number isn’t shown for now. If you’d like customers to call you straight from the listing, tell us and we’ll switch it on.',
      none: 'You can also send us a phone or WhatsApp number if you’d like customers to contact you straight from the listing.',
      end: 'The listing is free. If you see anything to correct, just reply to this email.' },
    ar: { subject: 'بطاقة {n} منشورة الآن', lines: ['مرحباً،', 'شكراً على تسجيل {n} في دليل Kiwi. بطاقتكم منشورة الآن:', '{u}'], bye: 'مع أطيب التحيات،\nفريق Kiwi',
      logo: 'إذا رغبتم، أرسلوا لنا شعاركم رداً على هذه الرسالة وسنضيفه إلى بطاقتكم. تكفي صورة PNG أو JPEG، ويُفضَّل أن تكون عريضة وتحمل اسم النشاط.',
      hidden: 'رقم هاتفكم غير ظاهر حالياً. إذا أردتم أن يتصل بكم الزبناء مباشرة من البطاقة، أخبرونا وسنُظهره.',
      none: 'يمكنكم أيضاً أن ترسلوا لنا رقم هاتف أو واتساب إذا أردتم أن يتواصل معكم الزبناء مباشرة من البطاقة.',
      end: 'التسجيل مجاني. إذا لاحظتم شيئاً يحتاج إلى تصحيح، يكفي أن تردوا على هذه الرسالة.' }
  };
  function mail(l) {
    var lang = MAIL[l.lang] ? l.lang : 'fr', m = MAIL[lang], fill = function (s) { return s.replace('{n}', function () { return l.name; }).replace('{u}', function () { return 'https://kiwi-os.com' + BASE[lang] + encodeURIComponent(l.slug) + '/'; }); };
    var body = m.lines.map(fill).concat(Number(l.logo_ts) ? [] : m.logo, l.contact_phone ? Number(l.show_phone) ? [] : m.hidden : m.none, m.end, m.bye).join('\n\n');
    return 'mailto:' + encodeURIComponent(l.contact_email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(fill(m.subject)) + '&body=' + encodeURIComponent(body.replace(/\n/g, '\r\n'));
  }

  /* La fiche, telle qu'elle est ou sera en ligne. */
  function preview(l) {
    var place = [l.address, word(cities, l.city)].filter(Boolean).join(', '), web = String(l.website || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
    var logo = Number(l.logo_ts) ? '<img class="dk-dir-logo" src="/api/admin/directory?logo=' + encodeURIComponent(l.id) + '&amp;v=' + Number(l.logo_ts) + '" alt="' + esc(t('Logo envoyé')) + '" width="72" height="72">' : '';
    return '<section class="dk-public" aria-label="' + esc(t('Ce que le public voit')) + '"><p class="dk-cap">' + D.icon('visibility') + esc(t('Ce que le public voit')) + '</p>' + logo + '<h4><bdi>' + esc(l.name) + '</bdi></h4><p class="dk-quiet">' + esc([word(trades, l.trade), word(cities, l.city)].filter(Boolean).join(' · ')) + '</p>'
      + '<p dir="auto"' + (l.description ? '' : ' class="late"') + '>' + esc(l.description || t('Aucune présentation.')) + '</p><ul>'
      + '<li>' + D.icon('location_on') + '<bdi>' + esc(place || t('Adresse manquante')) + '</bdi></li>'
      + (Number(l.show_phone) && l.contact_phone ? '<li>' + D.icon('call') + '<bdi dir="ltr">' + esc(l.contact_phone) + '</bdi></li>' : '') + (Number(l.whatsapp) ? '<li>' + D.icon('chat') + 'WhatsApp</li>' : '')
      + (web ? '<li>' + D.icon('language') + '<bdi dir="ltr">' + esc(web) + '</bdi></li>' : '') + '</ul></section>';
  }
  function options(list, value) { return list.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === value ? ' selected' : '') + '>' + esc(x[1][D.lang()] || x[1].fr) + '</option>'; }).join(''); }
  function editor(l, label) {
    var line = function (name, title, value, wide) { return '<label class="op-field' + (wide ? ' wide' : '') + '">' + esc(title) + '<input name="' + name + '" value="' + esc(value) + '"></label>'; };
    return '<form class="dk-form" data-dk-form="edit" data-key="edit-' + esc(l.id) + '"><div class="dk-body"><div class="dk-two">' + line('name', t('Nom'), l.name)
      + (trades.length ? '<label class="op-field">' + esc(t('Métier')) + '<select name="trade">' + options(trades, l.trade) + '</select></label><label class="op-field">' + esc(t('Ville')) + '<select name="city">' + options(cities, l.city) + '</select></label>' : '')
      + line('address', t('Adresse'), l.address) + line('website', t('Site web'), l.website) + line('phone', t('Téléphone'), l.contact_phone) + '<label class="op-field wide">' + esc(t('Présentation')) + '<textarea name="description" rows="4">' + esc(l.description) + '</textarea></label>'
      + '<label class="dk-check"><input type="checkbox" name="showPhone" data-dk-change="reach"' + (Number(l.show_phone) ? ' checked' : '') + '>' + esc(t('Afficher le téléphone')) + '</label><label class="dk-check"><input type="checkbox" name="whatsapp" data-dk-change="reach"' + (Number(l.whatsapp) ? ' checked' : '') + '>' + esc(t('Proposer WhatsApp')) + '</label>'
      + (l.kind === 'public' ? '<label class="op-field wide">' + esc(Number(l.logo_ts) ? t('Remplacer le logo (image, réduite automatiquement)') : t('Logo (image, réduite automatiquement)')) + '<input type="file" name="logo" accept="image/*"></label>' + (Number(l.logo_ts) ? '<label class="dk-check"><input type="checkbox" name="dropLogo">' + esc(t('Retirer le logo')) + '</label>' : '') : '') + '</div></div>'
      + '<div class="dk-foot">' + D.button(t('Annuler'), 'edit', '', { cls: 'quiet' }) + '<button class="op-btn primary" type="submit">' + esc(label) + '</button></div></form>';
  }
  function listing(l, S) {
    var meta = [l.kind === 'client' ? t('Client Kiwi') : t('Inscription publique'), t(STATUS[l.status] || l.status), t('reçue le {d}', { d: D.when(l.created_ts) })]; if (l.reviewed_by) meta.push(t('vue par {p}', { p: l.reviewed_by }));
    if (Number(l.told_ts)) meta.push(t('message envoyé, noté le {d} par {p}', { d: D.when(l.told_ts), p: l.told_by }));
    var head = '<header class="dk-title"><div><h3 tabindex="-1"><bdi>' + esc(l.name) + '</bdi></h3><p>' + esc(meta.join(' · ')) + '</p></div>' + (S.editing || l.status === 'removed' ? '' : D.button(t('Modifier'), 'edit', l.id, { icon: 'edit' })) + '</header>';
    if (S.editing) return head + editor(l, t('Enregistrer'));
    var remove = function (label) { return D.sure(label, t('Retirer de l’annuaire ?'), 'remove', l.id, { cls: 'quiet' }); };
    var foot = l.status === 'pending' ? D.button(t('Refuser'), 'decide', 'reject', { cls: 'quiet' }) + D.button(t('Approuver et publier'), 'decide', 'approve', { cls: 'primary', icon: 'check' })
      : l.status === 'approved' ? remove(t('Retirer')) + D.link(t('Voir la fiche'), publicUrl(l.slug), { icon: 'open_in_new', attrs: { target: '_blank', rel: 'noopener' } })
        + (l.kind !== 'public' ? '' : Number(l.told_ts) ? D.button(t('Pas encore envoyé'), 'told', '', { icon: 'undo' }) : (l.contact_email ? D.link(t('Préparer l’email'), mail(l), { icon: 'edit_note' }) : '') + D.button(l.contact_email ? t('Email envoyé') : t('Message envoyé'), 'told', 'yes', { cls: 'primary', icon: 'check' }))
      : l.status === 'off' ? remove(t('Retirer, le client ne pourra plus la rallumer')) : D.button(l.kind === 'client' ? t('Rendre la main au client') : t('Remettre en attente'), 'decide', 'restore', { icon: 'undo' });
    var holder = l.kind === 'client' ? '<li>' + D.icon('storefront') + D.shop(l.merchant) + '</li>' : (l.contact_name ? '<li>' + D.icon('person') + '<bdi>' + esc(l.contact_name) + '</bdi></li>' : '')
      + (l.contact_phone ? '<li>' + D.icon('call') + '<a href="tel:' + esc(l.contact_phone) + '"><bdi dir="ltr">' + esc(l.contact_phone) + '</bdi></a>' + (Number(l.show_phone) ? '' : ' <small>' + esc(t('non affiché')) + '</small>') + '</li>' : '') + (l.contact_email ? '<li>' + D.icon('send') + '<a href="mailto:' + esc(l.contact_email) + '"><bdi dir="ltr">' + esc(l.contact_email) + '</bdi></a></li>' : '');
    return head + '<div class="dk-body">' + preview(l) + '<section class="dk-private"><p class="dk-cap">' + D.icon('lock') + esc(t('Pour l’équipe seulement')) + '</p><ul>' + (holder || '<li>' + esc(t('Aucun contact laissé.')) + '</li>') + '</ul></section></div><div class="dk-foot">' + foot + '</div>';
  }
  function report(r, S) {
    var removal = r.kind === 'removal', live = r.slug && r.listing_status === 'approved', l = { id: r.listing_id, name: r.name || '', trade: r.trade, city: r.city, address: r.address, description: r.description, website: r.website, show_phone: r.show_phone, whatsapp: r.whatsapp, contact_phone: r.contact_phone };
    var head = '<header class="dk-title"><div><h3 tabindex="-1">' + esc(removal ? t('Demande de retrait') : t('Demande de correction')) + '</h3><p><bdi>' + esc(r.name || r.slug || t('Fiche supprimée')) + '</bdi> · ' + esc(t('reçue le {d}', { d: D.when(r.created_ts) })) + (r.listing_kind === 'client' ? ' · ' + esc(t('fiche d’un client Kiwi')) : '') + '</p></div></header>';
    if (S.editing && live) return head + '<blockquote class="dk-ask" dir="auto">' + esc(r.message) + '</blockquote>' + editor(l, t('Corriger et clore le signalement'));
    return head + '<div class="dk-body"><blockquote dir="auto">' + esc(r.message) + '</blockquote><section class="dk-private"><p class="dk-cap">' + D.icon('lock') + esc(t('Contact laissé')) + '</p><p><bdi>' + esc(r.contact || t('Aucun contact laissé.')) + '</bdi></p></section>' + (r.name ? preview(l) : '') + '</div><div class="dk-foot">'
      + D.button(t('Ignorer'), 'answer', 'dismiss', { cls: 'quiet' }) + D.button(t('Déjà traité'), 'answer', 'done', { cls: 'quiet' }) + (live && !removal ? D.sure(t('Retirer la fiche'), t('Retirer de l’annuaire ?'), 'answer', 'remove', { cls: 'quiet' }) + D.button(t('Corriger la fiche'), 'edit', r.id, { cls: 'primary', icon: 'edit' }) : '') + (live && removal ? D.sure(t('Retirer la fiche'), t('Retirer de l’annuaire ?'), 'answer', 'remove', { cls: 'primary' }) : '') + '</div>';
  }

  D.page('directory', {
    kind: 'split', filter: 'pending',
    load: async function (S) {
      var view = S.filter, j = await D.api('/directory?view=' + encodeURIComponent(view) + (trades.length ? '' : '&names=1'), { cache: 'no-store' });
      if (j.trades) { trades = j.trades; cities = j.cities || []; } if (view !== S.filter) return;
      S.counts = j.counts || {}; S.list = j.requests || j.listings || []; badge(S.counts);
      /* « Publiées » en deux paquets : à prévenir d'abord, prévenues ensuite (le propriétaire, 29 déc. 2026). */
      if (view === 'approved') {
        var wait = S.list.filter(function (x) { return !Number(x.told_ts); }), sent = S.list.filter(function (x) { return Number(x.told_ts); });
        wait.forEach(function (x) { x.group = t('Email à envoyer') + ' · ' + wait.length; }); sent.forEach(function (x) { x.group = t('Email envoyé') + ' · ' + sent.length; });
        S.list = wait.concat(sent);
      }
    },
    clear: function (S) { S.list = null; S.editing = false; },
    why: function (e) { return e.code === 'logo-not-ready' ? t('Les logos attendent la migration 0047 sur la base.') : e.code === 'logo' ? t('Ce logo n’a pas pu être lu. Enregistrez-le en PNG ou en JPEG, puis réessayez.') : e.code === 'directory-not-ready' ? t('L’annuaire n’est pas encore installé sur la base.') : e.code === 'invalid' ? (FIELDS[e.body && e.body.field] ? t('Non enregistré. Vérifiez ce champ : {f}.', { f: t(FIELDS[e.body.field]) }) : t('Un champ n’est pas valable. Vérifiez le nom, la ville et le téléphone.')) : ''; },
    verdict: function (S) {
      var c = S.counts; if (!c) return esc(t('Lecture en cours…')); var p = c.pending || 0, r = c.requests || 0;
      return esc(!p && !r ? t('L’annuaire est à jour') : t(p && r ? '{a} et {b} à examiner' : '{a} à examiner', { a: p ? D.many(p, '{n} inscription', '{n} inscriptions') : D.many(r, '{n} signalement', '{n} signalements'), b: D.many(r, '{n} signalement', '{n} signalements') }));
    },
    lede: function (S) { var c = S.counts; return c ? esc(D.many((c.approved || 0) + (c.clients || 0), '{n} fiche en ligne, dont {k} de clients Kiwi.', '{n} fiches en ligne, dont {k} de clients Kiwi.', { k: c.clients || 0 })) : ''; },
    tools: function () { return D.link(t('Voir l’annuaire'), BASE[D.lang()], { icon: 'open_in_new', attrs: { target: '_blank', rel: 'noopener' } }); },
    filters: function (S) { return Object.keys(VIEWS).map(function (v) { return { id: v, label: t(VIEWS[v]), n: (S.counts || {})[v] }; }); },
    items: function (S) { return S.list || []; },
    text: function (x) { return [x.name, x.slug, word(trades, x.trade), word(cities, x.city), x.message, x.contact, x.contact_name, x.contact_phone, x.contact_email].join(' '); },
    empty: function (S) { return S.filter === 'pending' ? t('Aucune inscription à vérifier.') : S.filter === 'requests' ? t('Aucun signalement ouvert.') : t('Rien dans cette vue.'); },
    row: function (x, S) {
      if (S.filter === 'requests') return '<span class="dk-top"><b><bdi>' + esc(x.name || x.slug || t('Fiche supprimée')) + '</bdi></b><time>' + esc(D.ago(x.created_ts)) + '</time></span><span class="dk-line" dir="auto">' + esc(x.message) + '</span><span class="dk-sub">' + D.chip(x.kind === 'removal' ? t('Retrait') : t('Correction'), x.kind === 'removal' ? 'bad' : '') + '</span>';
      return '<span class="dk-top"><b><bdi>' + esc(x.name) + '</bdi></b><time>' + esc(D.ago(x.created_ts)) + '</time></span><span class="dk-line">' + esc([word(trades, x.trade), word(cities, x.city)].filter(Boolean).join(' · ')) + '</span>' + (x.status === 'off' ? '<span class="dk-sub">' + D.chip(t(STATUS.off)) + '</span>' : x.status === 'pending' && (!x.description || !x.address) ? '<span class="dk-sub">' + D.chip(t('fiche incomplète'), 'warn') + '</span>' : S.filter === 'approved' ? '<span class="dk-sub one"><bdi>' + esc(x.contact_email || t('Pas d’email')) + '</bdi></span>' : '');
    },
    opened: function (x, S) { if (S.editing && S.editing !== x.id) { S.editing = ''; D.paint(); } },
    detail: function (x, S) { return S.filter === 'requests' ? report(x, S) : listing(x, S); },
    act: {
      edit: function (S, v) { S.editing = v; },
      /* WhatsApp passe par le numéro affiché : le serveur éteint l'un sans l'autre, le formulaire le montre. */
      reach: function (S, v, el) { var f = el.form.elements; if (el === f.whatsapp && el.checked) f.showPhone.checked = true; if (el === f.showPhone && !el.checked) f.whatsapp.checked = false; },
      decide: async function (S, v) { var l = current(S); if (!l) return; await D.done(l.id, function () { return patch({ id: l.id, action: v }); }); D.tell(l.name + ' · ' + t(SAID[v]), v === 'reject' ? function () { return patch({ id: l.id, action: 'restore' }).then(function () { return D.read(true); }); } : null); },
      /* Une fiche cochée laisse la place à la suivante qui attend encore son message. */
      told: async function (S, v) {
        var l = current(S), on = v === 'yes'; if (!l) return;
        var wait = S.list.filter(function (x) { return !Number(x.told_ts); }), i = wait.indexOf(l), next = on && !S.q && (wait[i + 1] || wait[i - 1]);
        await told(l, on); await D.read(true); if (next && !D.small() && S.shown === l.id) D.open(next.id);
        D.tell(l.name + ' · ' + (on ? t('message noté comme envoyé') : t('message à envoyer')), function () { return told(l, !on).then(function () { return D.read(true); }); });
      },
      remove: async function (S) { var l = current(S); if (!l) return; S.asking = ''; await D.done(l.id, function () { return patch({ id: l.id, action: 'remove' }); }); D.tell(l.name + ' · ' + t(SAID.remove), function () { return patch({ id: l.id, action: 'restore' }).then(function () { return D.read(true); }); }); },
      answer: async function (S, v) { var r = current(S); if (!r) return; S.asking = ''; await D.done(r.id, function () { return patch({ requestId: r.id, action: v }); }); D.tell(v === 'remove' ? t('Fiche retirée, signalement clos.') : t('Signalement clos.')); }
    },
    submit: {
      edit: async function (S, f) {
        var x = current(S); if (!x) return; var e = f.elements, fields = {};
        ['name', 'trade', 'city', 'address', 'description', 'website', 'phone'].forEach(function (k) { if (e[k]) fields[k] = e[k].value; }); fields.showPhone = e.showPhone.checked; fields.whatsapp = e.whatsapp.checked;
        var file = e.logo && e.logo.files && e.logo.files[0], drop = e.dropLogo && e.dropLogo.checked, id = S.filter === 'requests' ? x.listing_id : x.id;
        if (file || drop) await patch({ id: id, action: 'logo', data: drop ? '' : await readLogo(file) });
        if (S.filter === 'requests') { await D.done(x.id, async function () { await patch({ id: x.listing_id, action: 'edit', fields: fields }); await patch({ requestId: x.id, action: 'done' }); S.editing = ''; }); D.tell(t('Fiche corrigée, signalement clos.')); return; }
        await patch({ id: x.id, action: 'edit', fields: fields }); S.editing = ''; await D.read(true); D.tell(t('Fiche enregistrée.'));
      }
    }
  });
  /* Le logo choisi dans la console. Un logo reçu par e-mail pèse souvent plus que les 600 Ko du
     serveur : il est redessiné ici (800 px au plus), en PNG s'il reste léger, sinon en WebP. Le
     serveur vérifie toujours les octets (logoFromDataUrl). */
  function readLogo(file) {
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(file), img = new Image(), bad = function () { URL.revokeObjectURL(url); ko(Object.assign(new Error('logo'), { code: 'logo' })); };
      img.onerror = bad;
      img.onload = function () {
        try {
          var w = img.naturalWidth || 800, h = img.naturalHeight || 800, sides = [800, 480, 240], out = '';
          for (var i = 0; i < sides.length; i++) {
            var k = sides[i] / Math.max(w, h), c = document.createElement('canvas'); if (file.type !== 'image/svg+xml') k = Math.min(1, k);
            c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            out = c.toDataURL('image/png'); if (out.length > 270000) out = c.toDataURL('image/webp', .92);
            if (out.length < 780000) break;
          }
          URL.revokeObjectURL(url); ok(out);
        } catch (_) { bad(); }
      };
      img.src = url;
    });
  }
  function badge(c) { D.count('directory', (c.pending || 0) + (c.requests || 0)); }
  D.watch({ every: 600000, read: async function () { badge((await D.api('/directory?view=pending')).counts || {}); } });
})();
