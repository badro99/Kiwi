# The one dashboard page template

Every dashboard subpage, in every trade, follows this. The goal is not a new
look: it is the SAME page skeleton, control sizes and label style everywhere,
so a merchant who learns one page already knows the next. Written after an
audit of 304 real pages across 20 store types, with two independent design
opinions (Claude Fable 5.2, GPT-6.3 Astra) and design-system research
(Shopify Polaris, IBM Carbon, GitLab Pajamas, and published work on why
component libraries drift). Do not add a fourth opinion: extend this file.

Do NOT touch: sidebar, top bar, Accueil (home), the Plan de salle canvas
itself (its frame/header/toolbar/figures DO follow this template), the
caisse/till, landing/marketing pages.

## The worked example

`assets/expenses/view.js` and `style.js` (Dépenses) are converted. Read their
diff before you start: private buttons, cards, badges, search and header all
went, the page only kept styles for what is really its own (the bars, the day
chart, the list rows). Every page ends like that.

## The shared parts (never rebuild one)

All in `assets/page-template.css` and `assets/genpage.css` (the two
stylesheets that load last, after every skin) and the end of `assets/ux.js`.

| Need | Use |
|---|---|
| Header | `Kiwi.appPage(nav, { title, subtitle, actions, body, foot })` writes it. A page with its own shell (Équipe, Menu, Stock, Finance, Réservations) puts `Kiwi.pageHead({ title, subtitle, actions })` first. Never a hand-made header |
| Buttons | `.kb` secondary, `.kb atlas` the primary, `.kb sm` inside a card or row, `.kb-icon` icon only (with an `aria-label`). Replace a private button class with these |
| More than 2 secondary actions | `Kiwi.pageMore(buttonsHtml)` before the primary. On a phone the header folds by itself |
| Tabs, filters, dates, view switch | a track `data-kpg-lens` holding `data-kpg-item` options, the active one `.on` / `aria-selected` / `aria-pressed`. `.kpg-tabs` for page views |
| Month or day stepper | `.kpg-step` |
| Search | `label.kpg-search` around an icon and an input |
| Removable filters, swatches, sizes | inside `.kpg-chips` |
| Figures | `.kx-kpi-strip` (`cols-2`, `cols-3`, default 4) of `.kx-kpi` with `.l` label, `.v` value and `.u` unit, `.d` one short fact. Any number fills its rows by itself |
| Card | `.kpg-card`, its title row `.kpg-card-head` with an `h2` |
| Table of more than 3 columns | `table.kpg-rows`, every `td` with `data-l="column name"` `.k` on the amount and `.z` on a cell with nothing to say: it folds into two-line rows on a phone by itself |
| Status | `.kpg-badge` + `neutral`, `good`, `warn` or `bad` |
| Clickable list row | add `.kpg-row` |
| Nothing to show | `.kx-empty` with `.ico`, `h3`, `p` and the page's action |
| Specialist workspace (floor canvas, week grid, tape chart, room grid, chart) | `data-kpg-exempt` on that element only, never around a toolbar, a header or a table |

Each block says which zone it is with `data-zone`: `tabs`, `toolbar`, `notice`,
`figures`, `content`, `foot` (`head` is automatic). `content` is compulsory.

Between two zones: 16 px, always (the checker measures it). A notice is
`div.kpg-notice` (icon, `div` with `b` and `p`, one `.kb.sm` at most), `.warn`
for a deadline or something to repair; never a coloured band.

## Fixed order, top to bottom

1. **Header** (automatic): title, one context line under it made of facts
   joined by " · " (establishment, then 1 or 2 facts: `Café Atlas · 24 tables
   · 11 occupées`), never a slogan, page actions on the trailing side.
