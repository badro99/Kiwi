// Noms anglais et arabe des intitulés maison, résolus côté serveur.
// Même lecture que le dashboard (assets/team/job-labels.js), pour que la
// caisse et l'app employé montrent le nom donné par le propriétaire sans
// recevoir la fiche d'équipe entière (jobLabels reste sur le serveur).

import JobLabels from '../../assets/team/job-labels.js';

// Même ordre que jobName dans le dashboard : la liste Kiwi (Caissier, Serveur…)
// d'abord, puis le nom donné par le propriétaire. La caisse et l'app employé
// n'ont pas la liste : sans cela, « Caissier » restait en français en arabe
// (Fable, tour 3). null quand aucun nom n'existe : l'écran garde l'intitulé.
export function jobNamer(members) {
  const byVenue = { team: Array.isArray(members) ? members : [] };
  const memo = new Map();
  return (value, kind) => {
    const key = String(value == null ? '' : value).trim();
    if (!key) return null;
    const dept = kind === 'dept' ? 'dept' : '';
    const memoKey = dept + '\u0000' + key;
    if (memo.has(memoKey)) return memo.get(memoKey);
    const names = {};
    ['en', 'ar'].forEach((lang) => {
      const row = JobLabels.kiwiRow(key, dept);
      const text = (row && row[lang]) || JobLabels.lookup(key, dept, lang, byVenue);
      if (text) names[lang] = text;
    });
    const out = Object.keys(names).length ? names : null;
    memo.set(memoKey, out);
    return out;
  };
}
