/* Owner: memberState. Exports create() through KiwiTeamParts.memberState.
 * Window reads: Kiwi, KiwiCloudDoc, KiwiConfig, KiwiPlanningCore, KiwiTeamFormer, KiwiVenue, __kiwiTeamV2, __kiwiTenantPurging, addEventListener, dispatchEvent.
 * Instance exports: isCode, memberCode, codeUnresolved, rosterHasUnresolved, diskMembers, outboundMembers, fillCodes, applyServerCodes, reservedCode, publishPins, teamAccount, rosterWriteBlocked, loadCustomTeams, cleanRemoved, mergeRemoved, cleanLocks, mergeLocks, persistTeams, afterTeamChange, saveCustomTeams, mergeByDay, mergeTeamDoc, teamCloudInit, teamReadTimedOut, hydrateCodes, teamCloudBind, teamCloudPush, ensureVenueData, roster, getMembers, getFormer, leave, getHours, getShifts, periodOffsets, current, setPageActive, resetReadFailure.
 * lexical imports: fetchDeadline, teamKey, teamVenueKey, teamSlug, memberBelongsToStore, scopeTeamDoc, persistableTeamKey, memberFullName, restorePeriodLock, buildPeriod, render, trLang, toast, seedFor, seedHours.
 * Mutable persistence and credential knowledge belong only to memberState. */
