import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import owners from './team-owners-test-source.cjs';
import planning from './planning-test-source.cjs';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import * as payRoute from '../functions/api/pay-statements.js';
import * as comRoute from '../functions/api/commissions.js';
import { createArchive } from '../assets/planning/pay-statement-archive.js';
import { statementRows, statementHtml, openPayStatement, savedAdvances, saveAdvances } from '../assets/planning/pay-statement.js';
const suite = fs.readFileSync('tools/team-split-test.mjs', 'utf8');
const harness = suite.slice(suite.indexOf('function realm('), suite.indexOf("\nfor (const lang of ['fr'"));
const team = fs.readFileSync('assets/team/catalog.js', 'utf8') + '\n' + owners.runtimeSource(false);
const SECRET = 'pay-statement-ui-secret-0123456789';
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(fs.readFileSync('schema.sql', 'utf8'));
const DB = { prepare(sql) { let args = []; const st = { bind(...v) { args = v; return st; }, run() { const r = sqlite.prepare(sql).run(...args); return { meta:{ changes:Number(r.changes) } }; }, first() { return sqlite.prepare(sql).get(...args) || null; }, all() { return { results:sqlite.prepare(sql).all(...args) }; } }; return st; },
  batch(list) { sqlite.exec('BEGIN IMMEDIATE'); try { const out = list.map(st => st.run()); sqlite.exec('COMMIT'); return out; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } } };
