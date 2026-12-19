#!/usr/bin/env node
import menuWorkspaceSource from './menu-workspace-test-source.cjs';
import coreTestSource from './core-test-source.cjs';
import stockTestSource from './stock-test-source.cjs';
// iPhone pass 5 (tickets #0107 to #0114): one source-level guard per fix, so a
// later edit that quietly undoes one of them goes red here instead of on the
// tester's phone. Static reads only: no browser, no network, no credentials.
import teamTestSource from './team-test-source.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { readNativeRuntime } from './native-runtime-source.mjs';
import { readStylesheet } from './stylesheet-source.cjs';
import pagesProSource from './pages-pro-test-source.cjs'; // pages-pro.js en quatre fichiers depuis le 22 octobre 2026

const read = (p) => coreTestSource.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
let checks = 0;
const ok = (value, label) => { assert.ok(value, label); checks++; console.log('  ✓ ' + label); };

const runtime = readNativeRuntime();
const css = read('app/src/native-runtime.css');
const dateRange = read('assets/dateRange.js');
const dashboard = read('dashboard.html').replace(/<link rel="stylesheet" href="assets\/dashboard-shell\.css\?v=\d+"\s*\/?>(?:\s*<link rel="stylesheet" href="assets\/dashboard-shell-[a-z]+\.css\?v=\d+"\s*\/?>)*/, () => '<style>' + readStylesheet('assets/dashboard-shell.css') + '</style>');
const pages = read('assets/pages.js');
const pagesPro = pagesProSource();
const menu = menuWorkspaceSource();
const team = teamTestSource();
const stock = stockTestSource();