2. **Tabs** (`data-kpg-lens class="kpg-tabs"`), only if the page has 2+
   views (Planning/Heures travaillées, Rapports' 12 report types).
3. **Toolbar** (`.kpg-toolbar` or `data-zone="toolbar"`): date range, then
   establishment select, then filters, then search, then view switch, in that
   order. No action buttons here: they live in the header.
   **Controls that act on the whole page belong here. A control that acts on
   one list, table or chart sits directly above it, in its card
   (`.kpg-toolbar` inside the card), with its active filters visible.**
4. **Notice** (optional, one line, only if it matters right now).
5. **Key figures**: one `.kx-kpi-strip`. Aim for 3 or 4, never more than 8.
   `.warn` on at most one, and only for a real alert (a negative result, a
   deadline passed), never for decoration. No banner that repeats a figure.
6. **Content**: one or more `.kpg-card`. A table or list is one card with
   the page's filters already in the toolbar, not duplicated inside it.
7. **Foot** (editors/settings only): sticky save bar.

A page can skip 2, 4, 5 and 7. It must always have 1 and 6.

A table with more than 3 columns becomes two-line rows on a phone: the name and
the amount on line 1, the small facts and the badge on line 2. Never columns
that touch, never a column cut off at the edge. A fact is written once: a count
in the figures is not repeated in the context line and the card title.

Within the content, the thing the merchant came for is first. Setup help and
optional extras go after it.

## The one rule that fixes the biggest complaint

**Exactly one filled-color button per page, and it is always the last item
in the header actions** (the "create" action: Add a member, New product,
New reservation, Scan a receipt). Pages with nothing to create (Rapports,
Rapport journalier, Vendus, Marge réelle) have none.

- Exports, print, imports: secondary, before the primary. Two at most are
  visible; with more, all of them go in `Kiwi.pageMore`.
- 44 px buttons exist only in the header, the sticky foot and an empty state.
  Everything inside a card, a list or a toolbar is `.sm`.
- An empty page keeps its header actions out and shows them once, in the empty
  state: that is the only place a filled button exists outside the header.
- A button that only affects one row (approve, edit, delete) is a small
  soft button (`.kb.sm` or the row's existing small variant), never filled
  green, a table with 8 filled-green buttons reads as 8 primary actions.
- If today's page has TWO filled buttons that both matter equally, ask in
  your final report instead of guessing; do not silently pick one.

## Numbers (already coded, repeated here for judgement calls)

Title 42 px, 28 on a phone. Text only in 12, 13, 14, 16, 20 or 28 px, weight
400, 500 or 600. Buttons 44 px, radius 12, 14/500 text (`.sm`: 36 px, radius
10, 13 px). Cards 18px radius, 1px `--n-200` border, 20px padding,
no shadow, flat everywhere, shadows were the main reason pages looked
unrelated. Labels: sentence case, never capitals or letter-spacing. Badges: 22 px pill, one of four tones (neutral/good/warn/bad), always a word, not
just a color dot. 16 px between blocks, between items in a row
8-12px.

## Colors: reuse, don't invent

Use `--atlas`/`--riad`/`--mint`/`--ink`/`--n-100..600`/`--surface`/
`--danger`/`--warn-soft`. The skin files (design-vexel*.css, design-2026.css)
already switch these correctly for light/dark; if you are writing new CSS
with a literal hex, stop and find the token instead. Do not add `!important`
to win: if your rule loses to a skin, find out which rule wins and why, and check you are not fighting a deliberate theme (e.g. the dark green
"eco" cards in hotel-economat.js have their own light text on purpose).

## What NOT to do

- No new button, card, badge, tab, search or figure class, and no local copy
  of a shared one. If nothing fits, say so in your report.
- Do not edit the shared files above, the checker or `dashboard.html` unless
  your task lists them: ask for what is missing in your report.
- Do not run `bump-stamp` and do not touch `kiwi-sw.js` or
  `tools/asset-stamps.json`: the lead does it once, after merging.
- No `text-transform: uppercase`, no `letter-spacing` on labels, no italic,
  no font-weight above 600.
- Do not remove a `data-action`, an element with a `data-nav`, or a control
  a merchant used before, even if you are only supposed to restyle: moving
  it into a "Plus" menu is fine, deleting it is not.
- Do not touch another agent's files (see your own task's file list).
- No native `<input type="date">` that shows "mm/dd/yyyy" (Chèques has one).

- Never narrow the checker, its baseline or an exemption to make a page pass.

## Check a page

```
node tools/page-template-browser-test.mjs --store cafe --nav expenses --all --shots <dir>
```

`--size wide|laptop|portrait|phone`, `--lang fr|en|ar`, `--theme light|dark`.
Every `.kpg-tabs` option is opened and checked as a page of its own (`reports~3` is
the fourth tab). Stores are listed in `tools/page-template-lib.mjs`. It prints each broken rule
with its selector. Zero is the floor, not the goal: open the photo and look.
Text cut off, a label on three lines, a lonely button, a hole in the layout or
a word that looks like a button are faults the checker cannot see.

Three more things it checks:

- **Space between cards:** 16 px, always. Two margins that add up to 32 fail.
- **Arabic numbers:** a phone, an e-mail or a serial number goes in
  `<span class="kpg-ltr">`, otherwise `06 12 34 56 78` reads backwards.
- **Pages no one checks:** every `nav-*` destination must be opened by the
  checker, or listed in `NOT_A_PAGE` with the reason. A new page cannot hide.

The record in `tools/page-template-baseline.json` has been at zero since
19 December 2026. Never add a fault to it.

## A new page, or a new kind of block

Start from the parts above. If the template truly has no answer, add the part
to the shared files with its rule here and its check in the checker, in the
same commit. One page never gets its own answer: that is how 304 pages out of
304 ended up different.

## Pages the server fills

The demo has no server, so a page that reads `/api/` shows only its
"unavailable" screen there. That is not the page merchants see. Every such page
has a file in `tools/page-template-data/` with invented answers and the clicks
to its inner views (one list, one order, one customer); the checker visits both.
A page is converted when its filled version and its inner views pass too.