const payEnv = { DB, AUTH_SECRET:SECRET };
const payYear = Number(new Intl.DateTimeFormat('en-CA', { timeZone:'Africa/Casablanca', year:'numeric' }).format(Date.now()));
for (const lang of ['fr', 'en', 'ar']) {
  const r = vm.runInNewContext('(' + harness + ')(source, lang)', { vm, console, source:team + '\n' + planning.planningRuntimeSource(), lang });
  const core = r.context.Kiwi.__teamCore;
  const member = { id:'statement-a', firstName:'<A>', lastName:'Test', hourlyRate:23.47, baseSalary:0 };
  const salaried = { id:'statement-b', firstName:'B', baseSalary:3100, hourlyRate:25, contractHours:44 };
  const vt = core.teamKey(r.venue);
  const period = { days:['2026-10-05','2026-10-06','2026-10-07','2026-10-08','2026-10-09','2026-10-10','2026-10-11'] };
  const hours = r.context.__kiwiTeamV2.hoursByVenue[vt] = {};
  hours[member.id] = { '2026-10-05':7 + 10/60, '2026-09-01':100 };
  hours[salaried.id] = { '2026-10-05':8 };
  const rows = statementRows(core, r.venue, period, [member, salaried], { [member.id]:1234 });
  assert.equal(rows[0].gross, 16820, 'real hourly calculator rounds only at the centime');
  assert.equal(rows[0].net, 15586, 'integer centime advances are subtracted exactly');
  assert.equal(rows[0].hours, 7 + 10/60, 'hours outside chosen period are excluded');
  assert.equal(rows[1].gross, 70000, 'real monthly salary is prorated for selected seven days');
  assert.equal(rows[1].base, 70000);
  assert.equal(rows[1].net, 70000, 'no invented contribution or tax');
  assert.throws(() => statementRows(core, r.venue, period, [member], { [member.id]:1.5 }), /invalid-advance/);
  assert.throws(() => statementRows(core, r.venue, period, [member], { [member.id]:16821 }), e => e.message === 'advance-exceeds-gross' && e.memberId === member.id, 'une avance au-dessus du brut est refusée, jamais un net négatif');
  assert.equal(statementRows(core, r.venue, period, [member], { [member.id]:16820 })[0].net, 0, 'une avance égale au brut donne un net nul');
  assert.equal(statementRows(core, r.venue, period, [{id:'unrated'}], { unrated:500 })[0].rated, 0, 'sans taux, aucun brut à comparer');
  assert.match(rows[0].ref, /^RP-20261005-statementa$/, 'référence stable par période et salarié');
  const mem = new Map(), storage = { getItem:k => mem.get(k) ?? null, setItem:(k, v) => mem.set(k, v) };
  assert.equal(saveAdvances(core, r.venue, period, { [member.id]:1234, zero:0 }, storage), true);
  assert.deepEqual(savedAdvances(core, r.venue, period, storage), { [member.id]:1234 }, 'les avances saisies sont gardées pour la période, sans zéro');
  assert.deepEqual(savedAdvances(core, r.venue, { days:['2026-11-02'] }, storage), {}, 'une autre période repart de zéro');
  const html = statementHtml(core, r.venue, period, rows);
  assert.ok(html.includes('RP-20261005-statementa'), 'la référence figure sur le relevé');
  assert.ok(html.includes('&lt;A&gt;') && !html.includes('<A>'), 'employee content is escaped');
  assert.ok(html.includes({ fr:'Du 5 octobre au 11 octobre 2026', en:'5 October to 11 October 2026', ar:'من 5 أكتوبر إلى 11 أكتوبر 2026' }[lang]), 'the period reads as people say it');
  assert.ok(html.includes(({fr:'ne remplace pas le bulletin de paie officiel', en:'does not replace the official payslip', ar:'لا تعوض بيان الأجر الرسمي'})[lang]));
  assert.ok(html.includes('CNSS') && html.includes('AMO') && html.includes('IR'));
  assert.equal((html.match(/<article>/g) || []).length, 2, 'batch includes every chosen employee');
  assert.equal((statementHtml(core, r.venue, period, rows.slice(0,1)).match(/<article>/g) || []).length, 1, 'single document contains only chosen employee');
  assert.ok(html.includes(`dir="${lang === 'ar' ? 'rtl' : 'ltr'}"`));
  assert.equal(statementRows(core, r.venue, period, [{id:'unrated'}])[0].rated, 0);
  const markup = core.hours.renderPayrollBody(core.t(), r.venue, vt, [member]) + core.hours.payrollHead(core.t(), 'owner', 1); // page template: the document flows sit in the page header
  assert.ok(markup.includes('data-action="payslip-pdf"') && markup.includes('data-action="generate-payslips"'), 'real payroll UI exposes both document flows');
  let appended, printed = 0, form, clickHandler;
  const controls = {
    '[data-pay-close]':{}, '[data-pay-save]':{}, '[data-pay-print]':{}, '[data-pay-member]':{value:member.id}, '.kiwi-modal-body':{appendChild:f=>{appended=f;}},
  };
  const inputs = [{value:'12.34', reportValidity:()=>true, getAttribute:()=>member.id}];
  globalThis.window = { KiwiVenue:{ getCurrentVenueData:()=>r.venue }, __kiwiTeamV2:{periodKind:'week'} };
  globalThis.document = { createElement:()=>({ style:{}, setAttribute(){}, contentDocument:{ fonts:{ ready:Promise.resolve() } }, contentWindow:{focus(){},print(){printed++;}} }) };
  const uiCore = {...core, paidMembers:()=>[member,salaried], buildPeriod:()=>period,
    modal:options=>{ form=options; return {el:{ querySelector:s=>controls[s], querySelectorAll:s=>s === '[data-pay-advance]' ? inputs : [], appendChild:f=>{appended=f;}, addEventListener:(type, fn)=>{ if (type === 'click') clickHandler = fn; } },close(){}}; } };
  const toasts = [];
  /* The real route on the real schema, reached through the real client module. */
  const slug = 'pay-ui-' + lang;
  sqlite.prepare(`INSERT INTO accounts (id, email, business, salt, hash, created_ts, status) VALUES (?, ?, 'TEST KIWI', 's', 'h', 1, 'active')`).run('acc-' + slug, slug + '@example.test');
  sqlite.prepare(`INSERT INTO merchant_config (merchant, account_id, features, name, type, status, till_epoch, updated_ts) VALUES (?, ?, '{}', 'TEST KIWI', 'restaurant', 'active', 0, 1)`).run(slug, 'acc-' + slug);
  const cookie = SESS_COOKIE + '=' + await makeSession('acc-' + slug, SECRET);
  const transport = async (url, options = {}) => {
    const post = options.method === 'POST';
    /* Imprimer lit aussi la commission de la période (option éteinte ici : 403, aucune). */
    if (new URL(url, 'https://kiwi.test').pathname === '/api/commissions') return comRoute.onRequestGet({ request:new Request(new URL(url, 'https://kiwi.test'), { headers:{ Cookie:cookie } }), env:payEnv });
    return payRoute[post ? 'onRequestPost' : 'onRequestGet']({ request:new Request(new URL(url, 'https://kiwi.test'), { method:options.method || 'GET', headers:{ ...options.headers, Cookie:cookie }, body:options.body }), env:payEnv });
  };
  /* Opening the window reads the period; `opened` waits for every one of those reads, however slow the machine is
   * (a fixed 20 ms failed one run in three under load, 25 Dec 2026). */
  const reads = [];
  const watched = a => ({ ...a, forPeriod:p => { const read = a.forPeriod(p); reads.push(read); return read; } });
  const opened = async () => { await Promise.allSettled(reads); await new Promise(setImmediate); };
  const archive = watched(createArchive(slug, transport));
  const count = () => sqlite.prepare('SELECT COUNT(*) n FROM pay_statements WHERE merchant = ?').get(slug).n;
  globalThis.localStorage = { getItem:k => globalThis.__store.get(k) ?? null, setItem:(k, v) => globalThis.__store.set(k, v) };
  globalThis.__store = new Map();
  uiCore.toast = (message) => toasts.push(message);
  inputs[0].value = '999.99';
  openPayStatement(uiCore, member.id, archive);
  await controls['[data-pay-print]'].onclick();
  assert.equal(toasts.length, 1, 'une avance au-dessus du brut bloque l impression avec un avertissement');
  assert.ok(toasts[0].includes(core.memberFullName(member)), 'l avertissement nomme le salarié');
  /* L'ouverture recopie les avances du serveur (aucune ici) ; l'avance refusée, elle, n'est gardée nulle part. */
  assert.ok([...globalThis.__store.values()].every(v => v === '{}'), 'rien n est gardé tant que le relevé est refusé');
  assert.equal(count(), 0, 'rien n est émis tant que le relevé est refusé');
  inputs[0].value = '12.34';
  await controls['[data-pay-print]'].onclick();
  const first = `RP-${payYear}-0001`;
  assert.equal(count(), 1, 'imprimer émet un relevé numéroté sur le serveur');
  assert.ok(appended.srcdoc.includes(first), 'le relevé imprimé porte le numéro du serveur');
  assert.equal(globalThis.__store.size, 1, 'avances valides gardées en cache sur l appareil');
  assert.equal(sqlite.prepare('SELECT advance_cents FROM pay_advances WHERE merchant = ?').get(slug).advance_cents, 1234, 'l avance est enregistrée sur le serveur');
  openPayStatement(uiCore, member.id, archive);
  assert.ok(form.body.includes('value="12.34"'), 'la réimpression retrouve les avances saisies');
  assert.ok(form.body.includes('value="statement-a" selected'), 'single flow preselects employee');
  await opened();
  await controls['[data-pay-print]'].onclick();
  assert.equal(count(), 1, 'mêmes montants : le relevé stocké est réimprimé, aucun nouveau numéro');
  assert.ok(appended.srcdoc.includes(first));
  assert.equal((appended.srcdoc.match(/<article>/g)||[]).length, 1);
  await appended.onload(); assert.equal(printed, 1, 'real print handler prints prepared frame');
  controls['[data-pay-member]'].value = '*';
  inputs.push({ value:'0', reportValidity:()=>true, getAttribute:()=>salaried.id });
  inputs[0].getAttribute = () => member.id;
  await controls['[data-pay-print]'].onclick();
  assert.equal((appended.srcdoc.match(/<article>/g)||[]).length, 2, 'real batch handler prints both employees');
  assert.ok(appended.srcdoc.includes(first) && appended.srcdoc.includes(`RP-${payYear}-0002`), 'le premier garde son numéro, le second reçoit le suivant');
  controls['[data-pay-member]'].value = member.id;
  inputs[0].value = '20.00';
  await controls['[data-pay-print]'].onclick();
  assert.equal(count(), 3, 'des montants changés émettent une correction numérotée');
  const fix = sqlite.prepare('SELECT * FROM pay_statements WHERE merchant = ? AND seq = 3').get(slug);
  assert.equal(fix.number, `RP-${payYear}-0003`);
  assert.equal(fix.replaces_id, sqlite.prepare('SELECT id FROM pay_statements WHERE merchant = ? AND seq = 1').get(slug).id, 'la correction référence le relevé remplacé');
  assert.ok(appended.srcdoc.includes(`RP-${payYear}-0003`) && appended.srcdoc.includes(first), 'la correction nomme le relevé remplacé');
  const original = sqlite.prepare('SELECT * FROM pay_statements WHERE merchant = ? AND seq = 1').get(slug);
  assert.equal(original.net_cents, 16820 - 1234, 'l original reste intact');
  await clickHandler({ target:{ closest:() => ({ getAttribute:() => original.id }) } });
  assert.ok(appended.srcdoc.includes(first) && appended.srcdoc.includes((16820 - 1234) / 100 + '') || appended.srcdoc.includes(core.fmtPay((16820 - 1234) / 100)), 'la réimpression montre le numéro et les montants d origine');
  assert.ok(!appended.srcdoc.includes(`RP-${payYear}-0003`), 'la réimpression de l original ne montre pas la correction');
  const offline = watched(createArchive(slug, async () => { throw new Error('offline'); }));
  const before = count(), shown = appended.srcdoc;
  toasts.length = 0;
  openPayStatement(uiCore, member.id, offline);
  await opened();
  toasts.length = 0;
  await controls['[data-pay-print]'].onclick();
  assert.equal(toasts.length, 1, 'serveur injoignable : un avertissement');
  assert.equal(count(), before); assert.equal(appended.srcdoc, shown, 'rien n est imprimé sans numéro');
  const unreadable = watched(createArchive(slug, async (url, options = {}) => options.method === 'POST' ? new Response('<html>', { status:200 }) : transport(url, options)));
  openPayStatement(uiCore, member.id, unreadable);
  inputs[0].value = '30.00';
  await opened();
  toasts.length = 0;
  await controls['[data-pay-print]'].onclick();
  assert.equal(toasts.length, 1, 'une réponse illisible sur une écriture est incertaine, pas un succès');
  assert.equal(appended.srcdoc, shown, 'rien n est imprimé sur une réponse illisible');
  /* r20 planning#A1/B0: the same totals with another name is another document. */
  openPayStatement(uiCore, member.id, archive);
  inputs[0].value = '20.00';
  await opened();
  const beforeRename = count();
  await controls['[data-pay-print]'].onclick();
  assert.equal(count(), beforeRename, 'mêmes montants, même nom, mêmes heures : aucun nouveau numéro');
  const liveRow = sqlite.prepare('SELECT * FROM pay_statements WHERE merchant = ? AND replaces_id IS NULL AND member_id = ? ORDER BY seq DESC').get(slug, member.id);
  member.firstName = 'Renamed';
  await controls['[data-pay-print]'].onclick();
  assert.equal(count(), beforeRename + 1, 'un nom changé avec les mêmes totaux émet une correction');
  const renamed = sqlite.prepare('SELECT * FROM pay_statements WHERE merchant = ? ORDER BY seq DESC').get(slug);
  assert.equal(renamed.gross_cents, 16820); assert.ok(renamed.member_name.includes('Renamed'), 'le nom corrigé est celui du relevé');
  assert.ok(renamed.replaces_id, 'la correction nomme le relevé remplacé');
  hours[member.id]['2026-10-05'] = 7 + 10/60 + 0.00005;   // 0.18 s more: same gross at the centime, other hours
  openPayStatement(uiCore, member.id, archive);
  await opened();
  inputs[0].value = '20.00';
  const beforeHours = count();
  await controls['[data-pay-print]'].onclick();
  assert.equal(statementRows(core, r.venue, period, [member], { [member.id]:2000 })[0].gross, 16820, 'fixture: mêmes totaux');
  assert.equal(count(), beforeHours + 1, 'des heures changées avec les mêmes totaux émettent une correction');
  /* r20 planning#B1: an advance reset to zero leaves the device copy too. */
  saveAdvances(core, r.venue, period, { [member.id]:5000 });
  openPayStatement(uiCore, member.id, archive);
  inputs[0].value = '0';
  await controls['[data-pay-save]'].onclick();
  assert.deepEqual(savedAdvances(core, r.venue, period), {}, 'enregistrer zéro vide la copie locale');
  saveAdvances(core, r.venue, period, { [member.id]:5000 });
  openPayStatement(uiCore, member.id, archive);
  await opened();
  assert.deepEqual(savedAdvances(core, r.venue, period), {}, 'un zéro venu du serveur remplace le montant gardé sur l appareil');
  saveAdvances(core, r.venue, period, { [member.id]:5000 });
  inputs[0].value = '0';
  await controls['[data-pay-print]'].onclick();
  assert.deepEqual(savedAdvances(core, r.venue, period), {}, 'imprimer avec une avance à zéro remplace le montant gardé');
  /* r21 planning#A0: a batch that stops half way says who was issued and who was not, and the retry finishes the rest. */
  {
    controls['[data-pay-member]'].value = '*';
    inputs[0].value = '31.00'; inputs[1].value = '5.00';
    let issueCalls = 0;
    const flaky = { ...archive, issue:(p, items, options) => (++issueCalls === 2 ? Promise.reject(Object.assign(new Error('offline'), { code:'offline' })) : archive.issue(p, items, options)) };
    openPayStatement(uiCore, '*', flaky);
    await opened();
    inputs[0].value = '31.00'; inputs[1].value = '5.00';
    const beforeBatch = count();
    toasts.length = 0;
    await controls['[data-pay-print]'].onclick();
    assert.equal(count(), beforeBatch + 1, 'le premier relevé corrigé est parti, le second non');
    assert.equal(toasts.length, 1);
    assert.ok(toasts[0].includes(core.memberFullName(member)) && toasts[0].includes(core.memberFullName(salaried)), 'le message nomme les relevés émis et ceux qui restent');
    assert.ok(toasts[0].indexOf(core.memberFullName(member)) < toasts[0].indexOf(core.memberFullName(salaried)), 'émis d abord, restants ensuite');
    openPayStatement(uiCore, '*', archive);
    await opened();
    inputs[0].value = '31.00'; inputs[1].value = '5.00';
    await controls['[data-pay-print]'].onclick();
    assert.equal(count(), beforeBatch + 2, 'la reprise n émet que le relevé manquant, sans doublon');
    assert.equal((appended.srcdoc.match(/<article>/g) || []).length, 2, 'puis le lot complet s imprime');
  }
  /* 25 Dec 2026: « Imprimer » or « Enregistrer » pressed before the period has been read. The window did not know yet
   * what was already issued: it gave a second number to a period that had one, without naming the statement it
   * replaced, and an advance saved on the server was left out. It now waits for that read. */
  {
    const last = () => sqlite.prepare('SELECT * FROM pay_statements WHERE merchant = ? ORDER BY seq DESC').get(slug);
    const live = () => sqlite.prepare('SELECT COUNT(*) n FROM pay_statements a WHERE merchant = ? AND member_id = ? AND NOT EXISTS (SELECT 1 FROM pay_statements b WHERE b.merchant = a.merchant AND b.replaces_id = a.id)').get(slug, member.id).n;
    const slow = () => { let go; const gate = new Promise(r => { go = r; }); return { go, archive:{ ...archive, forPeriod:async p => { await gate; return archive.forPeriod(p); } } }; };
    controls['[data-pay-member]'].value = member.id;
    const alive = live(), was = last();
    let s = slow();
    inputs[0].value = '31.00';
    openPayStatement(uiCore, member.id, s.archive);
    inputs[0].value = '45.00';
    let done = controls['[data-pay-print]'].onclick(), issuedBefore = count();
    await new Promise(r => setTimeout(r, 30));
    assert.equal(count(), issuedBefore, 'rien n est émis avant d avoir lu la période');
    s.go(); await done;
    assert.equal(last().advance_cents, 4500, 'le montant tapé pendant la lecture est gardé');
    assert.ok(last().seq > was.seq && last().replaces_id, 'le relevé imprimé trop tôt est une correction, il nomme celui qu il remplace');
    assert.equal(live(), alive, 'un seul relevé en vigueur par personne et par période');

    await archive.saveAdvances(period, { [member.id]:5200 });
    globalThis.__store.clear(); s = slow(); inputs[0].value = '0';
    openPayStatement(uiCore, member.id, s.archive);
    done = controls['[data-pay-print]'].onclick(); s.go(); await done;
    assert.equal(last().advance_cents, 5200, 'une avance gardée sur le serveur est déduite, même imprimée aussitôt');

    globalThis.__store.clear(); s = slow(); inputs[0].value = '0';
    openPayStatement(uiCore, member.id, s.archive);
    done = controls['[data-pay-save]'].onclick(); s.go(); await done;
    assert.equal(sqlite.prepare('SELECT advance_cents FROM pay_advances WHERE merchant = ? AND member_id = ?').get(slug, member.id).advance_cents, 5200, 'enregistrer aussitôt ne remet pas l avance à zéro');

    let tries = 0;
    const second = { ...archive, forPeriod:p => (++tries === 1 ? Promise.reject(Object.assign(new Error('offline'), { code:'offline' })) : archive.forPeriod(p)) };
    openPayStatement(uiCore, member.id, second);
    inputs[0].value = '46.00';
    await controls['[data-pay-print]'].onclick();
    assert.equal(tries, 2, 'une lecture manquée est refaite avant d imprimer');
    assert.equal(last().advance_cents, 4600); assert.ok(last().replaces_id); assert.equal(live(), alive);

    const blind = { ...archive, forPeriod:() => Promise.reject(Object.assign(new Error('offline'), { code:'offline' })) }, had = count();
    openPayStatement(uiCore, member.id, blind);
    inputs[0].value = '47.00'; await opened(); toasts.length = 0;
    await controls['[data-pay-print]'].onclick();
    assert.equal(count(), had, 'la période reste illisible : rien n est émis'); assert.equal(toasts.length, 1, 'et un seul message le dit');

    s = slow(); let closed = 0;
    openPayStatement({ ...uiCore, modal:o => { const m = uiCore.modal(o); m.close = () => { closed++; m.el.isConnected = false; }; return m; } }, member.id, s.archive);
    inputs[0].value = '48.00';
    done = controls['[data-pay-print]'].onclick(); controls['[data-pay-close]'].onclick(); s.go(); await done;
    assert.equal(closed, 1); assert.equal(count(), had, 'fenêtre fermée pendant la lecture : rien n est émis');
    await opened();
  }
  openPayStatement(uiCore, '*', archive);
  await opened();
  assert.ok(!form.body.includes(' selected'), 'batch defaults to all employees');
  delete globalThis.window; delete globalThis.document; delete globalThis.localStorage; delete globalThis.__store;
  let modalCount = 0;
  openPayStatement({ ...core, hours:{ payrollAccess:()=>'none' }, modal:()=>modalCount++ });
  assert.equal(modalCount, 0, 'staff cannot open salary documents');
}
const office = fs.readFileSync('assets/pages-pro-office.js', 'utf8');
assert.match(office, /handlers\['payslip-pdf'\].*openPayStatement/);
assert.match(office, /handlers\['generate-payslips'\].*openPayStatement/);
console.log('✓ pay statements: real payroll calculations, period, centimes, single/batch, FR/EN/AR disclosure, escaping, permissions and UI');