// #0107 · date range reachable and swipeable
ok(/function initPeriodSwipe\(/.test(runtime) && /initPeriodSwipe\(\)/.test(runtime.replace(/function initPeriodSwipe\(/, '')), 'the hero chart steps through ranges; horizontal pill swipes only scroll (#144)');
ok(/\.dr-pills\{display:flex!important;flex-wrap:nowrap!important/.test(css) && /overflow-x:auto!important/.test(css), 'Home uses the shared scrollable track; custom date remains labelled and reachable (#144)');
ok(!runtime.includes("e.target.closest('.dash-date-range .dr-pills,.hero-left-chart')"), 'a track swipe cannot accidentally select a period');
ok(/function initChipRowFollow\(/.test(runtime), 'a tapped pill scrolls itself into view');

// #0108 · the calendar is a bottom sheet with a reachable Apply
ok(/dr-sheet-veil/.test(dateRange) && /classList\.add\('dr-sheet'\)/.test(dateRange), 'the custom picker opens as a bottom sheet on a phone');
ok(/shiftView\(/.test(dateRange) && /touchstart/.test(dateRange), 'the calendar months change on a swipe');
ok(/\.dr-popover\.dr-sheet \{[^}]*max-height: calc\(100dvh/.test(dashboard), 'the sheet never grows past the screen, so Apply stays reachable');

// #0109 · customers
ok(/table\.p-table\.sc-table tr>td:nth-child\(5\)\{display:block!important/.test(css), 'the spa customer list keeps its tier column on a phone');
ok(/\.dash-genpage \.p-toolbar>\.p-search\{[^}]*white-space:nowrap/.test(css), 'the customer search stays on one line beside New client');

// #0110 · no toast on every feature switch
ok(!/toast\(NAV_ACCUEIL_STR/.test(pagesPro), 'going home no longer shows a toast');
ok(!/toast\(T\.accueilTitle/.test(pages), 'the legacy home handler no longer shows a toast');

// #0111 · filter rows are one swipeable line
ok(/\.eq-pill-row,\.st-item-subtabs,\.sc-pills,\.cf-tabs\)/.test(css) && /flex-wrap:nowrap!important/.test(css), 'filter pill rows scroll sideways instead of wrapping');

// #0112 · planning day view
// The web page draws it since the page template (18 Dec 2026, planning-phone-browser-test.mjs); a second one built by the app doubled it.
ok(!/kt-phone-day/.test(runtime + css), 'the app adds no second one-day view to Planning');
ok(/\.kt-shpop/.test(runtime.slice(runtime.indexOf('function openNativeLayers'), runtime.indexOf('function openNativeLayers') + 1600)), 'the shift editor counts as a native layer (tab bar hides)');
ok(/\.kt-shpop\{position:fixed!important/.test(css), 'the shift editor is a bottom sheet, not a popover anchored to a hidden cell');
ok(/pointer: coarse/.test(team), 'the shift editor does not raise the keyboard on open');

// #0113 · phone assigns servers, the floor plan stays on larger screens
ok(/function pdsOpenPhoneAssign\(/.test(pagesPro) && /if \(pdsPhoneWanted\(\)\) \{ pdsOpenPhoneAssign\(state, v\); return; \}/.test(pagesPro), 'the tables page opens server assignment on a phone');
ok(/state\.tables\.find\(o => String\(o\.id\) === tid\)/.test(pagesPro), 'tapping a table toggles the table itself, not a lookup wrapper');
ok(!/<section class="pdsp-srv/.test(pagesPro), 'server rows are not <section>, which global page styles inflate');

// #0114 · menu rows and opaque editors
ok(/ui\('stepCount'/.test(menu) && /ui\('availableOpt'\)/.test(menu), 'menu card footers are localised');
ok(coreTestSource.readFileSync('assets/catalog-workspace.css','utf8').includes('grid-template-columns:repeat(2,minmax(0,1fr))!important') && !/\.mi-grid\{grid-template-columns:minmax\(0,1fr\)/.test(css), 'ticket 0151 supersedes phone rows with shared two-column menu cards');
ok(/\.kiwi-backdrop:not\(\.kiwi-native-order-sheet\) \.kiwi-modal\{[^}]*backdrop-filter:none/.test(css), 'create and edit sheets are opaque on a phone');

// #0115 · the roster retains desktop detail but becomes a phone-first person list.
ok(/\.eq-table td\{display:none!important\}/.test(css) && /\.eq-table td:first-child\{display:block!important/.test(css), 'team roster hides desktop columns on a phone');
ok(/kt-member-role/.test(team) && /kt-c-dept/.test(team) && /kt-member-live/.test(team) && /kt-member-open/.test(team), 'phone roster shows role, department and status with a profile action');
ok(/liveOffDuty: 'Off duty'/.test(team) && /liveOffDuty: 'خارج الخدمة'/.test(team), 'team duty status follows the selected language');

// #0116 · all owner drawers share the opaque phone surface.
ok(/html\.kiwi-native body \.kiwi-drawer\{background:#FBFAF7!important;[^}]*backdrop-filter:none!important/.test(css), 'light-mode native drawers are opaque');
ok(/html\.kiwi-native:is\(\[data-theme="dark"\],\[data-vexel-mode="dark"\]\) body \.kiwi-drawer\{background:#131A17!important/.test(css), 'dark-mode native drawers are opaque');
ok(!/\.kiwi-drawer:has\(\.pdsp\)/.test(pagesPro), 'table assignment no longer carries a local drawer-paint patch');

// #0117 · counted stock is a real one-row-per-item form on iPhone.
ok(/tr\[data-stock-pc-row\]\{display:grid!important/.test(css) && /grid-template-columns:minmax\(0,1fr\) 112px/.test(css), 'physical count uses a phone list with a large quantity field');
ok(/inputmode="decimal"/.test(stock) && !/placeholder="·" data-pc-real/.test(stock), 'count input summons the decimal keypad without a dot placeholder');
ok(/classList\.add\('has-count'\)/.test(stock) && /\.st-pc-blind tr\[data-stock-pc-row\]\.has-count \[data-pc-var\]\{visibility:visible!important/.test(css), 'variance appears after a blind-count entry');
ok(!/· \$\{esc\(it\.unit\)\}/.test(stock) && /\[dir="rtl"\] \.kiwi-modal:has\(\.st-pc-wrap\) \.kiwi-modal-close\{right:auto!important;left:18px!important/.test(css), 'physical count has no stray unit dot and keeps its RTL close button clear of the title');

// #0118 · fleet cards are compact and the native bundle has the actual photos.
ok(/\.term-device-main\{display:grid!important;grid-template-columns:72px minmax\(0,1fr\)/.test(css) && /\.term-device-actions\{grid-column:1\/-1/.test(css), 'terminal cards place actions on one phone row');

// #0119 · finance/compliance use one gutter and a non-wrapping P&L.
ok(/:is\(\.fin-page,\.cf-page\)\{[^}]*padding:0 0 32px!important/.test(css), 'finance and compliance shed their nested phone gutter');
ok(/\.fin-pnl-row\{grid-template-columns:minmax\(0,1fr\) auto auto!important/.test(css), 'result rows keep the sign, label, amount and percent on one line');
ok(/\.cf-tabs\)/.test(css) && /\.cf-tab,\.chip/.test(css), 'compliance tabs join the one-line swipeable chip system');

// #0121 · Arabic joining takes precedence over uppercase-label tracking.
ok(/html\.kiwi-native\[lang="ar"\] \*\{letter-spacing:0!important\}/.test(css), 'all native Arabic labels use untracked joining');

// #0122 · stock overview fits in a compact 2x2 phone grid.
ok(/\.st-kpis\{display:grid!important;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/.test(css), 'stock overview has two KPI columns on phone');
ok(/\.st-head-acts\{display:flex!important;width:100%;flex-wrap:nowrap!important;overflow-x:auto!important/.test(css), 'stock actions remain a single swipeable row');

// #0120 · the merchant surfaces share one kiwiLang-backed number rule.
const numberScope = {
  window: {}, document: { readyState: 'loading', addEventListener() {} },
  localStorage: { getItem(key) { return key === 'kiwiLang' ? this.lang : null; }, lang: 'en' },
};
vm.runInNewContext(read('assets/i18n.js'), numberScope);
ok(numberScope.window.KiwiNumber.number(15765.38, 2) === '15,765.38', 'English numbers use comma grouping and dot decimals');
numberScope.localStorage.lang = 'fr';
ok(numberScope.window.KiwiNumber.number(15765.38, 2) === '15\u00a0765,38', 'French numbers group with a no-break space (U+202F is a hair space in Inter Tight) and comma decimals');
numberScope.localStorage.lang = 'ar';
ok(numberScope.window.KiwiNumber.percent(70.2) === '70,2 %', 'Arabic keeps Latin digits with joined-script-safe number punctuation');
ok([stockTestSource(), read('assets/finance.js'), pagesProSource(), read('assets/dateRange.js'), read('assets/interactive.js'), read('assets/agent.js')]
  .every((src) => src.includes('KiwiNumber')), 'stock, finance, orders, terminals, home, notifications and AI use the shared rule');
ok(/if \(spec\.fmt === 'pct2'\) return \(window\.KiwiNumber\?\.number\(v, 2\)/.test(dateRange)
  && /if \(spec\.fmt === 'pct1'\) return \(window\.KiwiNumber\?\.number\(v, 1\)/.test(dateRange)
  && /function serviceAmount\(value\) \{[\s\S]*?KiwiNumber\?\.number\(value\)/.test(read('assets/design-vexel-layout.js')), 'home KPI rates and service amounts follow the shared locale rule');

// #0123 · an inner navigation title should not be repeated in page content.
ok(/data-kno-page="page"\] \.dash-genpage \.genpage-head>h1,[^{]*\.genpage-head:not\(:has\(\.kpg-actions\)\)\{display:none!important/.test(css), 'Orders and other named tabs omit the duplicate page heading and keep its buttons');
ok(/data-payment-kind="\$\{r\.sale\?\.method === 'wallet' \? 'wallet'/.test(pagesPro) && /account_balance_wallet\.svg/.test(css), 'wallet transactions have a Material wallet icon on phone');
ok(/class="tx-update-status" data-tx-refresh role="status"/.test(pagesPro) && /button\.dataset\.action='tx-refresh'/.test(pagesPro), 'current orders are status text and only changed orders create a refresh action');

// #0124 · comparison captions come from the selected range, and MAD fits.
ok(/kpiComparisonLabel: \(\) => KPI_DELTA_SUFFIX/.test(dateRange) && /selectedComparison = window\.KiwiDateRange\?\.kpiComparisonLabel/.test(read('assets/design-vexel-layout.js')), 'KPI captions use the selected range as their source of truth');
ok(/kpi\(T\(L\.net\), money\(r\.net\), 'lead', (?:'MAD'|CUR\(\))/.test(read('assets/day-report-dash.js')) && /\.kdr-kpi\.is-lead \.kdr-kpi-v\{[^}]*white-space:nowrap!important/.test(css), 'day report keeps net amount and smaller MAD unit on one line');
ok(/\.kdr-nav \.kdr-day span\{display:none!important/.test(css), 'day report does not repeat Today or Yesterday beside the selected date');

// #0125 · New item should lead into New section when there are no sections.
ok(/hb\('rmw-item-add'/.test(menu) && /if\(!d\.cats\.length\)\{openCategory\(null\);return;\}/.test(menu), 'New item opens section creation when no section exists');

// #0126 · empty reservation counters do not announce a meaningless dot.
const reservations = read('assets/reservations.js');
const reservationsCss = read('assets/reservations.css');
ok(/\(fact \? '<div class="d">' \+ esc\(fact\) \+ '<\/div>' : ''\)/.test(reservations) && /upcoming\.length \? dateLabel\(upcoming\[0\]\.startAt, true\) : ''/.test(reservations) && /requested\.length \? '<div class="d">'/.test(reservations), 'empty reservation figures omit the fact line');
ok(!/\.kr-command|\.kr-shell/.test(reservationsCss) && /Kiwi\.appPage\('reservations'/.test(reservations) && /\.kr-steps\{display:flex;flex-wrap:wrap/.test(reservationsCss), 'reservations is the shared page template: no hero of its own, setup steps wrap inside the empty state');

// #0127 · AI's full-page sheet uses the same conversation inset, not desktop padding.
ok(/\.fa-drawer \.kiwi-drawer-head\{[^}]*padding-inline:24px!important/.test(css) && /\.fa-drawer \.kiwi-drawer-close\{[^}]*margin-inline-start:auto/.test(css), 'Kiwi AI title aligns with the thread and close control stays at the outer corner');

console.log(`\nnative-pass5-test · ${checks} checks green`);
