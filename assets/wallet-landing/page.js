  // Live ticker (mock data, animated marquee)
  (function() {
    const items = [
      ['MASI',   '14 218,52', '+1,31 %', 'up'],
      ['USD/MAD','9,8412',    '−0,12 %', 'dn'],
      ['EUR/MAD','10,9444',   '+0,08 %', 'up'],
      ['GBP/MAD','12,7180',   '+0,21 %', 'up'],
      ['ATW',    '528,40',    '+1,82 %', 'up'],
      ['IAM',    '94,12',     '−0,42 %', 'dn'],
      ['OCP',    '1 248,00',  '+0,42 %', 'up'],
      ['BCP',    '286,50',    '+0,65 %', 'up'],
      ['LHM',    '2 145,00',  '−0,28 %', 'dn'],
      ['Or oz',  '2 384 USD', '+0,52 %', 'up'],
      ['Brent',  '78,42 USD', '−1,12 %', 'dn'],
      ['BTC',    '94 218',    '+2,18 %', 'up'],
    ];
    const html = items.map(([n,v,d,dir]) =>
      `<span class="ticker-item"><span class="name">${n}</span><span class="v">${v}</span><span class="d ${dir}">${d}</span></span>`
    ).join('');
    document.getElementById('tickerTrack').innerHTML = html + html;
  })();

  // Country flags marquee (transfers section)
  (function() {
    const el = document.getElementById('flagsTrack');
    if (!el) return;
    const countries = [
      ['🇫🇷','France'],['🇪🇸','Espagne'],['🇮🇹','Italie'],['🇩🇪','Allemagne'],
      ['🇧🇪','Belgique'],['🇳🇱','Pays-Bas'],['🇬🇧','Royaume-Uni'],['🇺🇸','États-Unis'],
      ['🇨🇦','Canada'],['🇦🇪','Émirats'],['🇸🇦','Arabie saoudite'],['🇨🇭','Suisse'],
      ['🇸🇪','Suède'],['🇳🇴','Norvège'],['🇩🇰','Danemark'],['🇮🇪','Irlande'],
      ['🇵🇹','Portugal'],['🇸🇳','Sénégal'],['🇨🇮','Côte d\'Ivoire'],['🇹🇳','Tunisie'],
      ['🇩🇿','Algérie'],['🇪🇬','Égypte'],['🇹🇷','Turquie'],['🇯🇵','Japon'],
    ];
    const html = countries.map(([e,n]) =>
      `<span class="xfer-flag-item"><span class="e">${e}</span>${n}</span>`
    ).join('');
    el.innerHTML = html + html;
  })();

  // Reveal on scroll
  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: 0.12 });
  document.querySelectorAll('.sec-head, .card-tile, .bento-card, .road-card, .sec-card, .hold, .stat-tile').forEach(el => {
    el.classList.add('reveal'); io.observe(el);
  });

  // ============ INTERACTIVE DEMO ============
  (function() {
    const $  = (s, r=document) => r.querySelector(s);
    const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
    const fmt = (v, d=2) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/\u202f/g, '\u00a0');
    const toast = (title, opts={}) => {
      if (window.Kiwi && window.Kiwi.toast) return window.Kiwi.toast(title, opts);
      // tiny fallback
      const c = document.createElement('div');
      c.style.cssText = 'position:fixed;top:20px;right:20px;background:var(--inverse-surface);color:var(--inverse-ink);padding:14px 18px;border-radius:14px;font-size:14px;z-index: var(--z-toast, 400);box-shadow:0 20px 40px -10px rgba(0,0,0,0.4);max-width:320px;';
      c.innerHTML = `<div style="font-weight:600;">${title}</div>${opts.desc ? `<div style="font-size:12px;color:#9aaaa3;margin-top:4px;">${opts.desc}</div>` : ''}`;
      document.body.appendChild(c);
      setTimeout(() => c.remove(), opts.duration || 2800);
    };

    // -------- Mobile nav burger --------
    const burger = $('#navBurger'), navMob = $('#navMob');
    burger?.addEventListener('click', () => {
      const open = navMob.classList.toggle('open');
      burger.setAttribute('aria-expanded', open);
      navMob.setAttribute('aria-hidden', !open);
    });
    navMob?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
      navMob.classList.remove('open'); burger.setAttribute('aria-expanded', 'false');
    }));

    // -------- Hero phone: currency chips --------
    const FX = { MAD: 1, EUR: 10.9444, USD: 9.8412 };
    const balMAD = 28412.50;
    const rvBal = $('.rv-bal'), rvSub = $('.rv-bal-sub');
    const rvChips = $$('.rv-chip');
    function setCur(cur) {
      rvChips.forEach(c => c.classList.toggle('on', c.dataset.cur === cur));
      const v = balMAD / FX[cur];
      const [w, d] = v.toFixed(2).split('.');
      const ws = w.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      rvBal.innerHTML = `${ws}<span class="u">,${d}</span>`;
      const eurEq = (balMAD / FX.EUR).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      rvSub.textContent = `Solde ${cur} · ≈ ${eurEq} EUR`;
    }
    rvChips.forEach(c => {
      const t = c.textContent.trim();
      if (t.includes('MAD')) c.dataset.cur = 'MAD';
      else if (t.includes('EUR')) c.dataset.cur = 'EUR';
      else if (t.includes('USD')) c.dataset.cur = 'USD';
      c.addEventListener('click', () => {
        if (!c.dataset.cur) { toast('Ajouter une devise', { type:'info', desc:'30+ devises · 0 % FX' }); return; }
        setCur(c.dataset.cur);
      });
    });

    // -------- Hero phone: action buttons --------
    const actMap = {
      'Ajouter': () => toast('Recharger compte', { type:'info', desc:'Carte · virement · cash · 0 frais' }),
      'Envoyer': () => { $('#diaspora')?.scrollIntoView({ behavior:'smooth' }); },
      'Échange': () => toast('Échange FX au taux interbancaire', { type:'success', desc:'EUR/MAD 10,9444 · 0 % marge' }),
      'Plus':    () => toast('Autres actions', { type:'info', desc:'Factures · QR · IBAN · Coffres · Crypto' })
    };
    $$('.rv-act').forEach(a => a.addEventListener('click', () => actMap[a.querySelector('span').textContent]?.()));

    // -------- Hero phone: bottom tabs --------
    const tabLabels = ['Accueil', 'Cartes', 'Investir', 'Profil'];
    const tabDescs = ['Solde + transactions', '3 cartes actives · gestion en 1 tap', 'Portefeuille · ATW · Bitcoin · Coffres', 'Identité · Sécurité · Préférences'];
    $$('.rv-tab').forEach((t, i) => t.addEventListener('click', () => {
      $$('.rv-tab').forEach(o => o.classList.remove('on'));
      t.classList.add('on');
      if (i === 1) document.querySelector('#carte')?.scrollIntoView({ behavior:'smooth' });
      else if (i === 2) document.querySelector('#invest')?.scrollIntoView({ behavior:'smooth' });
      else toast(tabLabels[i], { type:'info', desc: tabDescs[i], duration:1800 });
    }));

    // -------- Hero phone: transactions --------
    $$('.rv-tx').forEach(tx => tx.addEventListener('click', () => {
      const name = tx.querySelector('.n').textContent;
      const amt  = tx.querySelector('.rv-tx-v').textContent;
      toast(name, { type:'info', desc:`${amt} MAD · catégorie auto · reçu disponible` });
    }));
    $('.rv-tx-h .m')?.addEventListener('click', () => toast('14 transactions ce mois', { type:'info', desc:'−3 218 MAD dépenses · +5 740 MAD entrées' }));

    // -------- Transfer phone: editable amount + confirm --------
    const xferAmt  = $('.phone.s-xfer .xs-row:nth-of-type(1) .amt');
    const xferRecv = $('.phone.s-xfer .xs-row:nth-of-type(2) .amt');
    const xferCta  = $('.phone.s-xfer .xs-cta');
    if (xferAmt) {
      xferAmt.setAttribute('contenteditable', 'true');
      xferAmt.setAttribute('inputmode', 'decimal');
      xferAmt.style.outline = 'none';
      xferAmt.style.borderBottom = '1.5px dashed rgba(255,143,200,0.4)';
      const recompute = () => {
        const raw = xferAmt.textContent.replace(/[^\d.,]/g, '').replace(/\s/g, '').replace(',', '.');
        const v = parseFloat(raw) || 0;
        xferRecv.textContent = fmt(v * 10.9444);
      };
      xferAmt.addEventListener('input', recompute);
      xferAmt.addEventListener('focus', () => { if (xferAmt.textContent.trim() === '1 000,00') xferAmt.textContent = ''; });
      xferAmt.addEventListener('blur', () => {
        const raw = xferAmt.textContent.replace(/[^\d.,]/g, '').replace(/\s/g, '').replace(',', '.');
        const v = parseFloat(raw);
        if (!v || v <= 0) { xferAmt.textContent = '1 000,00'; recompute(); }
        else xferAmt.textContent = fmt(v);
      });
    }
    xferCta?.addEventListener('click', () => {
      const eur = xferAmt?.textContent || '1 000,00';
      const mad = xferRecv?.textContent || '10 944,40';
      const orig = xferCta.textContent;
      const origBg = xferCta.style.background;
      xferCta.innerHTML = '✓ Envoyé · ~10 sec.';
      xferCta.style.background = 'var(--mint)';
      toast('Transfert envoyé', { type:'success', desc:`${eur} EUR → ${mad} MAD · Fatima Bakkali · 0 frais` });
      setTimeout(() => { xferCta.textContent = orig; xferCta.style.background = origBg; }, 3200);
    });
    $('.phone.s-xfer .xs-recipient')?.addEventListener('click', () => toast('Changer bénéficiaire', { type:'info', desc:'12 contacts récents · scan QR · nouveau' }));

    // -------- Stocks phone: buy/sell + range --------
    $$('.iv-action-row .b').forEach(b => b.addEventListener('click', () => {
      const buy = b.classList.contains('buy');
      const orig = b.textContent;
      b.textContent = buy ? '✓ Acheté' : '✓ Vendu';
      toast(buy ? 'Ordre d\'achat exécuté · ATW' : 'Ordre de vente · ATW', { type: buy ? 'success' : 'info', desc:'1 fraction · 528,40 MAD · 0 commission' });
      setTimeout(() => { b.textContent = orig; }, 2200);
    }));

    // -------- Range pills (charts) --------
    $$('.iv-range, .pf-range, .ip-range').forEach(group => {
      group.querySelectorAll('span').forEach(s => s.addEventListener('click', () => {
        group.querySelectorAll('span').forEach(o => o.classList.remove('on'));
        s.classList.add('on');
      }));
    });

    // -------- Crypto rows --------
    $$('.iv-c-row').forEach(r => r.addEventListener('click', () => {
      const n = r.querySelector('.info .n').textContent;
      const a = r.querySelector('.info .r').textContent;
      toast(`${n} · détails`, { type:'info', desc:`Solde ${a} · acheter · vendre · envoyer` });
    }));

    // -------- Vault cards (mini phone) --------
    $$('.iv-vault-card').forEach(v => v.addEventListener('click', () => {
      const n = v.querySelector('.n').textContent;
      toast(n, { type:'info', desc:'Déposer · Retirer · Intérêts versés quotidiennement' });
    }));

    // -------- Bento cards (clickable) --------
    $$('.bento-card').forEach(b => {
      b.addEventListener('click', () => {
        const h = b.querySelector('h3')?.textContent || '';
        if (/Bourse|Casablanca/i.test(h)) $('#invest')?.scrollIntoView({ behavior:'smooth' });
        else if (/devises/i.test(h)) toast('Multi-devises · 0 % FX', { type:'info', desc:'EUR, USD, GBP, AED, CAD, CHF + 24 autres' });
        else if (/Objectifs/i.test(h)) toast('Coffres rémunérés', { type:'info', desc:'Jusqu\'à 4,2 % · intérêts quotidiens · retrait à tout moment' });
        else if (/IAM|Inwi|Orange/i.test(h)) toast('Factures', { type:'info', desc:'IAM · Inwi · Orange · Redal · ONEE · Lydec · 1 tap' });
        else if (/Économisez|Arrondi/i.test(h)) toast('Arrondi malin', { type:'info', desc:'Chaque paiement arrondi · différence en coffre · sans y penser' });
        else if (/Insights|Sachez/i.test(h)) toast('Insights IA', { type:'info', desc:'Catégorisation auto · alertes · prévisions de fin de mois' });
      });
    });

    // -------- Card tiles selection --------
    $$('.card-tile').forEach(t => {
      t.addEventListener('click', () => {
        $$('.card-tile').forEach(o => o.classList.remove('is-selected'));
        t.classList.add('is-selected');
        const tier  = t.querySelector('h3')?.textContent.trim();
        const price = t.querySelector('.price .v')?.textContent.trim();
        const desc  = price === '0' ? 'Gratuit · sans condition · RIB en 3 min.' : `${price} MAD/mois · résiliable à tout moment`;
        toast(`${tier} sélectionné`, {
          type:'success', desc,
          action: { label: 'Réserver', onClick: () => $('#waitlist')?.scrollIntoView({ behavior:'smooth' }) }
        });
      });
    });

    // -------- Sec & Roadmap cards --------
    $$('.sec-card').forEach(c => c.addEventListener('click', () => {
      const h = c.querySelector('h4')?.textContent;
      const p = c.querySelector('p')?.textContent;
      toast(h, { type:'info', desc: p });
    }));
    $$('.road-card').forEach(c => c.addEventListener('click', () => {
      const h = c.querySelector('h4')?.textContent;
      const ph = c.querySelector('.ph')?.textContent;
      toast(h, { type:'info', desc: ph });
    }));

    // -------- Forms (extra success toast) --------
    $$('form.hero-form').forEach(f => f.addEventListener('submit', e => {
      e.preventDefault();
      const input = f.querySelector('input');
      const email = input?.value.trim();
      if (!email) { toast('Saisissez votre email', { type:'warn' }); return; }
      input.value = '';
      toast('Place réservée', { type:'success', desc: `${email} · vous serez parmi les premiers · 1 an Kiwi Pro offert` });
      if (window.Kiwi?.confetti) window.Kiwi.confetti();
    }));

    // -------- Smooth scroll for nav links --------
    $$('a[href^="#"]').forEach(a => {
      const id = a.getAttribute('href');
      if (id.length < 2) return;
      const t = document.querySelector(id);
      if (!t) return;
      a.addEventListener('click', e => { e.preventDefault(); t.scrollIntoView({ behavior:'smooth' }); });
    });

    // -------- FX widget in bento (interactive) --------
    const fxEur = $('.bento-card .fx .fx-row:first-child .fx-amt');
    const fxMad = $('.bento-card .fx .fx-row:last-child .fx-amt');
    if (fxEur && fxMad) {
      fxEur.setAttribute('contenteditable', 'true');
      fxEur.style.outline = 'none';
      fxEur.addEventListener('input', () => {
        const raw = fxEur.textContent.replace(/[^\d.,]/g, '').replace(/\s/g, '').replace(',', '.');
        const v = parseFloat(raw) || 0;
        fxMad.textContent = fmt(v * 10.9444);
      });
    }
  })();
