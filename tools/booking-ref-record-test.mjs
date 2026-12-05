// booking#B0 / booking#B1 (r22): the retry identity of a public booking is ONE record
// (intent + reference, read back whole), and a device that cannot keep it shows the
// reference with a Copy button instead of losing it when the page closes.
// Runs the live createBookingSubmission from assets/booking-submission.js in a vm.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const SRC = process.env.BOOKING_SUBMISSION_SRC || 'assets/booking-submission.js';
const source = fs.readFileSync(SRC, 'utf8').replace('export function ', 'function ').replace("import('./request-deadline.mjs')", 'loadDeadline()');
let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

/* A small form double: [data-error] is a text node that can grow a sibling (the
   reference offer), and the offer's button can be clicked. */
function makeForm() {
  const error = { textContent: '' }, submit = { disabled: false };
  const form = { error, offer: null, html: '' };
  error.insertAdjacentHTML = (where, html) => {
    assert.equal(where, 'afterend');
    form.html = html;
    const button = { textContent: (/<button[^>]*>([^<]*)<\/button>/.exec(html) || [])[1] || '', onclick: null };
    form.offer = { remove() { form.offer = null; form.html = ''; }, button };
  };
  form.querySelector = sel => sel === '[data-error]' ? error
    : sel === '[data-keep-ref]' ? form.offer
    : sel === '[data-keep-ref] button' ? form.offer && form.offer.button
    : submit;
  return form;
}
function makeApi(storage, opts = {}) {
  const sent = [], clipboard = [];
  const state = { lang: opts.lang || 'fr', service: { id: 'svc' }, slot: 1700000000000 };
  let serial = 0;
  const ctx = {
    window: {}, console,
    navigator: { clipboard: { writeText: async s => { clipboard.push(s); } } },
    crypto: { randomUUID: () => (opts.seed || 'u') + (++serial) },
    FormData: class { get(k) { return { name: 'Test', email: 'test@example.com' }[k] || ''; } },
    loadDeadline: async () => ({ deadlineFetch: async (_, o) => { sent.push(JSON.parse(o.body)); throw Error('offline'); } }),
  };
  const create = vm.runInNewContext(source + ';createBookingSubmission', ctx);
  const api = create({
    owner: { getState: () => state }, merchant: 'amira', party: () => 2, t: k => k,
    esc: s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'),
    ssGet: k => storage.get(k),
    ssSet: (k, v) => { if (opts.refuse && opts.refuse(k)) throw Error('quota'); storage.set(k, v); },
    ssDel: k => storage.delete(k),
  });
  return { api, sent, clipboard };
}

// 1) B0: the intent write fails, the reference write succeeds (a partial write). After a
//    reload the same booking must still be found under the same reference: one record,
//    so there is no half that can go missing alone.
{
  const storage = new Map();
  const refuse = k => /Intent$/.test(k);
  const first = makeApi(storage, { refuse, seed: 'a' });
  await first.api.submit({ preventDefault() {}, currentTarget: makeForm() });
  const reload = makeApi(storage, { refuse, seed: 'b' });
  await reload.api.submit({ preventDefault() {}, currentTarget: makeForm() });
  ok(first.sent.length === 1 && reload.sent.length === 1, 'both attempts reached the network');
  ok(first.sent[0].ref === reload.sent[0].ref, 'B0: after a partial write and a reload the booking keeps its reference (old code minted a new one: double booking)');
  const rec = [...storage.entries()].find(([k]) => /Rec$/.test(k));
  ok(rec && JSON.parse(rec[1]).ref === first.sent[0].ref && typeof JSON.parse(rec[1]).intent === 'string', 'B0: intent and reference sit in one record');
}

// 2) B0: a record that reads back damaged is not trusted (reference not kept, guest warned).
{
  const storage = new Map();
  storage.set = function (k, v) { return Map.prototype.set.call(this, k, /Rec$/.test(k) ? v.slice(0, 9) : v); };
  const { api } = makeApi(storage, { seed: 'c' });
  const form = makeForm();
  await api.submit({ preventDefault() {}, currentTarget: form });
  ok(/double|duplicate|deux fois|doublon/i.test(form.error.textContent) || form.offer, 'B0: a damaged readback counts as not kept');
  ok(form.offer, 'B0: and the reference is offered to the guest');
}

// 3) B1: nothing can be stored. The page shows the very reference it sent, with a Copy
//    button that puts it on the clipboard; a retry in the same tab keeps it.
for (const lang of ['fr', 'en', 'ar']) {
  const storage = new Map();
  const { api, sent, clipboard } = makeApi(storage, { refuse: () => true, seed: 'd', lang });
  const form = makeForm();
  await api.submit({ preventDefault() {}, currentTarget: form });
  ok(form.offer, lang + ' B1: an unkept reference is shown (old code only warned)');
  ok(form.html.includes('<code') && form.html.includes(sent[0].ref), lang + ' B1: the shown reference is the one sent to the venue');
  ok(!/[<>]/.test(form.html.replace(/<\/?(p|code|button)[^>]*>/g, '').replace(sent[0].ref, '')), lang + ' B1: only the expected markup');
  const label = form.offer.button.textContent;
  ok(label === { fr: 'Copier', en: 'Copy', ar: 'نسخ' }[lang], lang + ' B1: copy button in the guest language');
  form.offer.button.onclick();
  await new Promise(r => setTimeout(r, 0));
  ok(clipboard[0] === sent[0].ref, lang + ' B1: Copy writes the reference to the clipboard');
  ok(form.offer.button.textContent === { fr: 'Copiée', en: 'Copied', ar: 'تم النسخ' }[lang], lang + ' B1: and says so');
  await api.submit({ preventDefault() {}, currentTarget: form });
  ok(sent[1].ref === sent[0].ref, lang + ' B1: the same-tab retry sends the same reference');
  ok(form.html.split('<code').length === 2, lang + ' B1: the offer is replaced, never stacked');
}

// 4) A kept record shows no offer (nothing to copy when the device remembers).
{
  const storage = new Map();
  const { api } = makeApi(storage, { seed: 'e' });
  const form = makeForm();
  await api.submit({ preventDefault() {}, currentTarget: form });
  ok(!form.offer, 'a kept reference needs no copy offer');
}

console.log(`✓ booking ref record: ${pass} checks (one record survives a partial write and a reload; an unkept reference is shown with a working Copy, fr/en/ar)`);
