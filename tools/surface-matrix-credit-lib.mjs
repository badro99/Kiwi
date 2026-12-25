// UI-only helpers shared by the demo and isolated real credit journeys.
import assert from 'node:assert/strict';
export async function click(page, selector) {
  // Locator clicks wait for a stable, enabled control after drawer transitions.
  // A locator timeout does not say what it waited for; name the selector.
  try {
    await page.locator(selector).setTimeout(15000).wait();
    // Sheets and pads fade out over the controls beneath them; a person taps
    // once the control is on top again, so wait for that too.
    await page.waitForFunction((sel) => {
      const e = document.querySelector(sel); if (!e) return false;
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!top && (top === e || e.contains(top));
    }, { timeout: 5000 }, selector);
    await page.locator(selector).setTimeout(15000).click();
  } catch (e) {
    // Say what sits on top of the control, so a covered button reads as covered, not as missing.
    const cover = await page.evaluate((sel) => {
      const e = document.querySelector(sel); if (!e) return 'absent';
      const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const d = (n) => n ? n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/).join('.') : '') : 'nothing';
      return 'rect ' + [r.left, r.top, r.width, r.height].map(Math.round).join(',') + ' · on top: ' + d(top) + (top && top.parentElement ? ' in ' + d(top.parentElement) : '');
    }, selector).catch(() => '');
    e.message = `${selector} · ${e.message}${cover ? ' · ' + cover : ''}`; throw e;
  }
}
/* The boutique's opening float. The shipped till offers chips; under the 2027
   skin the chips stay hidden and « Ouvrir la caisse » opens the kit's count
   sheet, where the amount is typed on its keypad (as on the restaurant till). */
export async function openFloat(page, amount = 300) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  await page.waitForSelector('#bqci-btn', { visible: true, timeout: 30000 });
  await pause(700);   // the screen fades in
  const chip = `#bqci-chips [data-float="${amount}"]`;
  const chips = await page.$eval(chip, (e) => e.getClientRects().length > 0).catch(() => false);
  if (chips) {
    for (let k = 0; k < 20; k++) {
      await page.click(chip).catch(() => {});
      if (await page.evaluate(() => !document.getElementById('bqci-btn').disabled)) break;
      await pause(300);
    }
    await click(page, '#bqci-btn:not([disabled])');
  } else {
    await click(page, '#bqci-btn:not([disabled])');
    await page.waitForFunction(() => { const c = document.querySelector('k-sheet k-cash-count'); return c && c.shadowRoot && c.shadowRoot.querySelector('[data-kp-key="0"]'); }, { timeout: 15000 });
    const tap = (q) => page.evaluate((sel) => {
      const el = document.querySelector('k-sheet k-cash-count').shadowRoot.querySelector(sel);
      if (!el) return false;
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      el.click();
      return true;
    }, q);
    for (const k of String(amount)) { assert.ok(await tap(`[data-kp-key="${k}"]`), `the count sheet has the key ${k}`); await pause(80); }
    assert.ok(await tap('[data-w="commit"]'), 'the count sheet has its commit button');
  }
  await page.waitForSelector('#bq-clockin', { hidden: true, timeout: 20000 });
}
/* The boutique's closing (24 Dec 2026). « Fin de service » opens the kit's count sheet; « Voir le détail de la
   journée » leads to the shipped window with all its lines. Maison, and a till without the kit, open it directly. */
export async function closeDetail(page, p = 'bq') {
  const shown = `#${p}-cloture.is-open #bqclo-count`;
  await page.waitForFunction((s) => !!document.querySelector(s) || !!document.querySelector('k-sheet[open] k-cash-count')?.shadowRoot?.querySelector('[data-w="day"]'), { timeout: 15000 }, shown);
  if (!(await page.$(shown))) { await new Promise((r) => setTimeout(r, 400)); await page.click('k-sheet[open] k-cash-count >>> [data-w="day"]'); }
  await page.waitForSelector(shown, { timeout: 15000 });
  /* the count sheet takes 0.3 s to leave, and catches taps until then */
  await page.waitForFunction((s) => { const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!top && !!top.closest(s); }, { timeout: 5000 }, `#${p}-cloture`);
}
/* The Z that follows: the kit's sheet, or the shipped one. zTap presses its « print » or « done » button. */
export async function zShown(page, p = 'bq') {
  await page.waitForFunction((id) => !!document.querySelector(`#${id}-zsheet.is-open`) || !!document.querySelector('k-sheet[open] .k-z'), { timeout: 15000 }, p);
}
export async function zTap(page, what, p = 'bq') {
  await zShown(page, p);
  if (await page.$(`#${p}-zsheet.is-open`)) return click(page, what === 'print' ? '#bqzs-print' : '#bqzs-skip');
  await new Promise((r) => setTimeout(r, 400));
  await page.click(`k-sheet[open] [data-z="${what}"]`);
}
/* The restaurant till's opening (#clockin-btn): the 2027 kit counts the float
   on its count sheet, typed on the keypad; the shipped screen offered chips. */
