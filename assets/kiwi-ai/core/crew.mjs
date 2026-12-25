/* Kiwi AI · l'équipe d'un mois passé : ceux d'aujourd'hui et ceux qui sont partis depuis, chacun avec la paie de ce mois-là.
 *
 * La règle est celle d'Équipe (assets/team/pay-rule.js, assets/team/former.js), prêtée par le serveur (_shop-data.js › team, payRule).
 * Une augmentation de novembre ne touche pas octobre, et quelqu'un parti le 12 compte jusqu'au 12. */
import { folk } from './match.mjs';

export const everyone = (T) => [...T.members, ...(T.left || [])];
/* Sa fiche, avec ce que valait sa paie ce mois-là : « 2026-10 ». */
export const payOn = (m, month) => { const s = (m.past || []).find((x) => month < x.before); return s ? { ...m, pay: s.pay, hourly: s.hourly, week: s.week } : m; };
/* « Salma » : celle d'ici. Quelqu'un qui est parti ne répond que quand personne d'ici ne porte le nom qu'on a dit. */
export const crew = (T, said) => ((T.left || []).length && !folk(String(said || ''), T.members.map((m) => m.name)).length ? everyone(T) : T.members);
/* Ce que la règle partagée attend, écrit comme dans le document `team`. */
export const asTeam = (m) => ({ id: m.id, baseSalary: m.pay, hourlyRate: m.hourly, contractHours: m.week, startDate: m.from, endDate: m.until, ...(m.last ? { lastDay: m.last } : {}), payHistory: (m.past || []).map((x) => ({ before: x.before, baseSalary: x.pay, hourlyRate: x.hourly, contractHours: x.week })) });