(function () {
  'use strict';
  window.KiwiTeamParts ||= {};
  const parts = window.KiwiTeamParts;
  parts.memberState = Object.freeze({ create(deps) {
  const {
    fetchDeadline,
    teamKey,
    teamVenueKey,
    teamSlug,
    memberBelongsToStore,
    scopeTeamDoc,
    persistableTeamKey,
    memberFullName,
    restorePeriodLock,
    buildPeriod,
    render: renderNow,
    trLang,
    toast,
    seedFor,
    seedHours,
  } = deps;
  let pageActive = false;
  /* ═══════════════ LES CODES NE RESTENT PAS SUR LE DISQUE ═══════════════════
   * Chaque salarié porte le code à quatre chiffres qui lui ouvre la caisse et
   * l'app employé (`pinCode` / `password`). Il était écrit EN CLAIR dans
   * localStorage (kiwiTeamV2:custom) : lisible dans n'importe quel navigateur où
   * le patron a ouvert Équipe (CLAUDE.md §6). Le patron, lui, doit continuer de
   * le LIRE ici — c'est voulu, voir functions/api/store.js › stripTeamCodes.
   *
   * La règle : le disque ne garde un code que tant que le serveur ne l'a pas.
   *   · le code vit en mémoire (memberState.current()), comme avant ;
   *   · persistTeams() l'ôte de la copie locale d'un salarié SEULEMENT si le
   *     serveur a confirmé ce code (`serverCodes` : lu par hydrateCodes(), ou
   *     accepté par une remontée réussie). Un code que le serveur n'a pas ne
   *     quitte jamais le disque : jamais de perte ;
   *   · un salarié dont le code a été ôté porte `hasCode: true` (jamais le code),
   *     et le patron le retrouve au chargement depuis la copie serveur.
   *
   * ⚠ Le danger n'est pas la lecture, c'est le RENVOI. La remontée du roster
   * (staff_pins, le document `team`, d'où l'app employé tire ses accès)
   * REMPLACE ce que le serveur porte par ce que le navigateur envoie : un
   * navigateur qui a oublié des codes les effacerait chez le serveur, et les
   * caissières se retrouveraient devant un pavé qui n'ouvre plus. Donc, tant
   * qu'un salarié a `hasCode` sans code en mémoire (« non résolu »), RIEN ne part :
   * ni publishPins(), ni la remontée du document (canPush de cloud-doc.js). */
  /* ═══════════════ PUBLISH THE ROSTER'S CODES TO THE TILL ═══════════════
   * The till does not read this roster: it asks /api/config for the store's
   * staff codes (see the PIN gate in assets/caisse-pairing.js). Only the
   * onboarding wizard ever wrote there, so a cashier hired afterwards had a code
   * on their profile that the till had never heard of — the owner typed it and
   * got "Code incorrect". Every roster change now republishes.
   *
   * /api/config REPLACES the store's whole code list, so we always send the FULL
   * roster — sending only the new hire would silently revoke everyone else,
   * including the owner's own code from onboarding. Real (custom, onboarded)
   * venues only: a demo venue has no session, and pushing seeded demo staff into
   * a real merchant's row is exactly the leak the venue split exists to prevent.
   * Fail-soft — no endpoint, no session, offline: the roster is still saved
   * locally and this is a no-op. */
  /* ═══════════════ LA COPIE SERVEUR ═══════════════════════════════════════
   * Ce roster n'avait AUCUN appel réseau. Vingt salariés, leurs contrats, leurs
   * taux horaires, et quatre semaines de planning ne vivaient que dans le
   * localStorage du navigateur qui les avait saisis : le commerçant ouvrait Kiwi
   * sur l'iPad du comptoir et trouvait une équipe vide, avec une masse salariale
   * à zéro. La page s'appelle « Paie & planning » — c'est de l'argent, et il
   * faut le ressaisir à chaque appareil.
   *
   * On miroite donc par MAGASIN vers /api/store (assets/cloud-doc.js), qui porte
   * les trois règles : ne jamais perdre de donnée sur une panne, ne jamais
   * écraser l'autre appareil, ne jamais pousser avant d'avoir lu.
   *
   * La clé est le slug du magasin, pas `teamKey()`. teamKey d'une venue
   * personnalisée EST son identifiant de venue, que venues.js tire de l'horloge
   * à la création ou du slug à l'adoption : deux navigateurs du même commerçant
   * ne s'accordent jamais dessus. cloud-doc.js fait la traduction.
   *
   * Le stockage local, lui, ne bouge pas d'un octet : kiwiTeamV2:custom garde
   * ses seaux par venue, et toutes les lectures existantes trouvent leur roster
   * là où il a toujours été. */
  /* Les deux peintures de ce module arrivent en arrière-plan (document tiré,
   * codes relus après une lecture ratée). render() referme l'éditeur de service :
   * au milieu d'une saisie d'horaire, le gérant perdait ce qu'il tapait (wifi
   * faible, relecture qui réussit pendant qu'il tape). Tant que l'éditeur est
   * ouvert, la peinture repasse un peu plus tard. */
  let paintWait = null;
  function render() {
    if (document.querySelector('.kt-shpop')) { clearTimeout(paintWait); paintWait = setTimeout(() => { if (pageActive) render(); }, 400); return; }
    return renderNow();
  }
  function isCode(v) { return /^\d{4}$/.test(String(v || '').trim()); }

  function memberCode(m) {
    if (!m) return '';
    if (isCode(m.pinCode)) return String(m.pinCode).trim();
    return isCode(m.password) ? String(m.password).trim() : '';
  }

  function codeUnresolved(m) { return !!(m && m.hasCode && !memberCode(m)); }

  function rosterHasUnresolved(members) { return (Array.isArray(members) ? members : []).some(codeUnresolved); }

  function diskMembers(members, serverCodes) {
    const known = serverCodes || {};
    return (Array.isArray(members) ? members : []).map((m) => {
      const code = memberCode(m);
      if (!m || !code || !m.id || known[m.id] !== code) return m;
      const { pinCode, password, ...rest } = m;
      return { ...rest, hasCode: true };
    });
  }

  function outboundMembers(members) {
    return (Array.isArray(members) ? members : []).map((m) => {
      if (!m || !('hasCode' in m)) return m;
      const { hasCode, ...rest } = m;
      return rest;
    });
  }

  /* L'équipe lue sous le verrou n'a que l'identité : une clé absente y veut dire « pas montrée »,
     jamais « vidée » (vider écrit '' ou 0). On la reprend donc de la copie entière. Codes à part. */
  function fillFields(m, full) {
    if (!m || !full) return m;
    let out = m;
    Object.keys(full).forEach((k) => {
      if (k in m || k === 'pinCode' || k === 'password' || k === 'hasCode') return;
      if (k === 'jobLabels' && full.function !== m.function) return;
      if (out === m) out = { ...m };
      out[k] = full[k];
    });
    return out;
  }

  function fillCodes(members, theirs) {
    const byId = Object.create(null);
    (Array.isArray(theirs) ? theirs : []).forEach((t) => { if (t && t.id) byId[t.id] = t; });
    return (Array.isArray(members) ? members : []).map((row) => {
      const m = row && fillFields(row, byId[row.id]);
      if (!m || memberCode(m)) return m;
      const code = memberCode(byId[m.id]);
      return code ? { ...m, pinCode: code, password: code } : m;
    });
  }

  function applyServerCodes(members, serverMembers, serverCodes) {
    const known = { ...(serverCodes || {}) };
    const theirs = Array.isArray(serverMembers) ? serverMembers : [];
    const readable = theirs.some((t) => memberCode(t));
    const byId = Object.create(null);
    theirs.forEach((t) => {
      if (!t || !t.id) return;
      byId[t.id] = t;
      const c = memberCode(t);
      if (c) known[t.id] = c;
    });
    const out = (Array.isArray(members) ? members : []).map((row) => {
      const m = row && fillFields(row, byId[row.id]);
      if (!m || memberCode(m)) return m;
      const c = m.id && known[m.id];
      if (c) return { ...m, pinCode: c, password: c };
      if (m.hasCode && readable) { const { hasCode, ...rest } = m; return rest; }
      return m;
    });
    return { members: out, serverCodes: known };
  }

  const serverCodes = Object.create(null);
  /* Deux salariés, un code : refusé à voix haute (toast nommant les deux), jamais l'un des deux écarté en silence. */
  const DUP_MSG = {
    fr: (a, b) => `${a} et ${b} ont le même code de caisse. Rien n'a été envoyé à la caisse : changez l'un des deux.`,
    en: (a, b) => `${a} and ${b} have the same till code. Nothing was sent to the till: change one of the two.`,
    ar: (a, b) => `${a} و${b} لهما نفس رمز الصندوق. لم يُرسَل شيء إلى الصندوق: غيّر أحد الرمزين.`,
  };
  /* 0001 ouvre l'écran cuisine de la caisse avant tout code de salarié (routeAccessPin) : aucun salarié ne peut le porter. */
  function reservedCode(code) { return String(code == null ? '' : code).trim() === '0001'; }
  function duplicateCodeHolders(members) {
    const holder = Object.create(null);
    for (const m of members) {
      const code = memberCode(m), other = code && holder[code];
      if (other && other !== m && !(m.id && other.id === m.id)) return { a: other, b: m };
      if (code) holder[code] = other || m;
    }
    return null;
  }
  /* opts.auto : envoi déclenché par le chargement, pas par une saisie (merchant-config.js › syncPins). */
  function publishPins(opts) {
    try {
      const venue = window.KiwiVenue?.getCurrentVenueData?.();
      if (!venue || !venue.custom) return;                  // demo seed never leaves the browser
      if (!window.KiwiConfig || !window.KiwiConfig.syncPins) return;
      const pins = [];
      const roster = getMembers(teamKey(venue));
      /* Un salarié dont le code n'est pas encore revenu du serveur : publier
         maintenant REMPLACERAIT staff_pins sans lui, et sa caisse ne l'ouvrirait
         plus. On attend que le roster soit complet (hydrateCodes). */
      if (rosterHasUnresolved(roster)) return;
      const clash = duplicateCodeHolders(roster);
      if (clash) { toast((DUP_MSG[trLang()] || DUP_MSG.fr)(memberFullName(clash.a), memberFullName(clash.b)), { type: 'pend' }); return; }
      roster.forEach((m) => {
        const code = memberCode(m);
        if (!code) return;                                  // no code yet
        pins.push({
          memberId: m.id || '', code, name: memberFullName(m),
          firstName: m.firstName || '', lastName: m.lastName || '',
          email: m.email || '', role: m.function || m.department || 'staff',
          department: m.department || '', venueSlug: m.venueSlug || '',
        });
      });
      window.KiwiConfig.syncPins(pins, opts);
    } catch (_) {}
  }

  function getShifts(venueType) { return window.__kiwiTeamV2.shiftsByVenue[venueType] || {}; }

  const LS_TEAM = 'kiwiTeamV2:custom';

  function teamAccount() { try { return String(localStorage.getItem('kiwiAccountKey') || '').trim().toLowerCase(); } catch (_) { return ''; } }

  let ROSTER_ACCOUNT = teamAccount();

  function rosterWriteBlocked() {
    if (window.__kiwiTenantPurging === true) return true;
    const a = teamAccount();
    return !!(ROSTER_ACCOUNT && a && a !== ROSTER_ACCOUNT);
  }

  function loadCustomTeams() {
    try {
      ROSTER_ACCOUNT = teamAccount();
      const raw = JSON.parse(localStorage.getItem(LS_TEAM) || '{}');
      if (raw && raw.account && ROSTER_ACCOUNT && String(raw.account).toLowerCase() !== ROSTER_ACCOUNT) return;
      const root = window.__kiwiTeamV2;
      Object.keys(raw.byVenue || {}).forEach((k) => {
        if (persistableTeamKey(k)) {
          root.byVenue[k] = raw.byVenue[k];
          (root.mergeByVenue || (root.mergeByVenue = {}))[k] = (raw.mergeByVenue || {})[k];
          root.hoursByVenue[k] = (raw.hoursByVenue || {})[k] || {};
          root.shiftsByVenue[k] = (raw.shiftsByVenue || {})[k] || {};
          root.planningByVenue[k] = window.KiwiPlanningCore?.normalize?.((raw.planningByVenue || {})[k], root.byVenue[k]) || (raw.planningByVenue || {})[k] || {};
          root.locksByVenue[k] = cleanLocks((raw.locksByVenue || {})[k]);
          root.removedByVenue[k] = cleanRemoved((raw.removedByVenue || {})[k]);
          root.formerByVenue[k] = window.KiwiTeamFormer.merge((raw.formerByVenue || {})[k], null, root.removedByVenue[k]);
          window.Kiwi?.__teamMerge?.remember(root, k);
        }
      });
    } catch (_) {}
  }

  const REMOVED_CAP = 200;

  function cleanRemoved(src) {
    const byId = Object.create(null);
    (Array.isArray(src) ? src : []).forEach((r) => {
      const id = r && typeof r.id === 'string' ? r.id.slice(0, 96) : '';
      if (!id) return;
      const seen = byId[id], erased = r.erased === true || !!(seen && seen.erased);   // « Ajouté par erreur » ne se perd jamais
      byId[id] = { id, ts: Math.max(Number(r.ts) || 0, seen ? seen.ts : 0), ...(erased ? { erased } : {}) };
    });
    return Object.keys(byId).map((id) => byId[id]).sort((a, b) => b.ts - a.ts).slice(0, REMOVED_CAP);
  }

  function mergeRemoved(a, b) { return cleanRemoved([].concat(a || [], b || [])); }

  const LOCK_KEY_RE = /^(week|fortnight|month):\d{4}-\d{2}-\d{2}:\d{4}-\d{2}-\d{2}$/;

  function cleanLocks(src) {
    const out = {};
    Object.keys(src || {}).forEach((key) => {
      const v = src[key];
      if (!LOCK_KEY_RE.test(key) || !v || typeof v !== 'object') return;
      out[key] = { locked: !!v.locked, at: Number(v.at) || 0 };
    });
    return out;
  }

  function mergeLocks(mine, theirs) {
    const out = cleanLocks(theirs);
    const own = cleanLocks(mine);
    Object.keys(own).forEach((key) => { if (!out[key] || own[key].at >= out[key].at) out[key] = own[key]; });
    return out;
  }

  function persistTeams() {
    if (rosterWriteBlocked()) return;
    try {
      const root = window.__kiwiTeamV2;
      const out = { mergeByVenue: {}, account: teamAccount() || ROSTER_ACCOUNT, byVenue: {}, hoursByVenue: {}, shiftsByVenue: {}, planningByVenue: {}, locksByVenue: {}, removedByVenue: {}, formerByVenue: {} };
      Object.keys(root.byVenue).forEach((k) => {
        if (persistableTeamKey(k)) {
          out.byVenue[k] = diskMembers(root.byVenue[k], serverCodes);
          out.mergeByVenue[k] = (root.mergeByVenue || {})[k];
          out.hoursByVenue[k] = root.hoursByVenue[k] || {};
          out.shiftsByVenue[k] = root.shiftsByVenue[k] || {};
          out.planningByVenue[k] = root.planningByVenue[k] || {};
          out.locksByVenue[k] = root.locksByVenue[k] || {};
          out.removedByVenue[k] = root.removedByVenue[k] || [];
          out.formerByVenue[k] = root.formerByVenue[k] || [];
        }
      });
      localStorage.setItem(LS_TEAM, JSON.stringify(out));
    } catch (_) {}
  }

  function afterTeamChange() {
    // Every roster change reaches the till from here — one place, so a future
    // mutation path can't forget to publish and quietly leave a cashier locked out.
    publishPins();
    /* La carte Équipe de l'accueil lit ce roster. Sans ce signal elle gardait
     * l'état du chargement : on saisissait les heures sur Paie, on revenait à
     * l'accueil, et elle annonçait encore « 0 sur 3 en service » jusqu'au
     * prochain rechargement. */
    try { window.dispatchEvent(new Event('kiwi-team-changed')); } catch (_) {}
  }

  function saveCustomTeams() {
    if (rosterWriteBlocked()) return;
    const state = window.__kiwiTeamV2;
    Object.keys(state.byVenue).filter(persistableTeamKey).forEach(k => window.Kiwi?.__teamMerge?.stamp(state, k));
    persistTeams();
    afterTeamChange();
    teamCloudPush();
  }

  function mergeByDay(mine, theirs, alive) {
    const out = {};
    const put = (src) => Object.keys(src || {}).forEach((mid) => {
      if (alive && !alive[mid]) return;               // salarié disparu des deux côtés
      const days = src[mid] || {};
      const dst = out[mid] || (out[mid] = {});
      Object.keys(days).forEach((d) => { if (!(d in dst)) dst[d] = days[d]; });
    });
    put(mine); put(theirs);                            // le nôtre pose sa case en premier
    return out;
  }

  function mergeTeamDoc(mine, theirs) {
    const slug = teamSlug();
    mine = scopeTeamDoc(mine, slug);
    theirs = scopeTeamDoc(theirs, slug);
    const seen = Object.create(null);
    const members = [];
    /* Une suppression EST enregistrée : l'union ne ressuscite plus un salarié
     * dont l'un des deux côtés porte la pierre tombale. */
    const removed = mergeRemoved(mine && mine.removed, theirs && theirs.removed);
    if (window.Kiwi?.__teamMerge) return window.Kiwi.__teamMerge.merge(mine, theirs, removed, fillCodes);
    const gone = Object.create(null);
    removed.forEach((r) => { gone[r.id] = 1; });
    const take = (m) => { const id = m && m.id; if (!id || seen[id] || gone[id]) return; seen[id] = 1; members.push(m); };
    ((mine && mine.members) || []).forEach(take);
    ((theirs && theirs.members) || []).forEach(take);
    const former = window.KiwiTeamFormer.merge(mine.former, theirs.former, removed), paid = { ...seen };
    former.forEach((m) => { paid[m.id] = 1; });
    return {
      members: fillCodes(members, theirs && theirs.members),
      former,
      removed,
      hours: mergeByDay(mine && mine.hours, theirs && theirs.hours, paid),
      shifts: mergeByDay(mine && mine.shifts, theirs && theirs.shifts, seen),
      planning: window.KiwiPlanningCore?.merge?.(mine && mine.planning, theirs && theirs.planning, members) || mine.planning || theirs.planning || {},
      locks: mergeLocks(mine && mine.locks, theirs && theirs.locks),
    };
  }

  let teamCloud = null;

  function teamCloudInit() {
    if (teamCloud || !window.KiwiCloudDoc) return teamCloud;
    teamCloud = window.KiwiCloudDoc.attach({
      feature: 'team',
      ask: '&former=1',         // cette page connaît ceux qui sont partis (functions/api/_team-former.js › teamView)
      slug: () => teamSlug(),
      read: () => {
        const k = teamVenueKey();
        const root = window.__kiwiTeamV2;
        if (!k) return { members: [], former: [], removed: [], hours: {}, shifts: {}, planning: {}, locks: {} };
        return scopeTeamDoc({
          fieldEdits: (root.mergeByVenue || {})[k],
          members: outboundMembers(root.byVenue[k] || []),
          former: root.formerByVenue[k] || [],
          removed: root.removedByVenue[k] || [],
          hours: root.hoursByVenue[k] || {},
          shifts: root.shiftsByVenue[k] || {},
          planning: root.planningByVenue[k] || {},
          locks: root.locksByVenue[k] || {},
        }, teamSlug());
      },
      write: (doc) => {
        const k = teamVenueKey();
        if (!k || !doc) return;
        const root = window.__kiwiTeamV2;
        const clean = scopeTeamDoc(doc, teamSlug());
        root.byVenue[k] = clean.members;
        (root.mergeByVenue || (root.mergeByVenue = {}))[k] = clean.fieldEdits;
        root.removedByVenue[k] = clean.removed;
        root.formerByVenue[k] = clean.former;
        root.hoursByVenue[k] = clean.hours;
        root.shiftsByVenue[k] = clean.shifts;
        root.planningByVenue[k] = clean.planning;
        root.locksByVenue[k] = clean.locks;
        window.Kiwi?.__teamMerge?.remember(root, k);
        window.Kiwi?.__teamMerge?.notice(clean);
        restorePeriodLock(root, root.periodKind, buildPeriod(root.periodKind));
        persistTeams();          // surtout PAS saveCustomTeams : pas de re-remontée
        afterTeamChange();       // le till et la carte d'accueil apprennent l'équipe
      },
      merge: mergeTeamDoc,
      /* Voir « LES CODES NE RESTENT PAS SUR LE DISQUE » : un roster qui a oublié des
         codes ne remonte pas (il les effacerait chez le serveur). */
      canPush: () => {
        const k = teamVenueKey();
        const ok = !k || !rosterHasUnresolved(window.__kiwiTeamV2.byVenue[k]);
        if (!ok) { heldPush = true; retryHydrate(); }
        return ok;
      },
      onPushed: (doc) => {
        let changed = false;
        ((doc && doc.members) || []).forEach((m) => {
          const c = memberCode(m);
          if (c && m.id && serverCodes[m.id] !== c) { serverCodes[m.id] = c; changed = true; }
        });
        if (changed) persistTeams();           // le serveur l'a : le disque peut le lâcher
      },
      isEmpty: (d) => !d || !((d.members && d.members.length) || (d.removed && d.removed.length)),
      // Le roster vient d'arriver du serveur : la page ouverte doit le montrer,
      // sinon le commerçant regarde une équipe vide qui n'existe plus.
      onPullError: teamReadTimedOut,
      onPulled: () => { teamReadFailed = false; if (pageActive) { try { render(); } catch (_) {} } },
    });
    return teamCloud;
  }

  let heldPush = false;
  let teamReadFailed = false;
  /* Une remontée retenue attend les codes, et seule hydrateCodes() les ramène.
   * Elle ne tournait qu'une fois, à l'ouverture : si cette lecture échouait
   * (iPad sur un wifi faible), plus rien de l'équipe ne partait de toute la
   * session, planning compris, et la page modifiée ne relisait plus le serveur
   * (Jon's Burgers, 4 déc. 2026 : planning saisi, `shifts: {}` chez le serveur).
   * On relit donc les codes tant qu'une remontée attend, de plus en plus espacé. */
  let hydrateTimer = null, hydrateDelay = 3000;
  function retryHydrate() {
    if (hydrateTimer) return;
    hydrateTimer = setTimeout(() => {
      hydrateTimer = null;
      hydrateCodes().then((ok) => {
        if (ok) { hydrateDelay = 3000; publishPins({ auto: true }); return; }
        hydrateDelay = Math.min(60000, hydrateDelay * 2);
        if (heldPush) retryHydrate();
      });
    }, hydrateDelay);
  }

  function teamReadTimedOut(error) {
    if (!error || error.code !== 'timeout' || !pageActive || teamReadFailed) return;
    teamReadFailed = true;
    const copy = { fr: 'Le réseau ne répond pas. Réessayez.', en: 'The network is not responding. Please retry.', ar: 'الشبكة لا تستجيب. حاول مرة أخرى.' };
    toast(copy[trLang()] || copy.fr, {type: 'pend'});
  }

  function hydrateCodes() {
    const c = teamCloudInit();
    const slug = teamSlug();
    const k = teamVenueKey();
    if (!c || !slug || !k || !c.enabled()) return Promise.resolve(false);
    return fetchDeadline('/api/store?feature=team&former=1&merchant=' + encodeURIComponent(slug), { headers: { Accept: 'application/json' } })
      .then((r) => (r && r.ok ? r.json() : null))
      .then((res) => {
        if (!res || slug !== teamSlug() || k !== teamVenueKey()) return false;
        teamReadFailed = false;
        const root = window.__kiwiTeamV2, theirs = res.data || {};
        const applied = applyServerCodes(root.byVenue[k] || [], theirs.members, serverCodes);
        Object.assign(serverCodes, applied.serverCodes);
        /* Ceux qui sont partis, et leurs heures : la copie rangée par une version d'avant ne les a pas, et son signet la dit
           pourtant à jour. Le serveur sort aussi de l'équipe, à l'enregistrement, qui a passé son dernier jour. */
        const removed = root.removedByVenue[k] = mergeRemoved(root.removedByVenue[k], theirs.removed), gone = new Set(removed.map((r) => r.id));
        const hours = root.hoursByVenue[k] || (root.hoursByVenue[k] = {});
        root.formerByVenue[k] = window.KiwiTeamFormer.merge(root.formerByVenue[k], theirs.former, removed);
        root.formerByVenue[k].forEach(({ id }) => { if (!hours[id] && theirs.hours && theirs.hours[id]) hours[id] = theirs.hours[id]; });
        root.byVenue[k] = applied.members.filter((m) => !(m && gone.has(m.id)));
        window.Kiwi?.__teamMerge?.remember(root, k);   // rendu par le serveur : pas une saisie d'ici
        persistTeams();                       // ce que le serveur a confirmé quitte le disque
        if (!rosterHasUnresolved(applied.members) && heldPush) { heldPush = false; c.push(0, true); }
        if (pageActive) { try { render(); } catch (_) {} }
        if (res.redacted) rereadOpen();
        return !res.redacted;   // l'équipe réduite (verrou, session expirée) n'est pas la fiche entière : l'éditeur ne s'ouvre pas dessus
      })
      .catch((error) => { teamReadTimedOut(error); return false; });
  }

  function teamCloudBind() {
    const c = teamCloudInit();
    if (c) return Promise.resolve().then(() => c.bind()).then(() => hydrateCodes()).then((ok) => { if (ok) publishPins({ auto: true }); }).catch(() => { heldPush = true; retryHydrate(); teamReadTimedOut({ code: 'timeout' }); });
  }

  /* Lue sous le verrou, l'équipe arrive sans salaires, e-mails ni codes. Elle se relit dès que le
   * code est tapé : sur un téléphone neuf, Équipe, la paie et la marge restaient « non renseigné »
   * jusqu'à la première modification (25 déc. 2026). Une seule fois, session expirée comprise. */
  let openWait = false, openReads = 0;
  function rereadOpen() {
    const again = () => { openWait = false; hydrateCodes().then((ok) => { if (!ok) return; publishPins({ auto: true }); try { window.dispatchEvent(new Event('kiwi-team-changed')); } catch (_) {} }); };
    if (openWait) return;
    if (document.documentElement.hasAttribute('data-kiwi-locked')) { openWait = true; window.addEventListener('kiwi:writes-open', again, { once: true }); }
    else if (!openReads++) again();
  }

  function teamCloudPush() {
    const c = teamCloudInit();
    if (c) c.push();
  }

  function ensureVenueData(venue) {
    const root = window.__kiwiTeamV2;
    const key = teamKey(venue);
    if (!root.byVenue[key]) root.byVenue[key] = (venue && venue.custom) ? [] : seedFor((venue && venue.type) || 'restaurant');
    if (venue && venue.custom) {
      const slug = teamSlug();
      if (slug) {
        const before = root.byVenue[key];
        const kept = before.filter((m) => memberBelongsToStore(m, slug));
        if (kept.length !== before.length) {
          root.byVenue[key] = kept;
          const alive = Object.create(null);
          kept.forEach((m) => { if (m && m.id) alive[m.id] = 1; });
          root.shiftsByVenue[key] = mergeByDay(root.shiftsByVenue[key], null, alive);
          (root.formerByVenue[key] || []).forEach((m) => { alive[m.id] = 1; });
          root.hoursByVenue[key] = mergeByDay(root.hoursByVenue[key], null, alive);
          persistTeams();
          setTimeout(() => { afterTeamChange(); teamCloudPush(); }, 0);
        }
      }
    }
    // seedHours() invents 4–8 h a day so the pitch demo looks staffed. A REAL
    // store must never be handed hours nobody worked: those hours are now money
    // on Paie & planning ("à payer · période" = base salaries + hours × rate), so
    // seeding one would quote the owner a wage bill for a shift that never
    // happened. A real store starts at zero and fills in from the planning grid.
    const fresh = !root.hoursByVenue[key];
    if (fresh) {
      root.hoursByVenue[key] = (venue && venue.custom)
        ? {}
        : seedHours(root.byVenue[key], buildPeriod(root.periodKind).days);
    }
    if (!root.planningByVenue[key]) root.planningByVenue[key] = window.KiwiPlanningCore?.blank?.() || {};
    root.planningByVenue[key] = window.KiwiPlanningCore?.normalize?.(root.planningByVenue[key], root.byVenue[key]) || root.planningByVenue[key];
    /* la démo : une vraie semaine à la place d'heures au hasard (assets/sky/sample-week.js) */
    if (fresh && !(venue && venue.custom) && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'team', take: (f) => f(root, key) } }));
    return root;
  }

  /* La liste enregistrée, à modifier. */
  function roster(venueType) { return window.__kiwiTeamV2.byVenue[venueType] || []; }

  const storeToday = () => window.KiwiPlanningCore.storeToday();
  function over(venueType) {
    const leaving = roster(venueType).filter((m) => m && m.lastDay);
    return leaving.length ? leaving.filter((m) => window.KiwiTeamFormer.isOver(m, storeToday())) : leaving;
  }

  /* L'équipe d'aujourd'hui, à montrer : sans ceux dont le dernier jour est passé. Rien n'est écrit parce qu'une date est
     passée (team/former.js › isOver). */
  function getMembers(venueType) {
    const gone = over(venueType);
    return gone.length ? roster(venueType).filter((m) => !gone.includes(m)) : roster(venueType);
  }

  /* Ceux qui l'ont quittée : ils comptent encore dans la paie des jours où ils y étaient (pay-rule.js › paidPeople). */
  function getFormer(venueType) {
    const gone = over(venueType).map((m) => window.KiwiTeamFormer.record(m, m.lastDay, 0));
    return [...gone, ...(window.__kiwiTeamV2.formerByVenue[venueType] || [])];
  }

  /* Quelqu'un s'en va (team/leaving.js). Un dernier jour à venir : il reste dans l'équipe jusque-là, et '' annule son
     départ. Aujourd'hui, avant, ou déjà parti : il la quitte, sa paie et ses heures restent. `erased` (« Ajouté par
     erreur ») : rien ne reste. Rend sa fiche, ou null quand il n'y a rien à faire. */
  function leave(venueType, id, lastDay, erased) {
    const root = window.__kiwiTeamV2, Former = window.KiwiTeamFormer, list = roster(venueType), left = root.formerByVenue[venueType] || [];
    const m = list.find((x) => x.id === id), before = left.find((x) => x.id === id);
    const past = Former.isDay(lastDay) && lastDay <= storeToday();
    if (!m && !(before && (past || erased))) return null;
    if (m && !past && !erased) { m.lastDay = Former.isDay(lastDay) ? lastDay : ''; saveCustomTeams(); return m; }
    const now = Date.now();
    if (m) list.splice(list.indexOf(m), 1);
    if (erased) delete (root.hoursByVenue[venueType] || {})[id];
    delete (root.shiftsByVenue[venueType] || {})[id];   // ses services à venir partent du planning
    root.removedByVenue[venueType] = mergeRemoved(root.removedByVenue[venueType], [{ id, ts: now, ...(erased ? { erased } : {}) }]);
    root.formerByVenue[venueType] = Former.merge(left, erased ? [] : [Former.record(m || before, lastDay, Math.max(now, before ? before.at + 1 : 0))], root.removedByVenue[venueType]);
    saveCustomTeams();
    return m || before;
  }

  function getHours(venueType) { return window.__kiwiTeamV2.hoursByVenue[venueType] || {}; }

  if (!window.__kiwiTeamV2) window.__kiwiTeamV2 = { byVenue: {}, hoursByVenue: {}, shiftsByVenue: {}, planningByVenue: {}, periodKind: 'week', periodLocked: false };
  if (!window.__kiwiTeamV2.shiftsByVenue) window.__kiwiTeamV2.shiftsByVenue = {};
  if (!window.__kiwiTeamV2.planningByVenue) window.__kiwiTeamV2.planningByVenue = {};
  /* Period navigation is intentionally UI state: it never changes or copies
   * the saved shifts until the manager edits the newly displayed dates. */
  const periodOffsets = { week:0, fortnight:0, month:0 };
  /* Validated periods, per venue: { 'week:2026-10-05:2026-10-11': { locked, at } }.
   * They used to live in a plain object in this closure. « Période verrouillée ·
   * heures envoyées au planning » was announced, and the lock vanished on reload
   * or simply did not exist on the counter's iPad. They now travel with the
   * team document (locks), and `at` decides between two devices: the later
   * validate or unlock wins, so an unlock is never undone by a merge. */
  if (!window.__kiwiTeamV2.locksByVenue) window.__kiwiTeamV2.locksByVenue = {};
  /* Salariés supprimés, par établissement : [{ id, ts }]. La fusion est une
   * UNION de membres, donc sans pierre tombale un salarié retiré ici revenait
   * dès qu'une autre copie (le serveur, l'iPad du comptoir) le portait encore,
   * et le serveur, qui refuse un document vide, ne pouvait jamais enregistrer la
   * suppression du dernier salarié : il gardait son accès à l'app employé. */
  if (!window.__kiwiTeamV2.removedByVenue) window.__kiwiTeamV2.removedByVenue = {};
  if (!window.__kiwiTeamV2.formerByVenue) window.__kiwiTeamV2.formerByVenue = {};
  /* Les codes partent vers la caisse AVANT la remontée de la fiche Équipe (afterTeamChange publie
     d'abord) : si la fiche, elle, ne s'enregistre pas, le patron le voit et peut relancer, au lieu de
     croire l'équipe sauvegardée (cloud-doc.js annonce chaque issue par `kiwi:doc-push`). */
  let saveFailureShown = false;
  try {
    window.addEventListener('kiwi:doc-push', (event) => {
      const d = event && event.detail;
      if (!d || d.feature !== 'team') return;
      if (d.ok) { saveFailureShown = false; return; }
      /* Un raté passager (réseau, délai, conflit fusionné) se retente seul et passe
         presque toujours : le patron voyait ce message pour une remontée réussie
         quelques secondes plus tard (30 nov. 2026). On ne prévient que d'un refus
         net, ou quand les reprises échouent (`kiwi:doc-unsaved`, plus bas). */
      if (d.transient) return;
      warnTeamUnsaved();
    });
    window.addEventListener('kiwi:doc-unsaved', (event) => {
      const d = event && event.detail;
      if (d && d.feature === 'team' && d.unsaved) warnTeamUnsaved();
    });
  } catch (_) {}
  function warnTeamUnsaved() {
    if (saveFailureShown) return;
    saveFailureShown = true;
    const label = { fr: ['Les codes sont enregistrés pour la caisse, mais la fiche Équipe n’a pas pu être sauvegardée. Elle reste sur cet appareil.', 'Réessayer'], en: ['The codes are saved for the till, but the Team profiles could not be saved. They stay on this device.', 'Retry'], ar: ['حُفظت الرموز للصندوق، لكن تعذّر حفظ ملفات الفريق. تبقى على هذا الجهاز.', 'إعادة المحاولة'] };
    const copy = label[trLang()] || label.fr;
    toast(copy[0], { type: 'pend', duration: 12000, action: { label: copy[1], onClick: () => { saveFailureShown = false; teamCloudPush(); } } });
  }

  return Object.freeze({ isCode, memberCode, codeUnresolved, rosterHasUnresolved, diskMembers, outboundMembers, fillCodes, applyServerCodes, reservedCode, publishPins, teamAccount, rosterWriteBlocked, loadCustomTeams, cleanRemoved, mergeRemoved, cleanLocks, mergeLocks, persistTeams, afterTeamChange, saveCustomTeams, mergeByDay, mergeTeamDoc, teamCloudInit, teamReadTimedOut, hydrateCodes, teamCloudBind, teamCloudPush, ensureVenueData, roster, getMembers, getFormer, leave, getHours, getShifts, periodOffsets, current() { return window.__kiwiTeamV2; }, setPageActive(value) { pageActive = value; }, resetReadFailure() { teamReadFailed = false; } });
  } });
})();