export async function openServiceFloat(page, amount = 300) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  await page.waitForFunction(() => !!document.getElementById('clockin-btn') || document.body.classList.contains('is-unlocked'), { timeout: 30000 });
  if (await page.evaluate(() => document.body.classList.contains('is-unlocked'))) return;
  await pause(600);   // the screen fades in
  const chip = `.ci-float-chip[data-float="${amount}"]`;
  if (await page.$eval(chip, (e) => e.getClientRects().length > 0 && !!e.offsetParent).catch(() => false)) {
    await page.click(chip);
    await page.waitForFunction(() => !document.getElementById('clockin-btn').disabled, { timeout: 5000 });
    await page.click('#clockin-btn');
  } else {
    /* The button paints before its deferred script binds it: tap until the count sheet opens, as a cashier would. */
    let sheet = false;
    for (let i = 0; i < 20 && !sheet; i++) {
      await page.click('#clockin-btn').catch(() => {});
      sheet = await page.waitForFunction(() => { const c = document.querySelector('k-sheet k-cash-count'); return c && c.shadowRoot && c.shadowRoot.querySelector('[data-kp-key="0"]'); }, { timeout: 1000 }).then(() => true, () => false);
    }
    assert.ok(sheet, 'Ouvrir la caisse opens the count sheet');
    const tap = (q) => page.evaluate((sel) => {
      const el = document.querySelector('k-sheet k-cash-count').shadowRoot.querySelector(sel);
      if (!el) return false;
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      el.click();
      return true;
    }, q);
    for (const k of String(amount)) { assert.ok(await tap(`[data-kp-key="${k}"]`), `the count sheet has the key ${k}`); await pause(80); }
    assert.ok(await tap('[data-w="commit"]'), 'the count sheet has its commit button');
  }
  await page.waitForFunction(() => document.body.classList.contains('is-unlocked'), { timeout: 20000 });
}
/* Sous la peau 2027, les destinations sont sur le rail du kit : les boutons
   livrés sont TOUJOURS là — c'est eux que le rail clique — mais ils ne
   peignent plus (pos-boutique-2027.css éteint la barre livrée au lieu de la
   repeindre). Les chercher à l'écran expirait ici. On touche donc le rail,
   comme le ferait un doigt ; ce qui n'est pas sur le rail est dans Plus, et
   Plus s'ouvre d'abord. Rendu true si le rail a pris la main. */
async function viaKitRail(page, name) {
  return page.evaluate(async (n) => {
    const rail = document.querySelector('#bq-kit-rail k-rail');
    if (!rail || !rail.shadowRoot) return false;
    const tap = (el) => {
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      el.click();
    };
    const pick = (id) => rail.shadowRoot.querySelector(`.it[data-id="${id}"]`);
    const direct = pick(n);
    if (direct) { tap(direct); return true; }
    const more = pick('more');
    const panel = document.getElementById('bq-more');
    if (!more || !panel) return false;
    if (panel.hidden) { tap(more); await new Promise((r) => setTimeout(r, 250)); }
    const btn = panel.querySelector(`[data-bq-view="${n}"]`);
    if (!btn) return false;
    btn.click();
    return true;
  }, name);
}
/* A till command (Mouvement de caisse, Carte cadeau, Fin de service…). The
   2027 kit moves the shipped buttons into its « Plus » drawer, a <k-sidebar>
   whose rows click the shipped button: open Plus from the rail and tap the
   row a person reads. Without the kit, the shipped button itself. */
