/* Pure editor access rules. Dependencies are passed by the host; no DOM or state writes.
 * Function/department policy remains in catalog.js; role authorization remains
 * with KiwiRoles and the server, rather than being duplicated in the editor. */
(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { window.KiwiTeamParts ||= {}; window.KiwiTeamParts.accessRules = factory(); }
})(function () {
  'use strict';
  function validate(data, st, roster, deps) {
    const { T, isCode, credentialRules, memberFullName, memberState } = deps;
    const getMembers = () => roster;
/* validation:start */
    const errs = [];
    ['firstName', 'lastName', 'email', 'function'].forEach((n) => {
      if (!String(data[n] || '').trim()) errs.push([n, T.edErrRequired]);
    });
    const email = String(data.email || '').trim();
    if (email && !/^\S+@\S+\.\S+$/.test(email)) errs.push(['email', T.vInvalidEmail]);
    if ((data.contract === 'CDD' || data.contract === 'Stage') && data.endDate && data.startDate && data.endDate < data.startDate) {
      errs.push(['endDate', T.vEndAfterStart]);
    }
    // The till's pad is four digits — accepting anything else here hands the
    // owner a code their cashier physically cannot enter.
    const code = (data.password || '').trim();
    if (code && !isCode(code)) errs.push(['password', T.vCode]);

    const venueType = st.venueType;
    const members = getMembers(venueType);
    const prev = st.editing ? members.find((x) => x.id === st.memberId) : null;
    const emailKey = email.toLocaleLowerCase('en');
    if (emailKey && members.some((x) => x.id !== st.memberId && String(x.email || '').trim().toLocaleLowerCase('en') === emailKey)) {
      errs.push(['email', T.vDuplicateEmail]);
    }
    const effectiveCode = code || credentialRules.canonicalCode(prev);
    const holder = effectiveCode && members.find((x) => x.id !== st.memberId && credentialRules.canonicalCode(x) === effectiveCode);
    const who = (String(data.firstName || '') + ' ' + String(data.lastName || '')).trim() || '?';
    if (holder) errs.push(['password', T.vDuplicateCodeNamed(who, memberFullName(holder))]);
    else if (effectiveCode && memberState.reservedCode(effectiveCode)) errs.push(['password', T.vReservedCode]);
/* validation:end */
    return { errs, code, prev, venueType, members };
  }
  function buildMember(data, st, code, prev, members, venueType, deps) {
    const { makeCode, memberCode, credentialRules, teamSlug, AVATAR_TONES, Date, Math } = deps;
    const jobLabels = deps.jobLabels || (typeof window !== 'undefined' ? window.KiwiTeamJobLabels : null);
/* member:start */
    const savedCode = code || credentialRules.canonicalCode(prev) || (prev && prev.hasCode ? '' : makeCode(members));
    const member = {
      id: st.memberId,
      firstName: data.firstName.trim(),
      lastName: data.lastName.trim(),
      email: (data.email || '').trim(),
      phone: (data.phone || '').trim(),
      /* Champ laissé vide = « ne touche pas au code ». En modification on
       * reprend donc celui du membre : sinon corriger un numéro de téléphone
       * régénérait en douce le code du caissier, qui se retrouvait bloqué
       * devant la caisse sans savoir pourquoi. Seule une VRAIE création
       * (aucun code existant) en fabrique un. */
      password: savedCode,
      pinCode: savedCode,
      /* Son code existe mais n'est pas revenu du serveur : on ne lui en invente
         pas un (corriger un numéro de téléphone changerait son code), et son
         drapeau reste, donc rien ne part tant qu'il n'est pas résolu. */
      ...((!code && prev && prev.hasCode && !memberCode(prev)) ? { hasCode: true } : {}),
      function: data.function,
      department: data.department || '',
      contract: data.contract || '',
      startDate: data.startDate || '',
      endDate: (data.contract === 'CDD' || data.contract === 'Stage') ? (data.endDate || '') : '',
      baseSalary: parseFloat(data.baseSalary) || 0,
      hourlyRate: parseFloat(data.hourlyRate) || 0,
      contractHours: Math.min(80, Math.max(0, parseFloat(data.contractHours) || 0)),
      /* Commission sur ses ventes, en % (0 = aucune). Lue par /api/commissions,
         qui la croise avec les ventes de caisse portant son nom. */
      /* Champ absent (option « Commissions vendeurs » éteinte) : on garde le taux. */
      commissionRate: data.commissionRate == null
        ? Math.min(100, Math.max(0, parseFloat(prev && prev.commissionRate) || 0))
        : Math.min(100, Math.max(0, parseFloat(data.commissionRate) || 0)),
      languages: st.languages.slice(),
      address: (data.address || '').trim(),
      cin: (data.cin || '').trim(),
      emergencyName: (data.emergencyName || '').trim(),
      emergencyPhone: (data.emergencyPhone || '').trim(),
      notes: (data.notes || '').trim(),
      /* Inventaire sur la caisse (pos-boutique/drawer.js › tillInventoryAllowed). Case absente
         (interrupteur éteint) : on garde ce que le membre avait. */
      tillInventory: data.tillInventoryShown ? data.tillInventory === '1' : !!(prev && prev.tillInventory === true),
      avatarTone: st.avatarTone || AVATAR_TONES[Math.floor(Math.random() * AVATAR_TONES.length)],
      venueType,
      venueSlug: teamSlug(),
      createdAt: st.origCreatedAt || Date.now(),
    };
/* member:end */
    /* Noms anglais et arabe d'un poste maison (team/job-labels.js). */
    if (jobLabels) Object.assign(member, jobLabels.member(data, prev));
    else if (prev && prev.jobLabels && prev.function === member.function) member.jobLabels = prev.jobLabels;
    return member;
  }
  /* On n'enregistre que ce qui a été changé. La fiche écrivait tous ses champs : ouverte avant
     l'arrivée de ses détails, ou pendant qu'un autre appareil la complétait, elle remettait du
     vide sur un e-mail, un téléphone ou un salaire déjà enregistrés (Jon's Burgers, déc. 2026).
     Un champ resté tel qu'à l'ouverture garde donc la valeur actuelle du membre ; jamais
     montré, il reste absent, et le serveur garde la sienne (functions/api/_team-fields.js). */
  const NOT_FIELDS = ['id', 'password', 'pinCode', 'hasCode', 'avatarTone', 'venueType', 'venueSlug', 'createdAt'];
  function keepUntouched(member, data, st, prev, members, venueType, deps) {
    if (!st.editing || !prev || !st.opened) return member;
    const shown = buildMember(st.opened.data, { ...st, languages: st.opened.languages }, '', prev, members, venueType, deps);
    Object.keys(member).forEach((k) => {
      if (NOT_FIELDS.includes(k) || JSON.stringify(member[k]) !== JSON.stringify(shown[k])) return;
      if (Object.hasOwn(prev, k)) member[k] = prev[k]; else delete member[k];
    });
    return member;
  }
  /* Ce que la fiche ne montre pas. La paie et le taux de commission gardent leur passé : ce qui valait avant le mois choisi
     dans « À partir de » (`payFrom`, `rateFrom`, '' : depuis le début) reste. Si le gérant n'a touché ni le montant ni le mois, rien n'est écrit, pas même une
     liste vide : datée d'ici, elle effacerait l'augmentation donnée sur un autre appareil. Après keepUntouched, sur les
     montants définitifs. */
  function keepPast(member, data, st, prev, payRule) {
    if (prev && Object.hasOwn(prev, 'lastDay')) member.lastDay = prev.lastDay;
    const keep = (list, field, rule, changed) => {
      const had = prev && prev[list], from = changed || data[field] !== st.opened?.data?.[field] ? data[field] : null;
      const steps = (from == null && !(changed && !had) ? had : rule.set(prev || {}, member, from)[list]) || [];
      if (changed || JSON.stringify(steps) !== JSON.stringify(had || [])) member[list] = steps; else if (had) member[list] = had;
    };
    keep('payHistory', 'payFrom', payRule.pay, !prev || !payRule.samePay(prev, member));
    keep('rateHistory', 'rateFrom', payRule.rate, prev ? !payRule.rate.same(prev, member) : payRule.rate.worth(member));
    return member;
  }
  /* « Gérer les articles depuis la caisse » une fois Équipe › Droits activé :
     le droit catalog.till du catalogue, plus la case de la fiche. Lit la réponse
     de /api/permissions ; 'on' | 'off' | 'later' (personne pas encore dans
     Droits) ; null tant que les droits ne sont pas activés : la case reste. */
  function tillRight(payload, memberId) {
    if (!payload || payload.ok !== true || payload.configured !== true || !Array.isArray(payload.staff)) return null;
    const row = payload.staff.find((s) => s && String(s.key) === String(memberId || ''));
    if (!row) return 'later';
    return Array.isArray(row.perms) && row.perms.indexOf('catalog.till') !== -1 ? 'on' : 'off';
  }
  return Object.freeze({ validate, buildMember, keepUntouched, keepPast, tillRight });
});
