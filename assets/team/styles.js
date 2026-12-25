/* Team page and member modal styles, shared by the team entry. */
(function () {
  'use strict';
  window.KiwiTeamParts ||= {};
  const PAGE_CSS = `
    /* Planning · une cellule = un service. Le fond teinté fait lire la semaine
       d'un coup d'œil : qui est posté, qui est en repos, quels jours sont vides.

       La grille ne défile PAS horizontalement : table-layout fixe + une semaine
       par écran (voir weekChunks). Un tableau qui glisse sous la souris n'a
       jamais l'air fini, et une colonne de paie à moitié coupée encore moins. */
    .kt-plan-hint { margin: 0 0 12px; font-size: 13px; color: var(--n-500); }
    .kt-weekgrid { border: 1px solid var(--n-200); border-radius: 12px; overflow: hidden; background: var(--surface); box-shadow: none; }
    .kt-plan-table { table-layout: fixed; width: 100%; }
    .kt-plan-table .kt-plan-col-mem { width: 21%; }
    .kt-plan-table .kt-plan-col-tot { width: 10%; }
    .kt-plan-table th, .kt-plan-table td { overflow: hidden; }
    /* En largeur fixe, le min-width du profil ferait déborder la ligne. */
    .kt-plan-table .kt-h-member { min-width: 0; gap: 8px; padding-inline-start: 12px; }
    .kt-plan-table .kt-h-member > div { min-width: 0; }
    .kt-plan-table .kt-h-member .r { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .kt-plan-table .kt-h-member .n { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; line-height: 1.25; text-align: -webkit-match-parent; text-align: match-parent; }
    .kt-plan-table .kt-h-total, .kt-plan-table .kt-h-pay { min-width: 0; padding-inline-end: 10px; }
    .kt-plan-table .kt-day-cell { padding: 5px 3px; }

    /* La case : deux heures empilées, ou « Repos », ou rien. */
    .kt-sh {
      width: 100%; min-height: 42px; padding: 5px 2px; border: 1px solid var(--n-200);
      border-radius: 8px; background: var(--surface); color: var(--ink);
      font-family: var(--mono); font-size: 11px; line-height: 1.35; cursor: pointer;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      transition: border-color 140ms, box-shadow 140ms, background 140ms;
    }
    .kt-sh:hover:not(:disabled) { border-color: var(--atlas); }
    .kt-sh:focus-visible { outline: none; border-color: var(--atlas); box-shadow: 0 0 0 3px rgba(11,110,79,0.10); }
    .kt-sh:disabled { opacity: 0.55; cursor: default; }
    .kt-sh-empty { color: var(--n-500); font-size: 13px; }
    .kt-sh-rest { font-family: var(--sans); font-size: 11px; color: var(--n-500); }
    .kt-sh-t { display: block; white-space: nowrap; }
    .kt-sh-t.end { color: var(--n-600); }
    /* Pas scopé à : le même badge sert dans l'éditeur, qui vit
       sur <body> pour ne jamais être rogné par le tableau. */
    .kt-sh-next {
      display: inline-block; margin: 0 2px 0 3px; padding: 0 3px; border-radius: 4px;
      background: var(--mint-soft, rgba(125,242,176,0.35)); color: var(--atlas);
      font-family: var(--mono); font-size: 11px; font-style: normal; font-weight: 600;
      vertical-align: 1px; letter-spacing: 0;
    }
    .kt-plan-cell.on  { background: rgba(11,110,79,0.055); }
    .kt-plan-cell.off { background: var(--paper-soft, rgba(0,0,0,0.025)); }
    .kt-plan-cell.on .kt-sh { border-color: rgba(11,110,79,0.35); font-weight: 500; }
    .kt-plan-legend { margin: 10px 0 0; font-size: 12px; color: var(--n-500); line-height: 1.5; }
    .kt-plan-legend.is-off { display: none; }

    @media (max-width: 1100px) { .kt-plan-table .kt-h-member { gap: 6px; padding-inline: 10px 4px; } }
    /* Écran étroit : la grille tient toujours (largeurs fixes), mais les heures
       finissaient rognées à mi-chiffre. On rend au jour ce que la colonne
       « membre » et le métier peuvent lui céder, et le +1 passe à la ligne. */
    @media (max-width: 900px) {
      .kt-plan-table .kt-plan-col-mem { width: 17%; }
      .kt-plan-table .kt-plan-col-tot { width: 9%; }
      .kt-plan-table .kt-h-member { gap: 6px; padding-inline-start: 8px; }
      .kt-plan-table .kt-h-member .r { display: none; }
      .kt-plan-table .kt-day-cell { padding: 4px 1px; }
      .kt-sh { font-size: 11px; padding: 4px 1px; min-height: 38px; }
      .kt-sh-rest { font-size: 11px; }
      .kt-sh .kt-sh-next { display: block; margin: 1px 0 0; }
    }

    /* Éditeur de service · ancré sur la case, jamais dans le flux du tableau. */
    .kt-shpop {
      position: fixed; z-index: 900; width: 268px; padding: 14px;
      background: var(--vx-overlay-bg, var(--surface, #fff)); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border: 1px solid var(--n-200);
      border-radius: 14px; box-shadow: 0 18px 44px rgba(10,15,13,0.18);
      font-family: var(--sans); color: var(--ink);
    }
    .kt-shpop-head { margin-bottom: 11px; }
    .kt-shpop-head b { display: block; font-size: 13px; }
    /* « lundi 20 juillet » : en français seule la 1re lettre prend la majuscule
       capitalize aurait écrit « Lundi 20 Juillet ». */
    .kt-shpop-head span { display: block; font-size: 11px; color: var(--n-500); margin-top: 2px; }
    .kt-shpop-head span::first-letter { text-transform: uppercase; }
    .kt-shpop-times { display: flex; gap: 8px; }
    .kt-shpop-times label { flex: 1; min-width: 0; }
    .kt-shpop-times span { display: block; font-size: 11px; font-family: var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--n-500); margin-bottom: 4px; }
    .kt-shpop-times input {
      width: 100%; box-sizing: border-box; padding: 8px 9px; border: 1px solid var(--n-200);
      border-radius: 9px; background: var(--surface); color: var(--ink);
      font-family: var(--mono); font-size: 13px; outline: none;
    }
    .kt-shpop-times input:focus { border-color: var(--atlas); box-shadow: 0 0 0 3px rgba(11,110,79,0.10); }
    .kt-shpop-sum { min-height: 17px; margin: 9px 0 2px; font-size: 11.5px; color: var(--n-600); line-height: 1.5; }
    .kt-shpop-sum b { color: var(--ink); font-size: 12.5px; }
    .kt-shpop-sum.warn { color: var(--warn-ink); }
    .kt-shpop-week { display: flex; align-items: center; gap: 7px; margin: 9px 0 12px; font-size: 11.5px; color: var(--n-600); cursor: pointer; }
    .kt-shpop-week input { width: 14px; height: 14px; accent-color: var(--atlas); cursor: pointer; }
    .kt-shpop-foot { display: flex; gap: 6px; }
    .kt-shpop-b {
      flex: 1; padding: 8px 4px; border-radius: 9px; border: 1px solid var(--n-200);
      background: var(--surface); color: var(--ink); font-family: var(--sans);
      font-size: 11.5px; cursor: pointer; transition: border-color 140ms, background 140ms;
    }
    .kt-shpop-b:hover { border-color: var(--atlas); }
    .kt-shpop-b.primary { background: var(--atlas); border-color: var(--atlas); color: var(--paper); font-weight: 500; }
    .kt-shpop-b.primary:hover { background: var(--riad); border-color: var(--riad); }

    /* Hours tab · table */
    /* Tableaux de l'équipe (membres, heures) : une grille sobre dans la carte, sans fond, sans capitales. */
    .kt-table-wrap { overflow-x: auto; margin-inline: -4px; padding-inline: 4px; }
    .kt-table { width: 100%; border-collapse: collapse; font-size: 14px; }
    .kt-table thead th { padding: 10px 12px; text-align: start; font-size: 12px; font-weight: 500; color: var(--n-500); text-transform: none; letter-spacing: 0; background: transparent; border-bottom: 1px solid var(--n-200); white-space: nowrap; }
    .kt-table tbody td { padding: 12px; border-top: 1px solid var(--n-200); vertical-align: middle; }
    .kt-table tbody tr:first-child td { border-top: 0; }
    .kt-table b, .kt-table span, .kt-table .mono { font-family: inherit; }
    .kt-row { position: relative; }
    .kt-row:hover td { background: var(--paper-soft); }
    .kpg .kt-av, .kt-av { width: 36px; height: 36px; flex: none; border-radius: 50%; display: inline-grid; place-items: center; color: #fff; font-size: 12px; font-weight: 600; }
    html[data-theme="dark"] .kpg span.kt-av[style*="--atlas"] { color: #0A0F0D; }
    .kt-member { position: relative; display: flex; align-items: center; gap: 12px; min-width: 0; }
    .kt-member > div { min-width: 0; display: grid; gap: 2px; }
    .kt-member-name { font-size: 14px; font-weight: 600; color: var(--ink); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .kt-member-sub, .kt-member-role { font-size: 12px; color: var(--n-500); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .kt-member-role { display: none; }
    .kt-member-open { position: absolute; inset: 0; border: 0; background: transparent; cursor: pointer; padding: 0; }
    .kt-member-open:focus-visible { outline: 2px solid var(--atlas); outline-offset: 2px; border-radius: 10px; }
    .kt-c-act { white-space: nowrap; }
    th.kt-c-act { min-width: 96px; text-align: end; }
    .kt-member-live { white-space: nowrap; }
    .kt-table-wrap [data-kpg-lens] { max-width: 100%; overflow-x: auto; }
    .kpg-card .kpg-toolbar { flex-wrap: wrap; }
    .kpg-card .kpg-toolbar [data-kpg-lens] { max-width: 100%; overflow-x: auto; scrollbar-width: none; }
    /* Téléphone : ligne 1 avatar, nom, statut · ligne 2 poste, service, contrat · puis langues, et les trois boutons au bout. */
    @media (max-width: 640px) {
      .kt-table.kpg-rows tr { gap: 8px 10px; align-items: center; }
      .kt-table.kpg-rows tr::after { display: none; }
      .kpg-card > .kpg-toolbar > .kb, .kpg-card > .kpg-toolbar > .kt-plan-tools { flex: 1 1 auto; }
      .kt-plan-tools > summary { display: flex; justify-content: center; width: 100%; box-sizing: border-box; }
      .kt-table.kpg-rows td.kt-c-fn, .kt-table.kpg-rows td.kt-c-dept, .kt-table.kpg-rows td.kt-c-contract { flex: none; }
      .kt-table.kpg-rows td.kt-c-fn { order: 2; }
      .kt-table.kpg-rows td.kt-c-dept { order: 3; }
      .kt-table.kpg-rows td.kt-c-contract { order: 4; }
      .kt-table.kpg-rows td.kt-c-lang { order: 5; flex: 0 1 auto; }
      .kt-table.kpg-rows td.kt-c-act { order: 6; flex: none; margin-inline-start: auto; }
      .kt-table.kpg-rows td.kt-c-dept::before, .kt-table.kpg-rows td.kt-c-contract::before, .kt-table.kpg-rows td.kt-c-lang::before { content: none; }
      .kt-table.kpg-rows td:first-child { flex: 1 1 100%; }
      .kt-member { flex-wrap: nowrap; }
      .kt-member > div { flex: 1 1 0; }
      .kt-member-name { flex-wrap: nowrap; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; }
      .kt-member-live { flex: none; }
      .kt-c-act .kt-actions { justify-content: flex-end; }
    }
    .kt-actions { display: flex; gap: 4px; justify-content: flex-end; position: relative; z-index: 1; }
    .kt-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .kt-cell-empty { color: var(--n-500); }
    .kt-cell-strong { font-weight: 600; color: var(--ink); }
    .kt-plan-status { margin: 0 0 12px; font-size: 14px; color: var(--n-600); }
    .kt-plan-status b { font-weight: 600; color: var(--ink); }
    .kt-plan-issues { display: grid; gap: 6px; margin: 0 0 12px; }
    .kt-plan-issue { display: flex; align-items: center; gap: 10px; font-size: 14px; }
    .kt-plan-issue [data-icon], .kt-plan-issue svg { width: 20px; height: 20px; flex: none; display: inline-grid; fill: currentColor; }
    .kt-plan-issue.is-blocker { color: var(--danger); }
    .kt-plan-issue.is-blocker > span { color: var(--ink); }
    .kt-plan-tools { position: relative; }
    .kt-plan-tools[open] { flex: 1 1 100%; }
    .kt-plan-tools:not([open]) > .kt-plan-tools-panel { display: none; }
    @media (max-width: 640px) { .dash-equipe .kx-kpi .v { font-size: 20px; } .dash-equipe .kx-kpi .v .u { font-size: 12px; margin-inline-start: 4px; } }
    .kt-plan-tools > summary { list-style: none; cursor: pointer; }
    .kt-plan-tools > summary::-webkit-details-marker { display: none; }
    .kt-plan-tools-panel { display: grid; gap: 12px; margin-top: 12px; padding: 16px; border: 1px solid var(--n-200); border-radius: 12px; background: var(--surface); }
    .kt-plan-tools-panel > section { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; }
    .kt-plan-tools-panel p { margin: 2px 0 0; font-size: 13px; color: var(--n-500); }
    .kt-plan-tools-hint { margin: 0; }
    .kt-plan-action-group { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .kt-plan-tools, .kt-plan-tools-panel, .kt-plan-tools-panel > section, .kt-plan-tools-panel > section > div { min-width: 0; max-width: 100%; box-sizing: border-box; }
    .kt-plan-tools-panel .kb { white-space: normal; height: auto; min-height: 36px; }
    .kt-plan-select { flex: 1 1 140px; min-width: 0; max-width: 100%; height: 36px; padding: 0 10px; border: 1px solid var(--n-200); border-radius: 10px; background: var(--surface); font: inherit; font-size: 14px; }
    .kt-correction { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-top: 1px solid var(--n-200); font-size: 14px; }
    .kt-correction p { margin: 2px 0 0; font-size: 13px; color: var(--n-500); }
    .kt-correction-acts { display: flex; gap: 8px; }
    .kt-h-table thead th { padding: 10px 12px; font-size: 12px; font-weight: 500; color: var(--n-500); text-transform: none; letter-spacing: 0; background: transparent; border-bottom: 1px solid var(--n-200); }
    .kt-h-table .kt-day-head { text-align: center; min-width: 54px; }
    .kt-h-table thead th.kt-day-head { padding-inline: 1px; }
    .kt-h-table .kt-day-hours bdi { display: block; letter-spacing: -.03em; }
    .kt-h-table .kt-day-head .d { display: block; font-size: 14px; color: var(--ink); font-weight: 600; }
    .kt-h-table .kt-day-head .m { display: block; font-size: 12px; color: var(--n-500); text-transform: lowercase; margin-top: 2px; }
    .kt-h-table .kt-day-head .kt-day-hours { display: block; margin-top: 5px; color: var(--n-700); font: 500 12px/1.25 inherit; letter-spacing: 0; text-wrap: balance; text-transform: none; }
    .kt-h-table .kt-day-head .kt-day-special { display: block; overflow: hidden; margin-top: 4px; padding: 3px 4px; border-radius: 999px; background: color-mix(in srgb, var(--atlas) 10%, var(--surface)); color: var(--atlas); font: 600 12px/1.2 inherit; letter-spacing: 0; text-overflow: ellipsis; white-space: nowrap; text-transform: none; }
    .kt-h-table .kt-day-head.is-closed { background: color-mix(in srgb, var(--n-200) 45%, var(--paper-soft)); }
    .kt-h-table .kt-day-head.is-closed .kt-day-hours { color: var(--n-500); }
    .kt-h-table tbody td { border-top: 1px solid var(--n-200); padding: 9px 9px; vertical-align: middle; }
    .kt-h-table .kt-h-member { display: flex; align-items: center; }
    .kt-h-table:not(.kt-plan-table) .kt-h-member { gap: 10px; min-width: 200px; }
    .kt-h-table .kt-h-member .n { font-weight: 600; font-size: 14px; color: var(--ink); }
    .kt-h-table .kt-h-member .r { font-size: 12px; color: var(--n-500); margin-top: 1px; }
    .kt-h-table .kt-day-cell { text-align: center; padding: 7px 4px; }
    .kt-h-table .kt-day-cell input { width: 56px; height: 36px; padding: 0 4px; border: 1px solid var(--n-200); border-radius: 10px; font-family: inherit; font-variant-numeric: tabular-nums; font-size: 14px; background: var(--surface); color: var(--ink); text-align: center; outline: none; -moz-appearance: textfield; }
    .kt-h-table .kt-day-cell input::-webkit-outer-spin-button, .kt-h-table .kt-day-cell input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
    .kt-h-table .kt-day-cell input:focus { border-color: var(--atlas); box-shadow: 0 0 0 2px rgba(11,110,79,0.12); }
    .kt-h-table .kt-day-cell.today { background: rgba(125, 242, 176, 0.10); }
    .kt-h-table .kt-day-cell.is-closed { background-image: repeating-linear-gradient(135deg, transparent 0 7px, color-mix(in srgb, var(--n-200) 42%, transparent) 7px 8px); }
    .kt-h-table .kt-day-cell.is-holiday .kt-sh { border-color: color-mix(in srgb, var(--atlas) 30%, var(--n-200)); }
    .kt-h-table .kt-day-cell.locked input { background: var(--paper-soft); color: var(--n-500); cursor: not-allowed; }
    .kt-h-table .kt-h-total, .kt-h-table .kt-h-pay { text-align: end; min-width: 82px; padding-inline-end: 14px; }
    .kt-h-table .kt-h-total b, .kt-h-table .kt-h-pay b { font-size: 14px; color: var(--ink); }
    .kt-h-table .kt-h-total span, .kt-h-table .kt-h-pay span { color: var(--n-500); font-size: 12px; margin-inline-start: 3px; font-weight: 400; }
    .kt-h-table tfoot td { padding: 12px; background: transparent; border-top: 1px solid var(--n-200); font-size: 14px; }
    .kt-h-table .kt-h-foot-label { font-size: 12px; font-weight: 500; color: var(--n-500); padding-inline-start: 16px; }
    .kt-h-table tfoot td.kt-h-foot-tot { text-align: end; padding-inline-end: 14px; }
    .kt-plan-table tfoot td.kt-h-foot-tot { padding-inline-end: 10px; }
    .kt-h-table .kt-h-foot-tot b { font-size: 14px; color: var(--ink); }
    .kt-h-table .kt-h-foot-tot span { color: var(--n-500); font-size: 12px; margin-inline-start: 3px; font-weight: 400; }
    /* Téléphone, heures : quatre colonnes égales, le jour au-dessus, l'heure dessous, au moins 44 px. */
    @media (max-width: 640px) {
      .kt-h-table.kpg-rows tbody tr { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; align-items: stretch; }
      .kt-h-table.kpg-rows tbody tr::after { display: none; }
      .kt-h-table.kpg-rows td.kt-h-member { grid-column: 1 / 4; order: 1; min-width: 0; align-self: center; }
      .kt-h-table.kpg-rows td.kt-h-total { grid-column: 4; order: 2; justify-self: end; align-self: center; min-width: 0; padding: 0; }
      .kt-h-table.kpg-rows td.kt-day-cell { order: 3; display: flex; flex-direction: column; gap: 4px; align-items: stretch; justify-content: flex-start; padding: 6px; border-radius: 10px; min-height: 44px; text-align: center; }
      .kt-h-table.kpg-rows td.kt-day-cell::before { font-size: 12px; line-height: 1.2; color: var(--n-500); text-align: center; }
      .kt-h-table.kpg-rows td.kt-day-cell input { width: 100%; min-height: 44px; box-sizing: border-box; text-align: center; }
      .kt-h-table.kpg-rows td.kt-day-cell.today { background: color-mix(in srgb, var(--atlas) 12%, var(--surface)); }
      .kt-h-table.kpg-rows td.kt-h-pay { grid-column: 1 / -1; order: 5; justify-content: flex-start; text-align: start; padding: 0; min-width: 0; }
    }

    /* Fusion-mode overrides for the bits we added */
    body.fusion-mode .kt-weekgrid,
    body.fusion-mode .kt-sh,
    body.fusion-mode .kt-shpop,
    body.fusion-mode .kt-shpop-times input,
    body.fusion-mode .kt-shpop-b,
    body.fusion-mode .kt-h-table .kt-day-cell input { background: #0F0F0F !important; color: var(--paper); border-color: rgba(125,242,176,0.18) !important; }
    body.fusion-mode .kt-shpop-b.primary { background: var(--atlas) !important; border-color: var(--atlas) !important; }
    body.fusion-mode .kt-sh-t.end,
    body.fusion-mode .kt-sh-rest { color: var(--n-500); }
    body.fusion-mode .kt-h-table thead th,
    body.fusion-mode .kt-h-table tfoot td { background: rgba(255,255,255,0.04) !important; color: var(--paper); }
    body.fusion-mode .kt-h-table .kt-day-cell.locked input { background: rgba(255,255,255,0.06) !important; color: var(--n-500); }
    /* Phone: thumb-sized week arrows, readable day captions, no focus zoom. */
    @media (max-width: 820px) {
    }
    @media (max-width: 900px) {
      .kt-h-table .kt-day-head .kt-day-hours { font-size: 12px; }
      .kt-h-table .kt-day-head .kt-day-special { font-size: 12px; }
    }

    /* Planning · un jour à la fois sous 900 px (planDaysHtml). Au-dessus, la
       vue du jour n'existe pas et le tableau de la semaine reste tel quel. */
    .kt-pd { display: none; }
    @media (max-width: 900px) {
      .kt-pd { display: block; }
      .kt-weekgrid { display: none; }
      .kt-pd-days {
        display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px;
        /* La rangée déborde un peu sur la marge de la carte : à 390 px, sept
           pastilles y gardent chacune leurs 44 px au pouce. */
        padding: 3px; margin: 0 -6px 14px; border: 1px solid var(--n-200);
        border-radius: 14px; background: var(--paper-soft);
      }
      .kt-pd-pill {
        min-width: 0; min-height: 52px; padding: 4px 0; border: 0; border-radius: 10px;
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
        background: transparent; color: var(--n-600); font-family: var(--sans); cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .kt-pd-pill .w { font-size: 12px; line-height: 1.2; }
      .kt-pd-pill .d { font-size: 16px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums; }
      .kt-pd-pill.on { background: var(--surface); color: var(--ink); box-shadow: 0 1px 2px rgba(10,15,13,0.08); }
      .kt-pd-days[data-kw-lens] .kt-pd-pill.on { background: transparent; box-shadow: none; }
      .kt-pd-pill.today .d { color: var(--atlas); }
      .kt-pd-pill.is-closed .d { color: var(--n-500); font-weight: 500; }
      .kt-pd-pill:focus-visible { outline: 2px solid var(--atlas); outline-offset: 1px; }
      /* Une règle globale donne 96 px de marge haute et basse à tout <section>. */
      .kt-pd-panel { padding: 0; margin: 0; }
      .kt-pd-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin: 0 2px 10px; }
      .kt-pd-head > div { min-width: 0; }
      .kt-pd-head strong { display: block; font-size: 14px; font-weight: 600; color: var(--ink); }
      .kt-pd-head strong::first-letter { text-transform: uppercase; }
      .kt-pd-head span { display: block; margin-top: 2px; font-size: 12px; color: var(--n-500); overflow-wrap: anywhere; }
      .kt-pd-head .kt-pd-sum { flex: none; margin-top: 2px; font-size: 12px; color: var(--n-600); text-align: end; }
      .kt-pd-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
      .kt-pd-row {
        width: 100%; min-height: 60px; padding: 9px 12px; box-sizing: border-box;
        display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; align-items: center; gap: 10px;
        border: 1px solid var(--n-200); border-radius: 12px; background: var(--surface);
        color: var(--ink); font-family: var(--sans); text-align: start; cursor: pointer;
        transition: border-color 140ms, background 140ms; -webkit-tap-highlight-color: transparent;
      }
      .kt-pd-row:hover:not(:disabled) { border-color: var(--atlas); }
      .kt-pd-row:focus-visible { outline: none; border-color: var(--atlas); box-shadow: 0 0 0 3px rgba(11,110,79,0.12); }
      .kt-pd-row:disabled { opacity: 0.55; cursor: default; }
      .kt-pd-row.on { border-color: rgba(11,110,79,0.35); background: rgba(11,110,79,0.055); }
      .kt-pd-row.off { background: var(--paper-soft); }
      .kt-pd-row .kt-av { width: 32px; height: 32px; }
      .kt-pd-who { min-width: 0; }
      .kt-pd-who b, .kt-pd-who small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .kt-pd-who b { font-size: 14px; font-weight: 600; }
      .kt-pd-who small { margin-top: 1px; font-size: 12px; color: var(--n-500); }
      .kt-pd-when { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
      .kt-pd-t { font-family: var(--mono); font-size: 14px; font-weight: 500; white-space: nowrap; }
      .kt-pd-t .kt-sh-next { margin-inline-start: 4px; }
      .kt-pd-dur, .kt-pd-rest { font-size: 12px; color: var(--n-500); }
      .kt-pd-add { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 500; color: var(--atlas); }
      /* L'éditeur ouvert depuis une ligne : champs et boutons au pouce, et des
         champs à 16 px pour qu'iOS ne zoome pas en y entrant. */
      .kt-shpop { width: min(320px, calc(100vw - 20px)); box-sizing: border-box; }
      .kt-shpop-times input { min-height: 44px; font-size: 16px; }
      .kt-shpop-week { min-height: 44px; margin: 4px 0 8px; font-size: 13px; }
      .kt-shpop-week input { width: 20px; height: 20px; }
      .kt-shpop-b { min-height: 44px; font-size: 13px; }
      body.fusion-mode .kt-pd-row { background: #0F0F0F; color: var(--paper); border-color: rgba(125,242,176,0.18); }
      body.fusion-mode .kt-pd-row.on { background: rgba(125,242,176,0.07); }
    }
  `;
  window.KiwiTeamParts.styles = Object.freeze({ PAGE_CSS });
})();
