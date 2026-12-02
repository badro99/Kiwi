/* La carte Wallet, côté patron : une section « Carte Wallet » dans la fenêtre
 * Programme de fidélité (assets/features.js › handlers.loyalty).
 *   · l'activer, le nom et les deux couleurs de la carte, avec un aperçu vivant
 *     (les tampons du programme choisi juste au-dessus) ;
 *   · l'adresse et la position de la boutique (la carte remonte sur l'écran
 *     verrouillé du client quand il passe devant) ;
 *   · combien de clients l'ont, par type de téléphone (GET /api/wallet/stats) ;
 *   · le présentoir du comptoir : une page A6 à imprimer, avec le QR de /carte.
 * Le réglage est le document « wallet » du commerce (functions/api/store.js),
 * lu par functions/api/wallet/_merchant.js. Chargé au premier clic par
 * assets/pages/dashboard-loader.js ; la section se pose seule quand la fenêtre
 * s'ouvre, sans appel dans features.js. Toute écriture visible passe par t(). */
(function () {
  'use strict';
  var T = {
    fr: {
      title: 'Carte Wallet', intro: 'Vos clients rangent la carte dans Apple Wallet ou Google Wallet. Chaque achat la met à jour, toute seule.',
      offerVisit: '{reward} au bout de {n} passages', offerProduct: '{reward} au bout de {n} × {item}', offerAmount: '{reward} dès {n} points', rewardAny: 'Une récompense',
      hWeb: 'Carte web', hApple: 'Apple Wallet', hGoogle: 'Google Wallet', hOk: 'prête', 'r-off': 'éteinte, cochez « Proposer la carte à mes clients »', 'r-plan': 'non incluse dans votre formule', 'r-no-program': 'choisissez d’abord un programme ci-dessus', 'r-apple-not-configured': 'pas encore reliée, vos clients iPhone reçoivent la carte web', 'r-apple-no-push': 'prête, sans mise à jour automatique pour l’instant', 'r-google-not-configured': 'pas encore reliée, vos clients Android reçoivent la carte web',
      held: 'La carte Wallet fait partie de Loyalty+, inclus à partir de la formule Plus.', heldCta: 'Voir les formules',
      on: 'Proposer la carte à mes clients', name: 'Nom sur la carte', bg: 'Couleur de la carte', ink: 'Couleur des tampons',
      address: 'Adresse (facultatif)', where: 'Position de la boutique', locate: 'Utiliser ma position ici', located: 'Position enregistrée',
      noLocate: 'Position indisponible sur cet appareil', save: 'Enregistrer la carte', saving: 'Enregistrement…', saved: 'Carte enregistrée',
      failed: 'Enregistrement impossible, réessayez', stale: 'Modifiée ailleurs entre-temps : rechargée, refaites la modification',
      stand: 'Imprimer le présentoir du comptoir', count: '{n} clients ont la carte', apple: 'iPhone', inWallet: 'dans Wallet', google: 'Android', web: 'web',
      none: 'Aucun client ne l’a encore.', standLine: 'Votre carte fidélité dans votre téléphone', standSub: 'Scannez avec l’appareil photo.',
      stamps: 'Tampons', reward: 'Récompense', points: 'Points', client: 'Client', you: 'Salma',
      pointsOn: 'Points sur {n}', left: 'Il reste', leftN: '{n} points', cap: 'Aperçu dans Apple Wallet', qrAlt: 'Carte fidélité',
      nfc: 'Lien pour un sticker NFC', copy: 'Copier le lien', copied: 'Lien copié', nfcHow: 'Écrivez ce lien sur un sticker NFC (application NFC Tools › Écrire › Lien/URL), posé sur le comptoir. Le client approche son téléphone et sa carte s’ouvre, comme avec le QR.',
    },
    en: {
      title: 'Wallet card', intro: 'Customers keep the card in Apple Wallet or Google Wallet. Every purchase updates it by itself.',
      offerVisit: '{reward} after {n} visits', offerProduct: '{reward} after {n} × {item}', offerAmount: '{reward} at {n} points', rewardAny: 'A reward',
      hWeb: 'Web card', hApple: 'Apple Wallet', hGoogle: 'Google Wallet', hOk: 'ready', 'r-off': 'off, tick « Offer the card to my customers »', 'r-plan': 'not included in your plan', 'r-no-program': 'choose a programme above first', 'r-apple-not-configured': 'not connected yet, iPhone customers get the web card', 'r-apple-no-push': 'ready, without automatic updates for now', 'r-google-not-configured': 'not connected yet, Android customers get the web card',
      held: 'The Wallet card is part of Loyalty+, included from the Plus plan.', heldCta: 'See the plans',
      on: 'Offer the card to my customers', name: 'Name on the card', bg: 'Card colour', ink: 'Stamp colour',
      address: 'Address (optional)', where: 'Shop location', locate: 'Use my location here', located: 'Location saved',
      noLocate: 'Location unavailable on this device', save: 'Save the card', saving: 'Saving…', saved: 'Card saved',
      failed: 'Could not save, try again', stale: 'Changed elsewhere meanwhile: reloaded, make your change again',
      stand: 'Print the counter stand', count: '{n} customers have the card', apple: 'iPhone', inWallet: 'in Wallet', google: 'Android', web: 'web',
      none: 'No customer has it yet.', standLine: 'Your loyalty card on your phone', standSub: 'Scan with the camera.',
      stamps: 'Stamps', reward: 'Reward', points: 'Points', client: 'Customer', you: 'Salma',
      pointsOn: 'Points of {n}', left: 'To go', leftN: '{n} points', cap: 'Preview in Apple Wallet', qrAlt: 'Loyalty card',
      nfc: 'Link for an NFC sticker', copy: 'Copy the link', copied: 'Link copied', nfcHow: 'Write this link on an NFC sticker (NFC Tools app › Write › Link/URL) and put it on the counter. The customer taps it with their phone and the card opens, just like the QR.',
    },
    ar: {
      title: 'بطاقة Wallet', intro: 'الزبناء كيخليو البطاقة في Apple Wallet ولا Google Wallet. كل شرية كتجددها بوحدها.',
      offerVisit: '{reward} من بعد {n} زيارات', offerProduct: '{reward} من بعد {n} × {item}', offerAmount: '{reward} ملي توصل {n} نقطة', rewardAny: 'هدية',
      hWeb: 'البطاقة ف الويب', hApple: 'Apple Wallet', hGoogle: 'Google Wallet', hOk: 'واجدة', 'r-off': 'مطفية، علّم على « نقترح البطاقة على الزبناء ديالي »', 'r-plan': 'ماشي داخلة ف الباقة ديالك', 'r-no-program': 'ختار برنامج الوفاء الفوق هو الأول', 'r-apple-not-configured': 'باقا ما تربطاتش، زبناء iPhone كياخدو البطاقة ف الويب', 'r-apple-no-push': 'واجدة، ولكن بلا تحديث أوتوماتيكي دابا', 'r-google-not-configured': 'باقا ما تربطاتش، زبناء Android كياخدو البطاقة ف الويب',
      held: 'بطاقة Wallet جزء من Loyalty+، كاينة من باقة Plus وطالع.', heldCta: 'شوف الباقات',
      on: 'نقترح البطاقة على الزبناء ديالي', name: 'الاسم على البطاقة', bg: 'لون البطاقة', ink: 'لون الأختام',
      address: 'العنوان (اختياري)', where: 'موقع المحل', locate: 'استعمل الموقع ديالي هنا', located: 'تسجل الموقع',
      noLocate: 'الموقع ما متوفرش في هاد الجهاز', save: 'سجل البطاقة', saving: 'كنسجلو…', saved: 'تسجلات البطاقة',
      failed: 'ما قدرناش نسجلو، عاود', stale: 'تبدلات من جهة أخرى: عاودنا حملناها، دير التعديل مرة أخرى',
      stand: 'طبع اللوحة ديال الكاشة', count: '{n} زبون عندهم البطاقة', apple: 'iPhone', inWallet: 'في Wallet', google: 'Android', web: 'ويب',
      none: 'حتى زبون ما عندو البطاقة باقي.', standLine: 'بطاقة الوفاء ديالك في التيليفون', standSub: 'سكاني بالكاميرا.',
      stamps: 'الأختام', reward: 'الهدية', points: 'النقاط', client: 'الزبون', you: 'سلمى',
      pointsOn: 'النقاط من {n}', left: 'باقي', leftN: '{n} نقطة', cap: 'معاينة في Apple Wallet', qrAlt: 'بطاقة الوفاء',
      nfc: 'رابط لستيكر NFC', copy: 'نسخ الرابط', copied: 'تنسخ الرابط', nfcHow: 'كتب هاد الرابط على ستيكر NFC (تطبيق NFC Tools › Write › URL) وحطو فالكاشة. الزبون كيقرب التيليفون ديالو وكتحل البطاقة، بحال QR.',
    },
  };
  /* GENERATED SHARED KiwiPlanRules BEGIN */
  /* Copy of functions/api/_rules-plans.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiPlanRules = (function () {
    /* What each Kiwi plan offers, where the product has to enforce it.
     *
     * Loyalty+ (scorecard, 2 Dec 2026): the pricing lists it under Plus and the
     * product gated nothing. It is now one sentence, the same on the site, the
     * plan picker and here: the Wallet loyalty card (Apple and Google Wallet) and
     * the WhatsApp relances. The loyalty programme itself, the client records and
     * the credit book stay where the plans already put them.
     *
     * Only a shop whose plan is on file is held to it. A shop with no plan, or an
     * unknown one, keeps everything: the venue limit in functions/api/config.js
     * follows the same rule, and on 2 Dec 2026 six live shops had no plan set.
     * Pure: the server imports it, tools/build-shared-rules.mjs copies it into the
     * dashboard's Wallet section and the till's WhatsApp tab. */
    const PLAN_ORDER = ['basic', 'plus', 'pro', 'ultra', 'ultimate'];
    const OFFER_TIER = { loyaltyPlus: 'plus' };

    function planOffers(plan, explicit, offer) {
      const need = OFFER_TIER[offer];
      if (!need) return true;
      const rank = PLAN_ORDER.indexOf(String(plan || '').trim().toLowerCase());
      if (explicit !== true || rank < 0) return true;
      return rank >= PLAN_ORDER.indexOf(need);
    }
    return { PLAN_ORDER, OFFER_TIER, planOffers };
  })();
  /* GENERATED SHARED KiwiPlanRules END */
  /* Loyalty+ vient avec Plus : un Basic déclaré voit la formule, pas l'interrupteur (le serveur éteint sa carte de toute façon, wallet/_merchant.js). */
  function held() { var c = window.KiwiConfig || {}; return !KiwiPlanRules.planOffers(c.plan, c.planExplicit === true, 'loyaltyPlus'); }
  var lang = 'fr';
  function t(k, vars) {
    var s = (T[lang] && T[lang][k]) || T.fr[k] || k;
    return s.replace(/\{(\w+)\}/g, function (_, n) { return vars && vars[n] != null ? String(vars[n]) : ''; });
  }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function merchant() { try { return (window.KiwiClients && window.KiwiClients.bookId && window.KiwiClients.bookId()) || ''; } catch (_) { return ''; } }
  /* The programme as the owner is setting it in the sheet above (assets/features.js
     answers « kiwi:loyalty-read »), else as saved: the card follows the form live. */
  function program() {
    try {
      var host = document.querySelector('.kiwi-modal .loy-preview'), ask = { cfg: null };
      if (host) host.dispatchEvent(new CustomEvent('kiwi:loyalty-read', { bubbles: true, detail: ask }));
      if (ask.cfg && ask.cfg.model) return ask.cfg;
    } catch (_) {}
    try { return (window.KiwiClients && window.KiwiClients.config && window.KiwiClients.config()) || {}; } catch (_) { return {}; }
  }
  var HEX = /^#[0-9a-fA-F]{6}$/;
  /* The reward, in a line, in one language: what the stand and the panel sell. */
  function offer(cfg, in_lang) {
    var L = T[in_lang] || T.fr, model = cfg.model || 'visit', rule = cfg[model] || {};
    var fill = function (k, v) { return (L[k] || T.fr[k]).replace(/\{(\w+)\}/g, function (_, n) { return v[n] != null ? String(v[n]) : ''; }); };
    var reward = rule.reward || L.rewardAny;
    if (model === 'amount') return fill('offerAmount', { reward: reward, n: Number(rule.threshold) || 100 });
    if (model === 'product' && rule.item) return fill('offerProduct', { reward: reward, n: Number(rule.target) || 10, item: rule.item });
    return fill('offerVisit', { reward: reward, n: Number(rule.target) || 10 });
  }

  var styled = false;
  function style() {
    if (styled) return; styled = true;
    var css = [
      '.kw-wd{margin-top:22px;padding-top:18px;border-top:1px solid var(--line,rgba(10,15,13,.1));display:flex;flex-direction:column;gap:12px}',
      '.kw-wd h4{margin:0;font-size:15px;font-weight:600;letter-spacing:-.01em}.kw-wd p{margin:0;font-size:13px;color:var(--n-500,#5B635F)}',
      '.kw-wd-on{display:flex;gap:10px;align-items:center;font-size:14px;font-weight:500}.kw-wd-on input{width:18px;height:18px;accent-color:var(--atlas,#0B6E4F)}',
      '.kw-wd-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.kw-wd-grid .wide{grid-column:1/-1}',
      '.kw-wd label.f{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:600;color:var(--n-500,#5B635F)}',
      '.kw-wd input[type=text]{height:40px;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.14));padding:0 12px;font:inherit;font-size:14px;background:var(--paper,#F7F5F0);color:inherit}',
      '.kw-wd input[type=color]{width:100%;height:40px;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.14));padding:3px;background:transparent}',
      '.kw-wd-stage{border-radius:18px;padding:22px 16px 14px;background:var(--surface,#FBFAF7);border:1px solid var(--line,rgba(10,15,13,.08));display:flex;flex-direction:column;align-items:center;gap:10px}',
      '.kw-wd-cap{font-size:11.5px;font-weight:500;color:var(--n-500,#5B635F);letter-spacing:.01em}',
      '.kw-wd-card{width:100%;max-width:340px;border-radius:14px;overflow:hidden;background:#031A13;color:#F7F5F0;box-shadow:0 1px 0 rgba(255,255,255,.06) inset,0 22px 40px -18px rgba(0,0,0,.75),0 2px 6px rgba(0,0,0,.35);font-family:var(--sans,"Inter Tight",system-ui,sans-serif)}',
      '.kw-wd-card .top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 14px 12px;min-height:44px}',
      '.kw-wd-card .shop{min-width:0;display:flex;align-items:center}.kw-wd-card .shop img{display:block;height:42px;width:auto;max-width:170px;object-fit:contain;object-position:left center}.kw-wd-card .shop .n{font-size:18px;font-weight:600;letter-spacing:-.015em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.kw-wd-strip .kw{position:absolute;right:4.3%;bottom:3.5%;height:7.6%;width:auto;opacity:.9}.kw-wd-strip.real .kw{display:none}',
      '.kw-wd-card .f{display:flex;flex-direction:column;gap:2px;min-width:0}.kw-wd-card .f.r{text-align:end;align-items:flex-end}.kw-wd-card .l{font-size:9.5px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:#7DF2B0}.kw-wd-card .v{font-size:15px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.kw-wd-strip{position:relative;aspect-ratio:375/144;background:#031A13;overflow:hidden}.kw-wd-strip>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.kw-wd-strip .p{position:absolute;top:10px;inset-inline-start:14px;z-index:1}.kw-wd-strip .p .v{font-size:34px;font-weight:300;line-height:1.05;letter-spacing:-.01em}',
      '.kw-wd-dots{position:absolute;inset:14px 18px;display:grid;grid-template-columns:repeat(var(--n,5),1fr);gap:8px;align-content:center}.kw-wd-dots i{aspect-ratio:1;border-radius:50%;box-shadow:inset 0 0 0 2px #7DF2B0;opacity:.35}.kw-wd-dots i.on{background:#7DF2B0;opacity:1;box-shadow:none}.kw-wd-bar{position:absolute;inset-inline:14px;bottom:18px;height:10px;border-radius:10px;background:rgba(125,242,176,.18);overflow:hidden}.kw-wd-bar i{display:block;height:100%;width:60%;background:#7DF2B0;border-radius:inherit}',
      '.kw-wd-strip.real .kw-wd-dots,.kw-wd-strip.real .kw-wd-bar{display:none}',
      '.kw-wd-sec{display:flex;justify-content:space-between;gap:12px;padding:12px 14px 4px}',
      '.kw-wd-qr{display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px 0 16px}.kw-wd-qr .b{background:#fff;border-radius:8px;padding:8px;line-height:0}.kw-wd-qr .b svg{width:112px;height:112px}.kw-wd-qr .t{font-size:11px;color:rgba(247,245,240,.7)}',
      '.kw-wd-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
      '.kw-wd-btn{height:38px;border-radius:10px;border:0;padding:0 14px;font:inherit;font-size:13.5px;font-weight:600;cursor:pointer;background:color-mix(in srgb,var(--atlas,#0B6E4F) 12%,transparent);color:var(--atlas,#0B6E4F)}',
      '.kw-wd-btn.main{background:var(--atlas,#0B6E4F);color:#F7F5F0}.kw-wd-btn[disabled]{opacity:.5;cursor:default}',
      '.kw-wd-health{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;font-size:13px}.kw-wd-health li{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}.kw-wd-health li::before{content:"";flex:none;width:8px;height:8px;border-radius:50%;background:var(--n-300,#B9BFBB);transform:translateY(-1px)}.kw-wd-health li.ok::before{background:var(--atlas,#0B6E4F)}.kw-wd-health li.warn::before{background:color-mix(in srgb,var(--atlas,#0B6E4F) 45%,var(--n-300,#B9BFBB))}.kw-wd-health b{font-weight:600}.kw-wd-health span{color:var(--n-500,#5B635F)}',
      '.kw-wd-nfc{display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:12px;background:color-mix(in srgb,var(--atlas,#0B6E4F) 6%,transparent)}.kw-wd-nfc .t{font-size:12px;font-weight:600;color:var(--n-500,#5B635F)}.kw-wd-nfc .kw-wd-row{flex-wrap:nowrap}.kw-wd-nfc input{flex:1;min-width:0;height:38px;border-radius:10px;border:1px solid var(--line,rgba(10,15,13,.14));padding:0 10px;font-family:var(--mono,"JetBrains Mono",monospace);font-size:12.5px;background:var(--paper,#F7F5F0);color:inherit}.kw-wd-nfc p{font-size:12px;line-height:1.45}',
      '.kw-wd-say{font-size:13px;color:var(--n-500,#5B635F)}.kw-wd-say.bad{color:#B3261E}.kw-wd-stats{font-size:13px;font-weight:500}',
    ].join('');
    var st = el('style'); st.textContent = css; document.head.appendChild(st);
  }

  /* L'aperçu est la carte telle qu'Apple Wallet la montre (functions/api/wallet/_card.js) :
   * fond « Nuit » uni, logo Kiwi × boutique et CLIENT en tête, la bande du
   * programme (la vraie image /api/wallet/strip, dessinée ici en attendant),
   * la ligne de champs, puis le QR que la caisse scanne. */
  function preview(card, doc, mark) {
    var cfg = program(), model = cfg.model || 'visit', points = model === 'amount';
    var target = points ? Math.max(1, Number(cfg.amount && cfg.amount.threshold) || 100)
      : Math.max(2, Math.min(24, Number(model === 'product' ? (cfg.product && cfg.product.target) : (cfg.visit && cfg.visit.target)) || 10));
    var bal = points ? Math.round(target * 0.6) : Math.min(3, target - 1);
    var reward = (points ? (cfg.amount && cfg.amount.reward) : model === 'product' ? (cfg.product && cfg.product.reward) : (cfg.visit && cfg.visit.reward)) || t('rewardAny');
    var field = function (label, value, right) { var f = el('div', 'f' + (right ? ' r' : '')); f.appendChild(el('span', 'l', label)); f.appendChild(el('span', 'v', value)); return f; };
    card.textContent = '';
    /* The shop alone at the top, as on the pass logo: its mark in paper white, else its name. Kiwi signs the strip. */
    var top = el('div', 'top'), shop = el('div', 'shop');
    if (mark) { var lg = el('img'); lg.alt = doc.name || ''; lg.src = mark; shop.appendChild(lg); }
    else shop.appendChild(el('span', 'n', doc.name || ''));
    top.appendChild(shop); top.appendChild(field(t('client'), t('you'), true)); card.appendChild(top);
    var strip = el('div', 'kw-wd-strip');
    if (points) {
      var bar = el('div', 'kw-wd-bar'); bar.appendChild(el('i')); strip.appendChild(bar);
      var p = field(t('pointsOn', { n: target }), String(bal)); p.classList.add('p'); strip.appendChild(p);
    } else {
      var dots = el('div', 'kw-wd-dots'); dots.style.setProperty('--n', target <= 6 ? target : Math.ceil(target / 2));
      for (var i = 0; i < target; i++) dots.appendChild(el('i', i < bal ? 'on' : ''));
      strip.appendChild(dots);
    }
    var kw = el('img', 'kw'); kw.src = '/assets/kiwi-newlogo-inverse.svg'; kw.alt = 'Kiwi'; strip.appendChild(kw);
    var art = el('img'); art.alt = ''; art.onload = function () { strip.classList.add('real'); }; art.onerror = function () { art.remove(); };
    art.src = '/api/wallet/strip/' + (points ? 'g' : 'c') + bal + '-' + target + '-7df2b0-031a13-k@2.png'; strip.insertBefore(art, strip.firstChild);
    card.appendChild(strip);
    var sec = el('div', 'kw-wd-sec');
    if (points) { sec.appendChild(field(t('reward'), reward)); sec.appendChild(field(t('left'), t('leftN', { n: target - bal }), true)); }
    else { sec.appendChild(field(t('stamps'), bal + ' / ' + target)); sec.appendChild(field(t('reward'), reward, true)); }
    card.appendChild(sec);
    var qr = el('div', 'kw-wd-qr'), b = el('div', 'b'), svg = window.KiwiQR ? window.KiwiQR.svg('KIWI-C:apercu', { size: 112, margin: 0, ecl: 'M', dark: '#0A0F0D', light: '#FFFFFF' }) : '';
    if (svg) b.appendChild(document.importNode(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement, true));
    qr.appendChild(b); qr.appendChild(el('span', 't', t('qrAlt'))); card.appendChild(qr);
  }

  function printStand(doc, slug) {
    var url = 'https://kiwi-os.com/carte/' + encodeURIComponent(slug);
    var svg = window.KiwiQR ? window.KiwiQR.svg(url, { size: 260, margin: 2, ecl: 'M', dark: '#0A0F0D', light: '#F7F5F0' }) : '';
    var w = window.open('', '_blank');
    if (!w) return;
    var d = w.document;
    d.open();
    d.write('<!doctype html><meta charset="utf-8"><title></title><style>@page{size:A6;margin:8mm}body{margin:0;background:#F7F5F0;font-family:"Inter Tight",system-ui,sans-serif;text-align:center;color:#0A0F0D}' +
      '.s{display:flex;flex-direction:column;align-items:center;gap:4mm}.n{font-size:16pt;font-weight:600}.q svg{width:62mm;height:auto}.a{font-size:13pt;font-weight:600;font-family:"IBM Plex Sans Arabic",system-ui,sans-serif}.o{font-size:12pt;font-weight:600;color:#0B6E4F}.u{font-size:8pt;color:#5B635F}</style><div class="s"></div>');
    d.close();
    var box = d.querySelector('.s');
    var add = function (cls, text) { var n = d.createElement('div'); n.className = cls; n.textContent = text; box.appendChild(n); return n; };
    d.title = doc.name || slug;
    var logo = d.createElement('img'); logo.src = location.origin + '/assets/kiwi-newlogo.svg'; logo.alt = 'Kiwi'; logo.style.cssText = 'width:24mm;height:10mm;object-fit:contain'; box.appendChild(logo);
    add('n', 'chez ' + (doc.name || slug));
    add('l', T.fr.standLine);
    add('o', offer(program(), 'fr'));
    var q = d.createElement('div'); q.className = 'q'; if (svg) q.appendChild(d.importNode(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement, true)); box.appendChild(q);   /* dessin de qrcode.js, sans texte */
    add('a', T.ar.standLine).dir = 'rtl';
    add('o', offer(program(), 'ar')).dir = 'rtl';
    add('u', T.fr.standSub);
    add('u', url.replace('https://', ''));
    setTimeout(function () { try { w.focus(); w.print(); } catch (_) {} }, 250);
  }

  /* The shop's mark for the card, cut here the way the server cuts it
   * (functions/api/wallet/_png-read.js trim + keyOut, then paper white), from its
   * receipt logo, else its business logo. Done in the browser so every logo works,
   * JPEG included (the server reads PNG only); saved with the card as `logo`. */
  function cutMark(src, done) {
    var im = new Image();
    im.onload = function () {
      try {
        var k = Math.min(1, 960 / Math.max(im.naturalWidth, im.naturalHeight, 1)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h);
        var px = x.getImageData(0, 0, w, h).data, bg = [px[0], px[1], px[2], px[3]], opaque = bg[3] > 240;
        var dist = function (q) { return Math.max(Math.abs(px[q] - bg[0]), Math.abs(px[q + 1] - bg[1]), Math.abs(px[q + 2] - bg[2])); };
        var x0 = w, y0 = h, x1 = -1, y1 = -1, D = 1, q, i, j;
        for (j = 0; j < h; j++) for (i = 0; i < w; i++) {
          q = (j * w + i) * 4;
          if (px[q + 3] > 16 && (!opaque || Math.abs(px[q] - bg[0]) + Math.abs(px[q + 1] - bg[1]) + Math.abs(px[q + 2] - bg[2]) > 36)) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
          if (opaque) D = Math.max(D, dist(q));
        }
        if (x1 < 0) { done(''); return; }
        var tw = x1 - x0 + 1, th = y1 - y0 + 1, s2 = Math.min(1, 480 / tw, 160 / th), ow = Math.max(1, Math.round(tw * s2)), oh = Math.max(1, Math.round(th * s2));
        var cut = document.createElement('canvas'); cut.width = tw; cut.height = th;
        var cx = cut.getContext('2d'), out = cx.createImageData(tw, th), o = out.data;
        for (j = 0; j < th; j++) for (i = 0; i < tw; i++) {
          q = ((j + y0) * w + i + x0) * 4; var p = (j * tw + i) * 4;
          o[p] = 247; o[p + 1] = 245; o[p + 2] = 240; o[p + 3] = opaque ? Math.round(Math.min(1, dist(q) / D) * 255) : px[q + 3];
        }
        cx.putImageData(out, 0, 0);
        var fin = document.createElement('canvas'); fin.width = ow; fin.height = oh;
        fin.getContext('2d').drawImage(cut, 0, 0, ow, oh);
        done(fin.toDataURL('image/png'));
      } catch (_) { done(''); }
    };
    im.onerror = function () { done(''); };
    im.src = src;
  }
  function shopLogoSource(slug) {
    var get = function (f) { return fetch('/api/store?feature=' + f + '&merchant=' + encodeURIComponent(slug), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { return (j && j.data) || {}; }, function () { return {}; }); };
    return Promise.all([get('receipt'), get('business')]).then(function (d) {
      var look = d[0].look || {};
      return look.logoOn === false ? '' : String(look.logo || d[1].logo || '');
    });
  }

  function mount(prev) {
    var body = prev.parentElement;
    if (!body || body.querySelector('.kw-wd')) return;
    lang = (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr';
    if (!T[lang]) lang = 'fr';
    var slug = merchant();
    try { if (!slug || (window.KiwiEnv && window.KiwiEnv.isReal && !window.KiwiEnv.isReal())) return; } catch (_) { return; }   /* une démo n'enregistre rien */
    style();
    var box = el('section', 'kw-wd');
    box.appendChild(el('h4', '', t('title')));
    box.appendChild(el('p', '', t('intro')));
    if (held()) {
      var up = el('div', 'kw-wd-row'), go = el('button', 'kw-wd-btn main', t('heldCta'));
      go.type = 'button'; go.setAttribute('data-action', 'upgrade-pro');
      box.appendChild(el('p', 'kw-wd-held', t('held'))); up.appendChild(go); box.appendChild(up); body.appendChild(box);
      return;
    }
    var onL = el('label', 'kw-wd-on'), on = el('input'); on.type = 'checkbox'; onL.appendChild(on); onL.appendChild(el('span', '', t('on'))); box.appendChild(onL);
    var grid = el('div', 'kw-wd-grid');
    var field = function (label, input, wide) { var l = el('label', 'f' + (wide ? ' wide' : '')); l.appendChild(el('span', '', label)); l.appendChild(input); grid.appendChild(l); return input; };
    var name = field(t('name'), el('input'), true); name.type = 'text'; name.maxLength = 40;
    var address = field(t('address'), el('input'), true); address.type = 'text'; address.maxLength = 120;
    box.appendChild(grid);
    var stage = el('div', 'kw-wd-stage'), card = el('div', 'kw-wd-card'); stage.appendChild(card); stage.appendChild(el('span', 'kw-wd-cap', t('cap'))); box.appendChild(stage);
    var where = el('div', 'kw-wd-row'), locate = el('button', 'kw-wd-btn', t('locate')), whereSay = el('span', 'kw-wd-say');
    locate.type = 'button'; where.appendChild(el('span', 'kw-wd-say', t('where'))); where.appendChild(locate); where.appendChild(whereSay); box.appendChild(where);
    var stats = el('div', 'kw-wd-stats'); box.appendChild(stats);
    var health = el('ul', 'kw-wd-health'); box.appendChild(health);
    var row = el('div', 'kw-wd-row'), save = el('button', 'kw-wd-btn main', t('save')), stand = el('button', 'kw-wd-btn', t('stand')), say = el('span', 'kw-wd-say');
    save.type = 'button'; stand.type = 'button';
    row.appendChild(save); row.appendChild(stand); row.appendChild(say); box.appendChild(row);
    /* Le lien du sticker NFC : la même adresse que le QR du présentoir, à écrire sur un tag. */
    var nfcUrl = 'https://kiwi-os.com/carte/' + encodeURIComponent(slug);
    var nfc = el('div', 'kw-wd-nfc'), nfcRow = el('div', 'kw-wd-row'), link = el('input'), copy = el('button', 'kw-wd-btn', t('copy'));
    link.type = 'text'; link.readOnly = true; link.value = nfcUrl; link.setAttribute('aria-label', t('nfc')); copy.type = 'button';
    nfc.appendChild(el('span', 't', t('nfc'))); nfcRow.appendChild(link); nfcRow.appendChild(copy); nfc.appendChild(nfcRow); nfc.appendChild(el('p', '', t('nfcHow'))); box.appendChild(nfc);
    link.onfocus = function () { link.select(); };
    copy.onclick = function () {
      var done = function () { copy.textContent = t('copied'); setTimeout(function () { copy.textContent = t('copy'); }, 1800); };
      var old = function () { link.focus(); link.select(); try { document.execCommand('copy'); done(); } catch (_) {} };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(nfcUrl).then(done, old); else old();
    };
    body.appendChild(box);

    var S = { doc: {}, rev: 0, mark: '' };
    var read = function () {
      var d = Object.assign({}, S.doc);
      d.on = on.checked; d.name = name.value.trim().slice(0, 40); d.address = address.value.trim().slice(0, 120);
      var mk = S.cut ? S.mark : (S.doc.logo || '');   /* until the cut is done, keep the copy already saved */
      if (mk && mk.length < 140000) d.logo = mk; else delete d.logo;   /* the card's own copy of the shop mark (functions/api/wallet/_merchant.js) */
      return d;
    };
    var paint = function () { preview(card, read(), S.mark || (!S.cut && S.doc.logo) || ''); stand.disabled = copy.disabled = !on.checked; };
    var fill = function (d) {
      S.doc = d || {};
      on.checked = !!S.doc.on; name.value = S.doc.name || ''; address.value = S.doc.address || '';
      whereSay.textContent = S.doc.lat != null && S.doc.lng != null ? t('located') : '';
      paint();
    };
    var load = function () {
      return fetch('/api/store?feature=wallet&merchant=' + encodeURIComponent(slug), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { S.rev = Number(j && j.rev) || 0; fill((j && j.data) || {}); }, function () { fill({}); });
    };
    [on, name, address].forEach(function (n) { n.addEventListener('input', paint); n.addEventListener('change', paint); });
    /* La fenêtre suit le programme choisi au-dessus : l'aperçu aussi. */
    var sheet = prev.closest('.kiwi-modal'), later = function (e) { if (!box.contains(e.target)) setTimeout(paint, 0); };
    ['change', 'input', 'kiwi:gifts-change'].forEach(function (ev) { sheet.addEventListener(ev, later); });
    locate.onclick = function () {
      if (!navigator.geolocation) { whereSay.textContent = t('noLocate'); return; }
      navigator.geolocation.getCurrentPosition(function (p) {
        S.doc.lat = Math.round(p.coords.latitude * 1e5) / 1e5; S.doc.lng = Math.round(p.coords.longitude * 1e5) / 1e5;
        whereSay.textContent = t('located');
      }, function () { whereSay.textContent = t('noLocate'); }, { enableHighAccuracy: true, timeout: 10000 });
    };
    save.onclick = function () {
      save.disabled = true; say.className = 'kw-wd-say'; say.textContent = t('saving');
      var out = read();
      fetch('/api/store', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ feature: 'wallet', merchant: slug, data: out, baseRev: S.rev }) })
        .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { return { r: r, j: j }; }); })
        .then(function (x) {
          save.disabled = false;
          if (x.r.status === 409 && x.j && x.j.error === 'stale') { say.className = 'kw-wd-say bad'; say.textContent = t('stale'); return load(); }
          if (!x.r.ok || !x.j || x.j.ok === false) { say.className = 'kw-wd-say bad'; say.textContent = t('failed'); return; }
          S.rev = Number(x.j.rev) || S.rev + 1; S.doc = out; say.textContent = t('saved');
        }, function () { save.disabled = false; say.className = 'kw-wd-say bad'; say.textContent = t('failed'); });
    };
    stand.onclick = function () { printStand(read(), slug); };
    load();
    shopLogoSource(slug).then(function (src) { if (!src) { S.cut = true; paint(); return; } cutMark(src, function (m) { S.mark = m; S.cut = true; paint(); }); });
    fetch('/api/wallet/stats?merchant=' + encodeURIComponent(slug), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (s) {
        if (!s) return;
        /* L'autocontrôle des trois canaux (functions/api/wallet/_health.js) : prêt, ou pourquoi pas. */
        if (s.health) [['web', 'hWeb'], ['apple', 'hApple'], ['google', 'hGoogle']].forEach(function (c) {
          var h = s.health[c[0]] || {}, li = el('li', h.ok ? (h.reason ? 'warn' : 'ok') : 'off');
          li.setAttribute('data-channel', c[0]);
          li.appendChild(el('b', '', t(c[1]))); li.appendChild(el('span', '', h.reason ? t('r-' + h.reason) : t('hOk'))); health.appendChild(li);
        });
        if (!s.clients) { stats.textContent = t('none'); return; }
        stats.textContent = t('count', { n: s.clients }) + ' · ' + s.apple + ' ' + t('apple') + ' (' + s.appleInWallet + ' ' + t('inWallet') + ') · ' + s.google + ' ' + t('google') + ' · ' + s.web + ' ' + t('web');
      }, function () {});
  }

  window.KiwiWalletDashboard = { held: held };

  /* La fenêtre du programme s'ouvre sur un clic : on regarde juste après. */
  function look() { var p = document.querySelector('.kiwi-modal .loy-preview'); if (p) mount(p); }
  window.addEventListener('click', function () { setTimeout(look, 0); }, true);
  look();
})();
