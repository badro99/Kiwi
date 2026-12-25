# Salary history · design and plan

**Goal:** a raise, a pay cut or a departure never rewrites the months already worked.
Approved by the owner on 25 December 2026. Follows `56fa7ab28` (one salary per month over a quarter or a year).

## What the owner approved

- **Salary change.** Kiwi asks « À partir de » which month, like the rent: this month suggested, earlier or
  later possible, « Depuis le début » for a typing mistake. Earlier months keep the old salary. The first
  salary entered still counts for every month.
- **Leaving.** « Supprimer » asks for « Dernier jour », any contract, a CDI included. Today or earlier: the
  code stops at once. Later: they work until the end of that day, then the code stops. They leave the team
  list, their pay stays in the months worked, the last payslip can still be printed.
- **« Ajouté par erreur : tout effacer »** erases the person, as « Supprimer » did before.
- No figure moves until a salary is edited or somebody is removed. People removed before today cannot come back.

## Approaches

1. **Steps on the member's record plus a list of people who left, in the same `team` document (chosen).** No
   migration, works offline, old apps keep working: the server puts back what they do not know.
2. A pay table in the database. Cleaner to query, but needs a migration the owner must apply, and the
   dashboard computes pay offline from the document.
3. A monthly snapshot of the payroll. Past months are frozen, but a genuine correction becomes impossible,
   and months before the first snapshot have none.

## Data (feature `team`)

| Where | Field | Meaning |
|---|---|---|
| member | `baseSalary`, `hourlyRate`, `contractHours` | the latest pay, as today |
| member | `payHistory: [{ before: 'YYYY-MM', baseSalary, hourlyRate, contractHours }]` | ascending; for month M, the first step with `M < before` applies, else the record |
| member | `lastDay: 'YYYY-MM-DD'` | planned departure; `''` when cancelled |
| document | `former: [{ id, names, function, department, contract, dates, lastDay, pay, payHistory, commissionRate, venueSlug, avatarTone, at }]` | people who left. No code, phone, address or ID number. Latest `at` wins, 200 at most |
| document | `accessEnds: { [memberId]: epoch ms }` | written and read by the server only (never sent to a browser): the end of a planned last day, in the shop's zone and closing hour |
| `removed[]` | `erased: true` | added by mistake: no `former` record, no hours |

Clearing is always explicit (`payHistory: []`, `lastDay: ''`): `keepMemberFields` puts back a missing key.

## Rules

- **One pay rule.** `assets/team/pay-rule.js` (new) holds the whole rule; `functions/api/_payroll-rule.js` and
  `assets/team.js` only call it. Without `payHistory` or `lastDay` the figures are today's, to the centime.
- **New pay from month F:** what applied before F stays, everything from F on is the new pay. Same pay with a
  later month moves the last step.
- **A raise inside a week never creates overtime:** the salaried days of one pay period share one contract
  allowance; the extra hours are priced at each rate in proportion to the hours worked under it.
- **Last day:** hours after it are ignored in pay, never deleted, so correcting the date brings them back.
- **People who left** (`assets/team/former.js`, new, shared with the server) count in a period only when they
  were still there in it, and had a salary or hours.
- **Nothing is saved because a date passed.** The dashboard hides people whose last day is over
  (`member-state.js` › `getMembers`); only the server moves them to `former`, at the next team save. The doors do
  not wait: they read `accessEnds` (`functions/auth/_team-left.js`).
- **A browser only receives what it knows how to send back.** `former` goes to pages that ask (`&former=1`);
  `accessEnds`, `hoursCredited` and, for an old app, `erased` never leave the server. Otherwise two open
  dashboards rewrite the team to each other without end.
- **What a month must bring in** (break-even): full salaries for who stays, the days worked for who leaves.
  The monthly cost of the team and the charges form count today's team only.
- **A shift planned after a last day** covers no booking.

## Files

| File | Role |
|---|---|
| `assets/team/pay-rule.js` (new) | `payAt`, `setPay`, `since`, `isRated`, `hourlyPayFor`, `payrollFigures`, `paidPeople`, `payCents`, `periodMonthShare`, `contractWeekHours` |
| `assets/team/former.js` (new) | `record`, `merge`, `isOver`, `sweep`, `erasedIds`, `everyone` |
| `functions/api/_team-former.js` (new) | what a team save does: keep, build, sweep, stamp `accessEnds`; `teamView(doc)`: what a browser receives |
| `functions/auth/_team-left.js` (new) | who no longer has access: removed, or last day over; read by every door |
| `assets/team/leaving.js` (new) | the « Dernier jour » dialog, the « À partir de » field, their words (fr, en, ar) |
| `functions/api/store.js`, `functions/auth/_lib.js`, `functions/auth/_staff-codes.js`, `functions/api/config.js` | save, doors, codes |
| `functions/api/_overheads.js`, `reports.js`, `commissions.js`, `pay-statements.js` | read members + people who left |
| `assets/team/member-state.js`, `venue-scope.js`, `merge.js`, `access-rules.js` | state, merge, scope |
| `assets/planning/*`, `assets/team-hours.js`, `assets/team/roster-list.js` | Paie, payslips, export, `labour()`, planning |

## Steps

- [x] 1. `tools/salary-history-test.mjs`: the rule. Raise, cut, correction, moved month, raise inside a week,
      last day, people who left, twelve random months equal the sum of their months. Red, then `pay-rule.js`.
- [x] 2. Same file, on the real routes and database: Rapports › Marge, « Où est votre argent », Marge réelle and
      Dépenses keep October when November gets a raise or somebody leaves.
- [x] 3. `tools/team-former-test.mjs`: the save. New app, old app (removes without `former`, sends back a
      document without it), erased, hours kept, till never sees it. Then the doors: code works on the last day,
      refused after it on the till, the dashboard and the employee app, and the till's list drops the name.
- [x] 4. Dashboard state and merge: two devices, an old copy, a locked dashboard writes nothing.
- [x] 5. `tools/salary-history-browser-test.mjs`: the form, the dialog, the tag, Paie, the payslip, the erase.
- [x] 6. `docs/specs/fixed-costs.md`, stamps, `since-template.json`, `check.js`, size and coupling ratchets.
- [x] 7. Touched tests, before and after on a pretend shop, commit on the branch.
- [x] 8. After review, two holes closed. Leaving now shuts every door (`functions/api/_team-doors.js`): the code row
      goes whichever device saves, open dashboards ask for a code again, a till left open and Face ID stop too;
      never an owner's code, and the dialog says so. And the past pay is always the server's, dated in the merge
      register: an old app sent back the history it had received and wiped the month just added.
- [ ] 9. The owner's yes, then `main` on both GitHub copies.

## Review focus

- An iPhone app with last month's code removes somebody: past pay must survive.
- Two devices: one gives a raise, the other corrects a phone number.
- A raise dated from a month before the hiring date, or a last day before the first day.
- Last day on 31 December, closing at 3 am on the 1st: still the last day.
- Somebody leaves while clocked in; their hours of that day still count.
- A removed person's old cash advance keeps its name and its category.

## Not in this version

- The commission rate has no history: changing it still rewrites past months.
- Bringing back somebody who already left: add them again.
