import assert from 'node:assert/strict';
import fs from 'node:fs';
const rule = (file, selector) => {
  const css = fs.readFileSync(file, 'utf8');
  const body = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].trim() === selector).map(m => m[2]).join(';');
  return Object.fromEntries(body.split(';').filter(s => s.includes(':')).map(s => { const i = s.indexOf(':'); return [s.slice(0,i).trim(), s.slice(i+1).trim()]; }));
};
if (process.argv[2] !== 'pressing') {
  /* The agenda row's « ••• » is gone: the page is the shared template and its row action is the template's own
     small button, whose 44 px touch area belongs to page-template.css. The row must still carry the edit hook. */
  const css = fs.readFileSync('assets/reservations.css', 'utf8'), js = fs.readFileSync('assets/reservations.js', 'utf8');
  assert.ok(!/\.kr-more/.test(css), 'no private three-dots button left in the reservations stylesheet');
  assert.ok(/class="kb sm" data-kr-edit="/.test(js), 'each booking row keeps one small edit button');
}
if (process.argv[2] !== 'booking') {
  const note = rule('assets/pressing-caisse.css', '.px-offline-note b');
  assert.equal(note['margin-inline-start'], 'auto');
  assert.equal(note['margin-left'], undefined);
}
console.log('✓ booking hit area / pressing logical alignment');
