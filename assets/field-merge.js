/* Per-field registers. Reading/merging never creates edit times. Arrays of records
 * are addressed by stable IDs; other arrays are one field. No credentials enter
 * the conflict journal. Legacy records use their existing update time. */
(function (root) {
  'use strict';
  const copy = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  const stable = x => JSON.stringify(x && typeof x === 'object' ? (Array.isArray(x) ? x.map(v => JSON.parse(stable(v))) : Object.fromEntries(Object.keys(x).sort().map(k => [k, JSON.parse(stable(x[k]))]))) : x === undefined ? null : x);
  function digest(value) {
    const text = stable(value); let a = 2166136261, b = 5381;
    for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 16777619); b = Math.imul(b, 33) ^ text.charCodeAt(i); }
    return (a >>> 0).toString(16) + ':' + (b >>> 0).toString(16);
  }
  const secret = k => /password|pinCode|manageToken|publicRef|secret|token/i.test(k);
  const identity = (k, at, value) => String(at) + ':' + (secret(k) ? 'private' : digest(value));
  const key = path => JSON.stringify(path);
  const time = x => Number.isFinite(+x) ? +x : Date.parse(x) || 0;
  function flatten(doc) {
    const fields = {};
    function walk(x, path, at) {
      if (x && !Array.isArray(x) && typeof x === 'object') {
        at = time(x.updatedAt || x.createdAt) || at;
        const keys = Object.keys(x).filter(k => k !== 'fieldEdits' && k !== '__proto__' && k !== 'constructor' && k !== 'prototype').sort();
        if (keys.length) { keys.forEach(k => walk(x[k], path.concat(k), at)); return; }
      }
      if (Array.isArray(x) && x.length && x.every(v => v && typeof v.id === 'string')) {
        x.forEach(v => walk(v, path.concat({ id:v.id }), at)); return;
      }
      fields[key(path)] = { value:copy(x), at:at || 0 };
    }
    walk(doc || {}, [], 0);
    return fields;
  }
  function assign(out, path, value) {
    let dst = out;
    for (let i = 0; i < path.length; i++) {
      const part = path[i];
      if (part === '__proto__' || part === 'constructor' || part === 'prototype') return;
      const last = i === path.length - 1;
      if (typeof part === 'object') {
        let item = dst.find(v => v.id === part.id);
        if (!item) { item = { id:part.id }; dst.push(item); }
        dst = item;
      } else if (last) dst[part] = copy(value);
      else {
        const array = typeof path[i + 1] === 'object';
        if (!dst[part] || typeof dst[part] !== 'object' || Array.isArray(dst[part]) !== array) dst[part] = array ? [] : {};
        dst = dst[part];
      }
    }
  }
  // Arrays avoid the store's 400-key object limit and 120-character key limit.
  /* A plan saved through the old floor-plan rule (27 Oct to 21 Nov 2026) has its
   * path keys written with typographic quotes; read them as the paths they are,
   * or no edit time is ever found and disagreeing devices settle on a hash. */
  const unbent = k => String(k).replace(/[\u201c\u201d]/g, '"');
  function versions(doc) {
    const fields = doc && doc.fieldEdits && doc.fieldEdits.fields;
    return Array.isArray(fields) ? Object.fromEntries(fields.map(([k,at,id,seen,deleted,edited]) => [unbent(k),{at,id,seen,deleted,edited:!!edited}])) : fields || {};
  }
  /* Bounded metadata: a plan edited every day for years must still fit its
   * store document. Each register remembers its 4 latest superseded versions
   * (an older stale copy then shows as a conflict, never as a silent loss); a
   * deletion marker is dropped once the document has moved on 90 days past it;
   * the conflict journal keeps its 50 latest entries. Pruning reads only the
   * document itself, so every device prunes the same way. */
  const SEEN_MAX = 4, CONFLICTS_MAX = 50, TOMBSTONE_MS = 90 * 864e5;
  const idTime = id => { const n = parseFloat(String(id)); return Number.isFinite(n) ? n : 0; };
  const byTime = (x, y) => idTime(y) - idTime(x) || (x < y ? -1 : x > y ? 1 : 0);
  const trimSeen = seen => [...new Set(seen || [])].sort(byTime).slice(0, SEEN_MAX).sort();
  const trimConflicts = list => list.slice().sort((x, y) => byTime(x.kept, y.kept)).slice(0, CONFLICTS_MAX)
    .sort((x, y) => { const a = stable(x), b = stable(y); return a < b ? -1 : a > b ? 1 : 0; });
  const pack = fields => {
    const newest = Object.values(fields).reduce((m, v) => Math.max(m, +v.at || 0), 0);
    return Object.keys(fields).sort()
      .filter(k => !(fields[k].deleted && newest - (+fields[k].at || 0) > TOMBSTONE_MS))
      .map(k => { const v = fields[k], row = [k,v.at,v.id,trimSeen(v.seen),!!v.deleted]; if (v.edited) row.push(1); return row; });
  };
  function register(doc, fields, k, known) {
    const v = (known || versions(doc))[k];
    const f = fields[k];
    return v || { at:f ? f.at : 0, id:identity(k, f ? f.at : 0, f && f.value), seen:[], deleted:!f };
  }
  /* B3 · `observed(path)` names fields this device only copied from the server (a hotel stay
     the server just wrote and answered with): they are recorded at the record's own time and
     are not edits, so a later server change (the check-in 18 s after the booking, a departure)
     merges without « Modifications simultanées » on the device that caused both. */
  function stamp(next, previous, now, observed) {
    const out = copy(next || {}), prev = previous || {}, a = flatten(out), b = flatten(prev);
    const fields = copy(versions(out.fieldEdits ? out : prev)), previousVersions = versions(prev);
    let at = time(now) || Date.now();
    [...Object.values(fields), ...Object.values(previousVersions)].forEach(v => { at = Math.max(at, v.at + 1); });
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      if (stable(a[k] && a[k].value) === stable(b[k] && b[k].value) && !!a[k] === !!b[k]) {
        if (!fields[k]) fields[k] = copy(register(prev, b, k, previousVersions));
        continue;
      }
      const old = register(prev, b, k, previousVersions), seen = [...new Set([...(old.seen || []), old.id])].sort();
      if (observed && observed(JSON.parse(k))) {
        const t = Math.max(a[k] ? a[k].at : 0, (+old.at || 0) + 1);
        fields[k] = { at:t, id:identity(k, t, [!!a[k], a[k] && a[k].value]), seen, deleted:!a[k] };
        continue;
      }
      fields[k] = { at, id:identity(k, at, [!!a[k], a[k] && a[k].value]), seen, deleted:!a[k], edited:true };
    }
    out.fieldEdits = { fields:pack(fields), conflicts:trimConflicts(copy((out.fieldEdits || prev.fieldEdits || {}).conflicts || [])) };
    return out;
  }
  function merge(a, b) {
    a = a || {}; b = b || {};
    const aa = flatten(a), bb = flatten(b), out = {}, fields = {}, va = versions(a), vb = versions(b);
    const conflicts = new Map(), values = [];
    [...((a.fieldEdits || {}).conflicts || []), ...((b.fieldEdits || {}).conflicts || [])].forEach(c => { c = c && c.field ? { ...c, field:unbent(c.field) } : c; conflicts.set(stable(c), c); });
    const keys = [...new Set([...Object.keys(aa), ...Object.keys(bb), ...Object.keys(va), ...Object.keys(vb)])].sort();
    for (const k of keys) {
      const av = register(a, aa, k, va), bv = register(b, bb, k, vb);
      const hasA = !!aa[k] || !!va[k], hasB = !!bb[k] || !!vb[k];
      let chooseA = !hasB || (hasA && (av.at > bv.at || (av.at === bv.at && (av.id > bv.id || (av.id === bv.id && stable(aa[k] && aa[k].value) >= stable(bb[k] && bb[k].value))))));
      /* A live register without its value is a value this copy was not shown (a team read under
         the dashboard lock has no salary), never a deletion: the side that has it wins. */
      if (!aa[k] && bb[k] && va[k] && !va[k].deleted) chooseA = false;
      else if (!bb[k] && aa[k] && vb[k] && !vb[k].deleted) chooseA = true;
      const win = chooseA ? av : bv, lose = chooseA ? bv : av, f = chooseA ? aa[k] : bb[k], other = chooseA ? bb[k] : aa[k];
      fields[k] = copy(win);
      if (!win.deleted && f) {
        values.push({ path:JSON.parse(k), value:f.value });
      }
      /* B28 · Only an EDIT that lost is a conflict. A register a device merely copied from what
         it saw (stamp() records one for every field) is not: a guest cancelling online, or a
         /api/hotel/stays write, changing a field this device never touched merges silently. */
      if (hasA && hasB && lose.edited && av.id !== bv.id && stable(aa[k] && aa[k].value) !== stable(bb[k] && bb[k].value) && !(win.seen || []).includes(lose.id) && !(lose.seen || []).includes(win.id)) {
        const c = { field:k, kept:win.id, discarded:lose.id };
        // Credential conflicts never enter the journal.
        if (!/password|pinCode|manageToken|publicRef|secret|token/i.test(k)) { if (other) c.value = copy(other.value); const s = stable(c); if (!conflicts.has(s)) fresh.add(s); conflicts.set(s, c); }
      }
    }
    values.sort((a,b) => a.path.length - b.path.length).forEach(v => assign(out, v.path, v.value));
    out.fieldEdits = { fields:pack(fields), conflicts:trimConflicts([...conflicts.values()]) };
    return out;
  }
  /* Aucun écran ne permet de relire ces conflits : on ne le promet pas. Seul un
     conflit né ici, à l'instant, se dit, une fois ; ceux déjà enregistrés restent
     dans le document et ne reviennent pas à chaque ouverture (24 déc. 2026). */
  const WHAT = {
    fr: { floor:'Plan de salle', team:'Équipe', bookings:'Réservations', other:'Document', say:'{d} : deux modifications en même temps. La plus récente a été gardée.' },
    en: { floor:'Floor plan', team:'Team', bookings:'Bookings', other:'Document', say:'{d}: two changes were made at the same time. The most recent one was kept.' },
    ar: { floor:'مخطط القاعة', team:'الفريق', bookings:'الحجوزات', other:'الملف', say:'{d}: وقع تعديلان في وقت واحد، فاحتفظنا بالأحدث.' },
  };
  function message(kind) {
    let lang = 'fr';
    try { lang = root.KiwiI18n?.getLang?.() || root.localStorage.getItem('kiwiLang') || 'fr'; } catch (_) {}
    const t = WHAT[lang] || WHAT.fr;
    return t.say.replace('{d}', t[kind] || t.other);
  }
  const fresh = new Set(), told = new Set();
  function notice(doc, kind) {
    const cs = doc && doc.fieldEdits && doc.fieldEdits.conflicts;
    if (!cs || !cs.length || !(root.Kiwi && root.Kiwi.toast)) return;
    const now = cs.map(stable).filter((s) => fresh.has(s) && !told.has(s));
    if (!now.length) return;
    now.forEach((s) => told.add(s));
    root.Kiwi.toast(message(kind), { type:'warning' });
  }
  function review(base, current) { return stable(base) !== stable(current); }
  function floorDoc(doc) {
    const out = copy(doc || {});
    /* What one screen keeps to itself is not an edit of the plan (OWN_VIEW in cloud-doc.js). */
    ['activeZone','mode','snap','zone','zoneId'].forEach(k => delete out[k]);
    (Array.isArray(out.staff) ? out.staff : []).forEach(s => { if (s && s.from === 'team') delete s.role; });
    ['tables','elements','zones'].forEach(k => (out[k] || []).forEach(item => {
      Object.keys(item).forEach(f => { if (f === 'status' || f === 'since' || f[0] === '_') delete item[f]; });
    }));
    return out;
  }
  function floorStamp(doc, prev) { return stamp(floorDoc(doc), floorDoc(prev)); }
  function floorMerge(a, b) {
    const out = merge(floorDoc(a), floorDoc(b));
    (out.tables || []).forEach(item => {
      const local = (a.tables || []).find(t => t.id === item.id);
      if (local) ['status','since'].forEach(k => { if (Object.hasOwn(local,k)) item[k] = local[k]; });
    });
    return out;
  }
  root.KiwiFieldMerge = { stamp, merge, notice, message, review, floorStamp, floorMerge };
})(typeof globalThis !== 'undefined' ? globalThis : window);
