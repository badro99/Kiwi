(function(){
  // ============ STATE ============
  const FX = { MAD:1, EUR:10.9444, USD:9.8412, GBP:12.7180, AED:2.6802, CAD:7.2104, CHF:11.0512 };
  const CUR_META = {
    MAD: { flag:'★', bg:'#C1272D', fg:'#006233', name:'Dirham marocain' },
    EUR: { flag:'€', bg:'#003399', fg:'#FFCC00', name:'Euro' },
    USD: { flag:'$', bg:'linear-gradient(180deg,var(--surface) 50%,#BF0A30 50%)', fg:'#002868', name:'Dollar US' },
    GBP: { flag:'£', bg:'#012169', fg:'#fff', name:'Livre sterling' },
    AED: { flag:'د', bg:'#00732F', fg:'#fff', name:'Dirham émirati' },
    CAD: { flag:'C', bg:'#FF0000', fg:'#fff', name:'Dollar canadien' },
    CHF: { flag:'+', bg:'#FF0000', fg:'#fff', name:'Franc suisse' }
  };
  const state = {
    balanceMAD: 28412.50,
    activeCur: 'MAD',
    cards: [
      { id:'pro', tier:'Pro', name:'Visa Platinum', num:'•••• 8124', frozen:false, theme:'cc-pro', monthSpend:3218, limit:50000 },
      { id:'std', tier:'Standard', name:'Visa Debit', num:'•••• 3082', frozen:false, theme:'cc-standard', monthSpend:412, limit:20000 },
      { id:'atlas', tier:'Atlas Metal', name:'Visa Infinite', num:'•••• 9712', frozen:true, theme:'cc-atlas', monthSpend:0, limit:200000 }
    ],
    transactions: [
      { id:1, n:'Café Atlas',      cat:'Resto',     when:'Aujourd\'hui · 14:32', v:-42.40,  c:'var(--atlas)', i:'CA' },
      { id:2, n:'Spotify',         cat:'Abonnement',when:'Hier · auto',          v:-59.00,  c:'#E84A5F', i:'SP' },
      { id:3, n:'Youssef Amrani',  cat:'Transfert', when:'Hier · split addition',v:+86.00,  c:'var(--mint)', i:'YA', fg:'var(--riad)' },
      { id:4, n:'BIM Maarif',      cat:'Courses',   when:'Hier · 19:08',         v:-87.30,  c:'#F5A623', i:'BI' },
      { id:5, n:'Salaire mai',     cat:'Revenu',    when:'1 mai · ACOMA SARL',   v:+18400.00,c:'var(--atlas)',i:'SA', up:true },
      { id:6, n:'Carrefour',       cat:'Courses',   when:'2 mai',                v:-218.15, c:'#F5A623', i:'CA' },
      { id:7, n:'IAM facture',     cat:'Factures',  when:'3 mai',                v:-248.00, c:'#1A4D80', i:'IA' },
      { id:8, n:'Uber Casablanca', cat:'Transport', when:'4 mai',                v:-38.50,  c:'#1F1F1F', i:'UB' },
      { id:9, n:'Pharmacie Al Andalus',cat:'Santé', when:'5 mai',                v:-72.00,  c:'#26A269', i:'PH' },
      { id:10,n:'Coffre Tokyo',    cat:'Épargne',   when:'5 mai',                v:-500.00, c:'var(--mint)', i:'TK', fg:'var(--riad)' },
      { id:11,n:'Achat ATW · 1 frac.',cat:'Invest', when:'6 mai',                v:-528.40, c:'var(--atlas)', i:'AT' },
      { id:12,n:'Intérêts coffre', cat:'Revenu',    when:'7 mai',                v:+12.40,  c:'var(--mint)', i:'IN', fg:'var(--riad)' },
    ],
    contacts: [
      { i:'FB', n:'Fatima Bakkali · Maman',     r:'RIB •••• 4218 · Tanger',     bg:'linear-gradient(135deg,#FF8FC8,#C1487E)' },
      { i:'YA', n:'Youssef Amrani',             r:'+212 661 23 45 67',           bg:'var(--mint)', fg:'var(--riad)' },
      { i:'SA', n:'Sara El Idrissi',            r:'sara@kiwi-os.com',                bg:'#9BC4FF', fg:'#0a2540' },
      { i:'MK', n:'Mehdi Kabbaj',               r:'IBAN FR76 •••• 8821',         bg:'#F5A623' },
      { i:'AL', n:'Amine Loubaris',             r:'+212 612 78 90 12',           bg:'#26A269' },
      { i:'RJ', n:'Rachida Jelloun · soeur',    r:'RIB •••• 0042 · Rabat',       bg:'#E84A5F' },
      { i:'ZA', n:'Zakariae Attahiri',          r:'zak@kiwi-os.com',                 bg:'linear-gradient(135deg,var(--atlas),var(--mint))', fg:'var(--riad)' },
      { i:'IM', n:'IBAN externe, nouveau',     r:'Ajouter un bénéficiaire',     bg:'transparent', fg:'var(--mint)', border:true },
    ],
    stocks: [
      { i:'ATW', n:'Attijariwafa Bank', r:'CSE · 0,5 frac',  v:264.20,   d:'+1,82 %', c:'linear-gradient(135deg,var(--atlas),var(--riad))', fg:'var(--mint)', spark:'M0,16 L8,15 L16,12 L24,10 L32,8 L40,5 L50,2' },
      { i:'IAM', n:'Maroc Telecom',     r:'CSE · 2 frac',    v:188.24,   d:'-0,42 %', dn:true, c:'#1A4D80', spark:'M0,8 L8,10 L16,9 L24,12 L32,11 L40,14 L50,15' },
      { i:'OCP', n:'OCP',               r:'CSE · 0,2 frac',  v:249.60,   d:'+0,42 %', c:'#26A269', spark:'M0,14 L8,13 L16,11 L24,10 L32,8 L40,7 L50,5' },
      { i:'BCP', n:'BCP',               r:'CSE · 1 frac',    v:286.50,   d:'+0,65 %', c:'var(--riad)', fg:'var(--mint)', spark:'M0,12 L8,11 L16,12 L24,10 L32,9 L40,7 L50,6' },
      { i:'AAPL',n:'Apple',             r:'NASDAQ · 0,1 frac',v:184.20, d:'+0,82 %', c:'#1F1F1F', spark:'M0,12 L8,10 L16,11 L24,8 L32,9 L40,5 L50,3' },
      { i:'TSL',n:'Tesla',              r:'NASDAQ · 0,05 frac',v:121.40,d:'-1,18 %', dn:true, c:'#E84A5F', spark:'M0,4 L8,6 L16,8 L24,7 L32,10 L40,12 L50,14' },
    ],
    crypto: [
      { i:'₿', n:'Bitcoin',  r:'0,062 BTC',    v:6248,   d:'+3,12 %',  c:'#F7931A', spark:'M0,16 L8,14 L16,17 L24,10 L32,12 L40,5 L50,2' },
      { i:'Ξ', n:'Ethereum', r:'1,42 ETH',     v:4218,   d:'+2,18 %',  c:'#627EEA', spark:'M0,12 L8,10 L16,14 L24,8 L32,11 L40,6 L50,4' },
      { i:'◎', n:'Solana',   r:'8,24 SOL',     v:1412,   d:'-1,42 %', dn:true, c:'linear-gradient(135deg,#00FFA3,#DC1FFF)', spark:'M0,8 L8,10 L16,6 L24,12 L32,9 L40,14 L50,16' },
      { i:'$', n:'USDC',     r:'540 USDC',     v:540,    d:'±0 %',     c:'#2775CA', spark:'M0,11 L8,11 L16,12 L24,11 L32,11 L40,12 L50,11' },
    ],
    vaults: [
      { id:'tok', emoji:'✈️', n:'Tokyo 2027',       v:12400, t:25000, apy:4.2,  due:'14 mois' },
      { id:'voi', emoji:'🚗', n:'Acompte voiture',  v:6340,  t:12000, apy:3.5,  due:'9 mois' },
      { id:'rno', emoji:'🏠', n:'Rénovation maison',v:18200, t:40000, apy:3.5,  due:'18 mois' },
    ],
  };

  // ============ HELPERS ============
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
  const app = $('#app');
  const fmt = (v, d=2) => {
    const n = parseFloat(v) || 0;
    return n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/\u202f/g, '\u00a0');
  };
  const parseAmt = (s) => parseFloat(String(s).replace(/[^\d.,-]/g,'').replace(/\s/g,'').replace(',', '.')) || 0;

  // ============ TOASTS ============
  // assets/demo-banking/toast.js, shared by both banking demos.
  const toast = window.kw_toast;

  // ============ SCREEN NAV ============
  function goScreen(name) {
    $$('.screen').forEach(s => s.classList.toggle('on', s.dataset.screen === name));
    $$('#tabbar .tab').forEach(t => t.classList.toggle('on', t.dataset.go === name));
    $('.stage').scrollTop = 0;
    const sc = $(`.screen[data-screen="${name}"]`);
    if (sc) sc.scrollTop = 0;
  }

  // ============ SHEETS ============
  const scrim = $('#scrim');
  const sheets = $$('.sheet');
  let openSheet = null;
  function openS(name) {
    const sh = $(`.sheet[data-sheet="${name}"]`);
    if (!sh) return;
    if (openSheet && openSheet !== sh) openSheet.classList.remove('on');
    sh.classList.add('on');
    scrim.classList.add('on');
    openSheet = sh;
  }
  function closeS() {
    if (openSheet) openSheet.classList.remove('on');
    openSheet = null;
    scrim.classList.remove('on');
  }
  scrim.addEventListener('click', closeS);

  // swipe-down to close (touch)
  sheets.forEach(sh => {
    let startY = null;
    sh.addEventListener('touchstart', e => { startY = e.touches[0].clientY; }, { passive:true });
    sh.addEventListener('touchmove', e => {
      if (startY == null) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 0 && sh.querySelector('.sheet-body').scrollTop === 0) {
        sh.style.transform = `translateY(${dy}px)`;
      }
    }, { passive:true });
    sh.addEventListener('touchend', e => {
      const dy = (e.changedTouches[0].clientY - startY);
      sh.style.transform = '';
      if (dy > 100) closeS();
      startY = null;
    });
  });

  // ============ SPLASH ============
  function splash(title, sub) {
    $('#splashTitle').textContent = title;
    $('#splashSub').textContent = sub;
    $('#splash').classList.add('on');
    setTimeout(() => $('#splash').classList.remove('on'), 1800);
  }

  // ============ EVENT DELEGATION ============
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-go],[data-open],[data-close],[data-toast],[data-toggle],[data-lang],[data-add-src],[data-confirm],[data-pick]');
    if (!t) return;

    if (t.dataset.go) { goScreen(t.dataset.go); closeS(); return; }
    if (t.dataset.open) { openS(t.dataset.open); return; }
    if (t.dataset.close !== undefined) { closeS(); return; }
    if (t.dataset.toast) {
      try { const o = JSON.parse(t.dataset.toast); toast(o.title, o); } catch (_) { toast(t.dataset.toast); }
      return;
    }
    if (t.dataset.toggle) {
      const tg = t.querySelector('[data-tog]');
      if (tg) tg.classList.toggle('on');
      return;
    }
    if (t.dataset.lang) {
      $$('[data-lang] .ch').forEach(c => c.textContent = '');
      t.querySelector('.ch').textContent = '✓';
      $('#langV').textContent = t.dataset.lang;
      setTimeout(closeS, 250);
      toast('Langue mise à jour', { type:'success', desc: t.dataset.lang });
      return;
    }
    if (t.dataset.addSrc) {
      const src = t.dataset.addSrc;
      const amt = parseAmt($('#addAmt').textContent);
      state.balanceMAD += amt;
      renderBalance();
      renderTx();
      state.transactions.unshift({ id: Date.now(), n: `Recharge · ${src}`, cat:'Recharge', when:'À l\'instant', v:+amt, c:'var(--mint)', i:'+€', fg:'var(--riad)', up:true });
      renderTx(); renderAllTx();
      closeS();
      splash(`+${fmt(amt)} MAD ajoutés`, `Source : ${src} · disponibles immédiatement`);
      return;
    }
    if (t.dataset.confirm === 'logout') {
      closeS();
      splash('À bientôt !', 'Vous êtes déconnecté·e de la démo.');
      setTimeout(() => goScreen('home'), 1900);
      return;
    }
    if (t.dataset.pick) { pickCurrency(t.dataset.pick); return; }
  });

  // ============ CURRENCY PICKER (inline simple) ============
  function pickCurrency(target) {
    // Build a small inline popover via the addCur sheet
    const grid = $('#addCurGrid');
    grid.dataset.target = target;
    grid.innerHTML = Object.keys(CUR_META).map(c => `
      <button class="cur-tile" data-cur-pick="${c}">
        <span class="cur-flag" style="background:${CUR_META[c].bg};color:${CUR_META[c].fg};">${CUR_META[c].flag}</span>
        <span class="c">${c}</span>
        <span class="nm">${CUR_META[c].name}</span>
      </button>`).join('');
    openS('addCur');
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-cur-pick]');
    if (!t) return;
    const grid = $('#addCurGrid');
    const cur = t.dataset.curPick;
    const target = grid.dataset.target;
    if (target === 'sendFromCur') { $('#sendFromCurL').textContent = cur; recalcSend(); }
    else if (target === 'sendToCur') { $('#sendToCurL').textContent = cur; recalcSend(); }
    else if (target === 'exFromCur') { $('#exFromCurL').textContent = cur; recalcExchange(); }
    else if (target === 'exToCur')   { $('#exToCurL').textContent = cur; recalcExchange(); }
    else {
      // generic add-cur (from chips +)
      toast(`${cur} ajouté`, { type:'success', desc:`Solde initial 0 ${cur} · convertissez quand vous voulez` });
    }
    closeS();
  });

  // ============ HOME CHIPS ============
  $$('#curChips .chip[data-cur]').forEach(c => c.addEventListener('click', () => {
    $$('#curChips .chip').forEach(o => o.classList.remove('on'));
    c.classList.add('on');
    state.activeCur = c.dataset.cur;
    renderBalance();
  }));

  function renderBalance() {
    const cur = state.activeCur;
    const v = state.balanceMAD / FX[cur];
    const [w, d] = v.toFixed(2).split('.');
    const ws = w.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    $('#balMain').innerHTML = `${ws}<span class="u">,${d}</span>`;
    const eurEq = (state.balanceMAD / FX.EUR);
    const usdEq = (state.balanceMAD / FX.USD);
    $('#balSub').textContent = `Solde ${cur} · ≈ ${fmt(eurEq,0)} EUR · ${fmt(usdEq,0)} USD`;
  }
  renderBalance();

  // ============ TRANSACTIONS LIST ============
  function txTpl(t) {
    const v = t.v;
    const sign = v >= 0 ? '+' : '−';
    const cls = v >= 0 ? 'up' : '';
    return `
      <button class="tx" data-tx-id="${t.id}">
        <span class="tx-av" style="background:${t.c};${t.fg?`color:${t.fg};`:''}">${t.i}</span>
        <span class="tx-info"><span class="tx-n">${t.n}</span><span class="tx-r">${t.when}</span></span>
        <span class="tx-v ${cls}">${sign}${fmt(Math.abs(v))}</span>
      </button>`;
  }
  function renderTx() {
    $('#txList').innerHTML = state.transactions.slice(0, 5).map(txTpl).join('');
    renderCashback();
  }
  function renderAllTx() {
    $('#txAllList').innerHTML = state.transactions.map(txTpl).join('');
  }

  // ============ CASHBACK ============
  const CB_RATE = 0.01; // 1% Kiwi Pro
  const CB_ELIGIBLE = new Set(['Resto','Courses','Transport','Loisirs','Santé','Factures','Abonnement']);
  const CB_CAT_COLOR = {
    Resto:       'var(--mint)',
    Courses:     '#F5C679',
    Transport:   '#9BC4FF',
    Loisirs:     '#E8A0E8',
    Santé:       '#26A269',
    Factures:    '#FF9F7D',
    Abonnement:  '#C5A6FF',
  };
  // Carry-over baseline so the demo opens with a believable monthly total
  const CB_CARRY = 39.55;

  function computeCashback() {
    const byCat = {};
    let todayBonus = 0;
    state.transactions.forEach(t => {
      if (t.v >= 0) return;
      if (!CB_ELIGIBLE.has(t.cat)) return;
      const spent = Math.abs(t.v);
      const earned = spent * CB_RATE;
      byCat[t.cat] = byCat[t.cat] || { spent:0, earned:0 };
      byCat[t.cat].spent += spent;
      byCat[t.cat].earned += earned;
      if (t.when && /aujourd'hui|à l'instant/i.test(t.when)) todayBonus += earned;
    });
    const earnedThisMonth = Object.values(byCat).reduce((a, b) => a + b.earned, 0);
    return { total: earnedThisMonth + CB_CARRY, byCat, todayBonus };
  }

  function renderCashback() {
    const cb = computeCashback();
    // Home tile
    const [w, d] = cb.total.toFixed(2).split('.');
    $('#cbValue').innerHTML = `${w.replace(/\B(?=(\d{3})+(?!\d))/g,' ')},${d}<span class="u"> MAD</span>`;
    $('#cbSub').textContent = `+${fmt(cb.todayBonus)} MAD aujourd'hui · 1 % sur tout`;
    // Sheet header
    $('#cbBig').innerHTML = `${w.replace(/\B(?=(\d{3})+(?!\d))/g,' ')},${d}<span class="u"> MAD</span>`;
    // Progress toward 1.5% tier (500 MAD annual goal)
    const goal = 500;
    const pct = Math.min(100, (cb.total / goal) * 100);
    $('#cbProgL').textContent = `${fmt(cb.total,0)} MAD vers ${goal} MAD`;
    $('#cbProgR').textContent = `${pct.toFixed(0)} %`;
    $('#cbProgBar').style.width = `${pct}%`;
    // Breakdown
    const cats = Object.entries(cb.byCat).sort((a,b) => b[1].earned - a[1].earned);
    if (!cats.length) {
      $('#cbBreakdown').innerHTML = `<div class="empty">Pas encore de cashback ce mois</div>`;
    } else {
      $('#cbBreakdown').innerHTML = cats.map(([cat, v]) => `
        <div class="cb-row">
          <span class="cb-cat-dot" style="background:${CB_CAT_COLOR[cat]||'var(--mint)'};"></span>
          <span style="flex:1;">
            <div class="cb-cat-n">${cat}</div>
            <div class="cb-cat-spent">${fmt(v.spent)} MAD dépensés</div>
          </span>
          <span class="cb-cat-v">+${fmt(v.earned)}</span>
        </div>`).join('');
    }
  }

  renderTx(); renderAllTx();
  renderCashback();

  // Cashback redeem actions
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-cb-redeem]');
    if (!t) return;
    const cb = computeCashback();
    const amt = cb.total;
    if (amt < 0.01) { toast('Pas encore de cashback à utiliser', { type:'warn' }); return; }
    const kind = t.dataset.cbRedeem;
    closeS();
    if (kind === 'balance') {
      state.balanceMAD += amt;
      state.transactions.unshift({ id: Date.now(), n:'Cashback versé', cat:'Revenu', when:'À l\'instant', v:+amt, c:'var(--mint)', i:'✦', fg:'var(--riad)', up:true });
      // wipe the carry by zeroing eligible spend isn't trivial · for demo, just refresh
      renderBalance(); renderTx(); renderAllTx();
      splash(`+${fmt(amt)} MAD versés`, 'Votre cashback est désormais sur votre compte.');
    } else if (kind === 'vault') {
      const v = state.vaults[0];
      v.v += amt;
      renderVaults();
      splash(`+${fmt(amt)} MAD au coffre`, `${v.emoji} ${v.n} · à 4,2 % APY`);
    } else if (kind === 'invest') {
      splash('Cashback investi', `${fmt(amt)} MAD en fraction ATW · 0 commission`);
    } else if (kind === 'donate') {
      splash('Sadaqa envoyée', `${fmt(amt)} MAD · merci pour votre don.`);
    }
  });

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tx-id]');
    if (!t) return;
    const tx = state.transactions.find(x => x.id == t.dataset.txId);
    if (!tx) return;
    const v = tx.v;
    const sign = v >= 0 ? '+' : '−';
    $('#txDetailBody').innerHTML = `
      <div style="text-align:center; padding:10px 0 20px;">
        <div class="tx-av" style="width:64px;height:64px;font-size:18px;margin:0 auto;background:${tx.c};${tx.fg?`color:${tx.fg};`:''}">${tx.i}</div>
        <div style="font-size:20px;font-weight:600;margin-top:14px;">${tx.n}</div>
        <div style="font-size:32px;font-weight:600;margin-top:6px;letter-spacing:-0.03em;color:${v>=0?'var(--mint)':'var(--text)'};">${sign}${fmt(Math.abs(v))} MAD</div>
        <div style="font-size:12px;color:var(--text-mute);margin-top:4px;">${tx.when}</div>
      </div>
      <div class="menu-group">
        <button class="menu-item"><span class="lbl">Catégorie</span><span class="v">${tx.cat}</span></button>
        <button class="menu-item"><span class="lbl">Carte utilisée</span><span class="v">Visa •••• 8124</span></button>
        <button class="menu-item"><span class="lbl">Reçu</span><span class="v">PDF disponible</span><span class="ch">›</span></button>
      </div>
      <button class="btn-secondary" data-toast='{"title":"Reçu téléchargé","type":"success"}'>Télécharger le reçu</button>
      <button class="btn-secondary" data-toast='{"title":"Transaction signalée","desc":"Notre équipe ouvre une enquête sous 24h","type":"info"}'>Signaler un problème</button>
      ${tx.cat==='Resto'||tx.cat==='Courses' ? `<button class="btn-secondary" data-toast='{"title":"Split addition créé","desc":"Lien envoyé à 2 contacts"}'>Split avec amis</button>`:''}`;
    openS('txDetail');
  });

  // ============ CARDS ============
  function renderCards() {
    $('#cardsStack').innerHTML = state.cards.map(c => `
      <button class="credit-card ${c.theme} ${c.frozen?'frozen':''}" data-card-id="${c.id}">
        <div class="cc-top">
          <div class="cc-brand"><img src="${c.theme==='cc-standard'?'assets/kiwi-newlogo.svg':'assets/kiwi-newlogo-inverse.svg'}" alt="Kiwi"></div>
          <div class="cc-tag ${c.theme==='cc-atlas'?'accent':''}">${c.name}</div>
        </div>
        <div class="cc-bot">
          <div>
            <div class="cc-num">${c.num}</div>
            <div class="cc-name">I. MOULINE</div>
          </div>
          <svg class="cc-visa" viewBox="0 0 40 24"><circle cx="14" cy="12" r="9" fill="${c.theme==='cc-atlas'?'#B89B5E':(c.theme==='cc-pro'?'#fff':'#1A1F71')}" opacity="0.9"/><path d="M22 6h6v12h-6z" fill="${c.theme==='cc-atlas'?'#E6D9B5':(c.theme==='cc-pro'?'var(--mint)':'#F7B600')}" opacity="0.9"/></svg>
        </div>
      </button>`).join('') + `
      <div class="card-meta"><span>Glissez vers le bas pour fermer · tapez pour gérer</span></div>`;
  }
  renderCards();

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-card-id]');
    if (!t) return;
    const c = state.cards.find(x => x.id === t.dataset.cardId);
    openCardDetail(c);
  });

  function openCardDetail(c) {
    $('#cardDetailTitle').textContent = `Kiwi ${c.tier}`;
    const pct = Math.min(100, (c.monthSpend / c.limit) * 100);
    $('#cardDetailBody').innerHTML = `
      <div class="credit-card ${c.theme} ${c.frozen?'frozen':''}" style="margin-bottom:18px;">
        <div class="cc-top"><div class="cc-brand"><img src="${c.theme==='cc-standard'?'assets/kiwi-newlogo.svg':'assets/kiwi-newlogo-inverse.svg'}" alt="Kiwi"></div><div class="cc-tag ${c.theme==='cc-atlas'?'accent':''}">${c.name}</div></div>
        <div class="cc-bot"><div><div class="cc-num">${c.num}</div><div class="cc-name">I. MOULINE</div></div></div>
      </div>
      <div class="card-quick">
        <button class="qbtn" data-card-action="freeze" data-card-id="${c.id}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M2 12h20M5 5l14 14M19 5L5 19"/></svg>
          <span>${c.frozen?'Dégeler':'Geler'}</span>
        </button>
        <button class="qbtn" data-card-action="reveal">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          <span>Voir CVV</span>
        </button>
        <button class="qbtn" data-card-action="settings">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/></svg>
          <span>Réglages</span>
        </button>
      </div>
      <div class="input-tile">
        <div style="display:flex; justify-content:space-between; font-size:12px; color:var(--text-soft);"><span>Dépenses ce mois</span><span class="num">${fmt(c.monthSpend)} / ${fmt(c.limit,0)} MAD</span></div>
        <div class="vault-bar" style="margin-top:10px;"><div style="width:${pct}%"></div></div>
      </div>
      <div class="menu-group" style="margin-top:14px;">
        <button class="menu-item" data-toggle="online"><span class="lbl">Paiements en ligne</span><span class="toggle on" data-tog></span></button>
        <button class="menu-item" data-toggle="abroad"><span class="lbl">Paiements à l'étranger</span><span class="toggle on" data-tog></span></button>
        <button class="menu-item" data-toggle="contactless"><span class="lbl">Paiement sans contact</span><span class="toggle on" data-tog></span></button>
        <button class="menu-item" data-toggle="atm"><span class="lbl">Retraits GAB</span><span class="toggle on" data-tog></span></button>
      </div>
      <button class="btn-secondary" data-toast='{"title":"Carte ajoutée à Apple Pay","type":"success"}'>Ajouter à Apple Pay</button>
      <button class="btn-secondary" data-toast='{"title":"Nouveau code PIN demandé","desc":"Reçu par SMS dans quelques secondes"}'>Changer le code PIN</button>
      <button class="btn-secondary" data-toast='{"title":"Carte commandée","desc":"Remplacement envoyé sous 48h","type":"success"}'>Commander un remplacement</button>`;
    openS('cardDetail');
  }

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-card-action]');
    if (!t) return;
    const action = t.dataset.cardAction;
    if (action === 'freeze') {
      const c = state.cards.find(x => x.id === t.dataset.cardId);
      c.frozen = !c.frozen;
      renderCards();
      openCardDetail(c);
      toast(c.frozen ? 'Carte gelée' : 'Carte réactivée', { type: c.frozen ? 'warn' : 'success', desc: c.frozen ? 'Aucun paiement ne passera' : 'Vous pouvez payer à nouveau' });
    } else if (action === 'reveal') {
      toast('Numéro · 4218 8124 7720 3091', { type:'info', desc:'Exp 09/29 · CVV 824 · masqué dans 10 s' });
    } else if (action === 'settings') {
      toast('Réglages avancés', { type:'info', desc:'Limites · pays autorisés · notifications' });
    }
  });

  // ============ INVEST SEGS ============
  $$('#invSegs .inv-seg').forEach(s => s.addEventListener('click', () => {
    $$('#invSegs .inv-seg').forEach(o => o.classList.remove('on'));
    s.classList.add('on');
    $$('[data-seg-panel]').forEach(p => { p.hidden = p.dataset.segPanel !== s.dataset.seg; });
  }));

  function holdTpl(h, kind) {
    return `
      <button class="hold" data-hold-kind="${kind}" data-hold-i="${h.i}">
        <span class="hold-av" style="background:${h.c};${h.fg?`color:${h.fg};`:''}">${h.i}</span>
        <span class="hold-info"><span class="hold-n">${h.n}</span><span class="hold-r">${h.r}</span></span>
        <span class="hold-spark"><svg viewBox="0 0 50 22" preserveAspectRatio="none"><path d="${h.spark}" fill="none" stroke="${h.dn?'#F29B8F':'var(--mint)'}" stroke-width="1.5"/></svg></span>
        <span class="hold-v"><span class="a num">${fmt(h.v,0)}</span><span class="d ${h.dn?'dn':''}">${h.d}</span></span>
      </button>`;
  }
  $('#stocksList').innerHTML = state.stocks.map(h => holdTpl(h, 'stock')).join('');
  $('#cryptoList').innerHTML = state.crypto.map(h => holdTpl(h, 'crypto')).join('');

  function renderVaults() {
    $('#vaultsList').innerHTML = state.vaults.map(v => `
      <button class="vault" data-vault-id="${v.id}">
        <div class="vault-h"><span class="vault-n">${v.emoji} ${v.n}</span><span class="apy">+${v.apy} %</span></div>
        <div class="vault-v num">${fmt(v.v,0)}<small> / ${fmt(v.t,0)} MAD</small></div>
        <div class="vault-bar"><div style="width:${(v.v/v.t*100).toFixed(0)}%"></div></div>
        <div class="vault-foot"><span>${(v.v/v.t*100).toFixed(1)} %</span><span>${v.due}</span></div>
      </button>`).join('');
  }
  renderVaults();

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-hold-i]');
    if (!t) return;
    const kind = t.dataset.holdKind;
    const list = kind === 'stock' ? state.stocks : state.crypto;
    const h = list.find(x => x.i === t.dataset.holdI);
    if (!h) return;
    $('#holdDetailTitle').textContent = h.n;
    $('#holdDetailBody').innerHTML = `
      <div style="text-align:center; padding:6px 0 18px;">
        <div class="hold-av" style="width:64px;height:64px;font-size:24px;margin:0 auto;background:${h.c};${h.fg?`color:${h.fg};`:''}">${h.i}</div>
        <div style="font-size:36px;font-weight:600;letter-spacing:-0.04em;margin-top:12px;" class="num">${fmt(h.v,2)} MAD</div>
        <div style="font-family:var(--mono);font-size:13px;color:${h.dn?'#F29B8F':'var(--mint)'};margin-top:4px;">${h.d} aujourd'hui</div>
        <div style="font-size:11px;color:var(--text-mute);margin-top:4px;">${h.r}</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button class="btn-primary" style="margin:0;" data-trade="buy" data-hold-n="${h.n}">Acheter</button>
        <button class="btn-secondary" style="margin:0;" data-trade="sell" data-hold-n="${h.n}">Vendre</button>
      </div>
      <div style="margin-top:18px;font-size:11px;color:var(--text-mute);text-align:center;font-family:var(--mono);">${kind==='stock'?'Fractions dès 50 MAD · 0 commission':'Garde MiCA · 0,99 % spread fixe'}</div>
      <div class="menu-group" style="margin-top:18px;">
        <button class="menu-item" data-toast='{"title":"Ordre programmé","desc":"Achat auto 200 MAD/sem"}'><span class="lbl">Achat récurrent</span><span class="ch">›</span></button>
        <button class="menu-item" data-toast='{"title":"Alerte créée","desc":"Vous serez notifié·e à +5 %"}'><span class="lbl">Définir une alerte</span><span class="ch">›</span></button>
        <button class="menu-item" data-toast='{"title":"Informations","desc":"Cours · graphique · actualités · KID"}'><span class="lbl">Détails & documents</span><span class="ch">›</span></button>
      </div>`;
    openS('holdDetail');
  });

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-trade]');
    if (!t) return;
    const buy = t.dataset.trade === 'buy';
    closeS();
    splash(buy ? 'Ordre d\'achat exécuté' : 'Ordre de vente exécuté', `${t.dataset.holdN} · 0 commission`);
  });

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-vault-id]');
    if (!t) return;
    const v = state.vaults.find(x => x.id === t.dataset.vaultId);
    if (!v) return;
    $('#vaultDetailTitle').textContent = `${v.emoji} ${v.n}`;
    const pct = (v.v / v.t * 100).toFixed(1);
    $('#vaultDetailBody').innerHTML = `
      <div style="text-align:center; padding:6px 0 18px;">
        <div style="font-size:42px;">${v.emoji}</div>
        <div style="font-size:36px;font-weight:600;letter-spacing:-0.04em;margin-top:8px;" class="num">${fmt(v.v,0)}<span style="font-size:18px;color:var(--text-mute);font-weight:500;"> / ${fmt(v.t,0)} MAD</span></div>
        <div style="font-family:var(--mono);font-size:12px;color:var(--mint);margin-top:4px;">+${v.apy} % APY · intérêts quotidiens</div>
      </div>
      <div class="vault-bar"><div style="width:${pct}%"></div></div>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-mute);margin-top:8px;font-family:var(--mono);"><span>${pct} % atteint</span><span>${v.due} restants</span></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:18px;">
        <button class="btn-primary" style="margin:0;" data-vault-action="deposit" data-vault-id="${v.id}">Déposer</button>
        <button class="btn-secondary" style="margin:0;" data-vault-action="withdraw" data-vault-id="${v.id}">Retirer</button>
      </div>
      <div class="menu-group" style="margin-top:16px;">
        <button class="menu-item" data-toggle="auto-vault"><span class="lbl">Versement auto · 500 MAD/mois</span><span class="toggle on" data-tog></span></button>
        <button class="menu-item" data-toggle="round-vault"><span class="lbl">Arrondi → ce coffre</span><span class="toggle" data-tog></span></button>
        <button class="menu-item" data-toast='{"title":"Coffre fermé","desc":"Solde rapatrié sur votre compte principal","type":"warn"}' style="color:#F29B8F;"><span class="lbl">Fermer le coffre</span></button>
      </div>`;
    openS('vaultDetail');
  });

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-vault-action]');
    if (!t) return;
    const v = state.vaults.find(x => x.id === t.dataset.vaultId);
    const deposit = t.dataset.vaultAction === 'deposit';
    const amt = 500;
    if (deposit) { v.v += amt; state.balanceMAD -= amt; }
    else         { v.v = Math.max(0, v.v - amt); state.balanceMAD += amt; }
    renderVaults(); renderBalance();
    closeS();
    splash(deposit ? `+${amt} MAD au coffre` : `−${amt} MAD du coffre`, `${v.emoji} ${v.n} · solde ${fmt(v.v,0)} MAD`);
  });

  // ============ CONTACTS ============
  $('#contactsList').innerHTML = `
    <input class="search-pill" style="width:100%;height:42px;padding:0 16px;margin-bottom:14px;" placeholder="Nom, IBAN, téléphone…" />
    ${state.contacts.map(c => `
      <button class="contact-row" data-contact-i="${c.i}">
        <span class="contact-av" style="background:${c.bg};${c.fg?`color:${c.fg};`:''}${c.border?'border:1.5px dashed var(--mint);':''}">${c.i}</span>
        <span class="contact-info"><span class="contact-n">${c.n}</span><span class="contact-r">${c.r}</span></span>
      </button>`).join('')}`;

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-contact-i]');
    if (!t) return;
    const c = state.contacts.find(x => x.i === t.dataset.contactI);
    $('#sendContact').innerHTML = `
      <span class="contact-av" style="background:${c.bg};${c.fg?`color:${c.fg};`:''}">${c.i}</span>
      <span class="contact-info"><span class="contact-n">${c.n}</span><span class="contact-r">${c.r}</span></span>
      <span class="ch" style="color:var(--text-mute);">›</span>`;
    closeS();
    openS('send');
  });

  // ============ SEND CALCULATIONS ============
  function recalcSend() {
    const from = $('#sendFromCurL').textContent;
    const to = $('#sendToCurL').textContent;
    const amt = parseAmt($('#sendFrom').value);
    // convert via MAD
    const inMad = amt * FX[from];
    const out = inMad / FX[to];
    $('#sendTo').value = fmt(out);
    $('#sendRate').textContent = `${from} / ${to} · ${(FX[from]/FX[to]).toFixed(4)}`;
  }
  $('#sendFrom').addEventListener('input', recalcSend);
  $('#sendSwap').addEventListener('click', () => {
    const a = $('#sendFromCurL').textContent;
    $('#sendFromCurL').textContent = $('#sendToCurL').textContent;
    $('#sendToCurL').textContent = a;
    recalcSend();
  });
  $('#sendConfirm').addEventListener('click', () => {
    const amt = parseAmt($('#sendFrom').value);
    const cur = $('#sendFromCurL').textContent;
    const mad = amt * FX[cur];
    state.balanceMAD -= mad;
    state.transactions.unshift({ id: Date.now(), n:'Transfert · Fatima Bakkali', cat:'Transfert', when:'À l\'instant', v:-mad, c:'linear-gradient(135deg,#FF8FC8,#C1487E)', i:'FB' });
    renderBalance(); renderTx(); renderAllTx();
    closeS();
    splash('Transfert envoyé · ~10 sec.', `${fmt(amt)} ${cur} → ${$('#sendTo').value} ${$('#sendToCurL').textContent}`);
  });

  // ============ EXCHANGE ============
  function recalcExchange() {
    const from = $('#exFromCurL').textContent;
    const to = $('#exToCurL').textContent;
    const amt = parseAmt($('#exFrom').value);
    const inMad = amt * FX[from];
    const out = inMad / FX[to];
    $('#exTo').value = fmt(out);
    $('#exRate').textContent = `${from} / ${to} · ${(FX[from]/FX[to]).toFixed(4)}`;
  }
  $('#exFrom').addEventListener('input', recalcExchange);
  $('#exSwap').addEventListener('click', () => {
    const a = $('#exFromCurL').textContent;
    $('#exFromCurL').textContent = $('#exToCurL').textContent;
    $('#exToCurL').textContent = a;
    recalcExchange();
  });
  $('#exConfirm').addEventListener('click', () => {
    const from = $('#exFromCurL').textContent, to = $('#exToCurL').textContent;
    closeS();
    splash('Échange exécuté', `${$('#exFrom').value} ${from} → ${$('#exTo').value} ${to} · 0 % marge`);
  });

  // ============ ADD AMOUNT EDITABLE ============
  // (handled inline via contenteditable; src buttons trigger the recharge)

  // ============ NEW VAULT ============
  $('#newVaultConfirm').addEventListener('click', () => {
    const name = $('#newVaultName').value.trim() || 'Nouvel objectif';
    const target = parseAmt($('#newVaultTarget').value) || 10000;
    state.vaults.push({ id: 'v'+Date.now(), emoji:'◆', n:name, v:0, t:target, apy:4.2, due:'·' });
    renderVaults();
    closeS();
    splash('Coffre créé', `${name} · objectif ${fmt(target,0)} MAD`);
  });

  // ============ NEW CARD ============
  $('#newCardConfirm').addEventListener('click', () => {
    const name = $('#newCardName').value.trim() || 'Carte virtuelle';
    const limit = parseAmt($('#newCardLimit').value) || 500;
    const num = '•••• ' + Math.floor(1000 + Math.random()*9000);
    state.cards.push({ id:'v'+Date.now(), tier:name, name:'Visa virtuelle', num, frozen:false, theme:'cc-pro', monthSpend:0, limit });
    renderCards();
    closeS();
    splash('Carte virtuelle créée', `${name} · ${num} · limite ${fmt(limit,0)} MAD`);
  });

  // ============ COPY IBAN ============
  $('#copyIban').addEventListener('click', () => {
    const v = $('#ibanV').textContent;
    if (navigator.clipboard) navigator.clipboard.writeText(v).catch(()=>{});
    toast('IBAN copié', { type:'success', desc: v });
  });

  // ============ RANGE PILLS (chart) ============
  $$('[data-range] button').forEach(b => b.addEventListener('click', () => {
    b.parentElement.querySelectorAll('button').forEach(o => o.classList.remove('on'));
    b.classList.add('on');
  }));

  // initial recalcs
  recalcSend(); recalcExchange();
})();