export async function moreAct(page, selector) {
  const done = await page.evaluate(async (sel) => {
    const target = document.querySelector(sel);
    const p = document.querySelector('#mz-kit-rail k-rail') && !document.querySelector('#bq-kit-rail k-rail') ? 'mz' : 'bq';   // boutique or maison, whichever is mounted
    const rail = document.querySelector('#' + p + '-kit-rail k-rail');
    const side = document.querySelector('#' + p + '-more k-sidebar');
    if (!target || !rail || !rail.shadowRoot || !side) return false;
    const tap = (el) => {
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
      el.click();
    };
    const panel = document.getElementById(p + '-more');
    if (panel && panel.hidden) { const more = rail.shadowRoot.querySelector('.it[data-id="more"]'); if (!more) return false; tap(more); await new Promise((r) => setTimeout(r, 300)); }
    const words = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
    const own = target.querySelector('span:not(.bq-nav-badge)');
    const label = words(own || target);
    for (let k = 0; k < 20; k++) {
      const row = side.shadowRoot && [...side.shadowRoot.querySelectorAll('.it[data-id^="act:"]')].find((r) => words(r) === label || words(r).startsWith(label));
      if (row) { tap(row); return true; }
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  }, selector);
  if (!done) await click(page, selector);
}
export async function view(page, name) {
  const peek = await page.$('#pos-boutique.vx-ticket-open .vx-peek');
  if (peek && await peek.isVisible()) await click(page, '#pos-boutique .vx-peek');
  if (await viaKitRail(page, name)) {
    await page.waitForSelector(`[data-bq-panel="${name}"].is-on`, { visible: true });
    return;
  }
  const sel = `[data-bq-view="${name}"]`;
  // On a phone the side menu may still be sliding from the last step; decide
  // whether to open it only once the tab has stopped moving.
  await page.waitForFunction((q) => {
    const r = document.querySelector(q).getBoundingClientRect(), k = r.left + ',' + r.top;
    const same = window.__bqNavPos === k; window.__bqNavPos = k; return same;
  }, { polling: 120, timeout: 4000 }, sel);
  const off = await page.$eval(sel, el => el.getBoundingClientRect().right <= 0 || el.getBoundingClientRect().left >= innerWidth);
  const hidden = await page.$eval(sel, el => !el.getClientRects().length);
  if (off || hidden) { await click(page, '#pos-boutique .vx-burger'); }
  await click(page, sel);
  await page.waitForSelector(`[data-bq-panel="${name}"].is-on`, { visible: true });
}
export async function ticket(page) {
  // On a phone the ticket bar slides in a moment after the item sheet closes;
  // wait for it there instead of reading the page mid-transition.
  if (await page.evaluate(() => innerWidth < 600)) await page.waitForSelector('#pos-boutique .vx-peek', { visible: true, timeout: 5000 });
  const peek = await page.$('#pos-boutique .vx-peek');
  if (peek && await peek.isVisible() && !await page.$('#pos-boutique.vx-ticket-open')) {
    await click(page, '#pos-boutique .vx-peek');
  }
}
/* Under the 2027 skin the ticket foot shows the kit's buttons (Clientes,
   Remise, Encaisser) and keeps the shipped ones out of sight: the kit button
   presses the shipped one. Tap what a person sees; without the kit, the
   shipped button is what shows. */
/* The Encaisser a cashier sees: the kit's on the 2027 till, else the shipped one. */
export async function encaisserSel(page, till = 'boutique') {
  const p = till === 'maison' ? 'mz' : 'bq';
  const kit = `#pos-${till} k-button[data-${p}-tk-act="pay"]`;
  return (await page.$eval(kit, (e) => e.getClientRects().length > 0).catch(() => false)) ? kit : `#${p}-validate`;
}
export async function tkAct(page, act, shipped) {
  const kit = `#pos-boutique k-button[data-bq-tk-act="${act}"]`;
  const shown = await page.$eval(kit, (e) => e.getClientRects().length > 0).catch(() => false);
  if (shown) {
    await page.waitForFunction((q) => { const e = document.querySelector(q); return e && !e.hasAttribute('disabled'); }, { timeout: 15000 }, kit);
    await click(page, kit);
  } else {
    await click(page, shipped);
  }
}
export async function add(page) {
  await click(page, '[data-bq-item]:not(.is-out)');
  await click(page, '#bq-sheet-add:not([disabled])');
  await page.waitForSelector('#bq-sheet-veil.is-open', { hidden: true });
  await ticket(page);
  await tkAct(page, 'pay', '#bq-validate:not([disabled])');
}
export async function cash(page) {
  await add(page);
  await click(page, '[data-bq-m="especes"]');
  await page.waitForSelector('#bq-cash-ok', { visible: true });
  assert.ok(await page.$eval('#bq-cash-in', el => Number(el.value) > 0), 'payment confirmation has a positive amount');
  await click(page, '#bq-cash-ok');
  await page.waitForSelector('#bq-pay-veil.is-open', { hidden: true });
}
export async function pickReturn(page, ref) {
  await view(page, 'echanges');
  /* Right after a sale this runs in a fraction of a second, and on a phone the
     past sale's line sits where « Confirmer » was: KiwiTapOnce (kit/calm-repaint.js)
     rightly takes that tap as the second half of a double tap. A person reads
     the list first; wait out the guard's window as they would. */
  await new Promise((r) => setTimeout(r, 450));
  await click(page, `[data-bq-pick="${ref}:0"]`);
  await page.waitForSelector(`[data-bq-pick="${ref}:0"].on`, { timeout: 5000 });
  await click(page, '[data-bq-motif="Taille"]');
}
export async function voucher(page) {
  await page.waitForSelector('#bq-avoir-veil.is-open', { visible: true });
  const code = await page.$eval('.bq-avoir-code', el => el.textContent.split(' · ')[0].trim());
  const balance = await page.$eval('.bq-avoir-amt', el => el.textContent);
  assert.ok(balance.trim(), 'voucher balance is visible');
  await click(page, '#bq-avoir-veil .bq-sheet-foot [data-bq-close]');
  return { code, balance };
}
