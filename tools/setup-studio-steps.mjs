/* The setup studio (assets/setup/), walked the way a new merchant walks it:
 * business, how it works, team, data, priorities, recap, create, enter.
 * Shared by the suites that sign up a real account on the local stack
 * (sync-ledger, trades-ledger). Each step forward is proven by the step
 * changing, so a click fired under load before the page handled the last one
 * shows up as an error instead of a setup that stopped a step short.
 * The owner code is typed into the field and never logged. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function walkSetupStudio(page, { business, type, code, owner = 'Test', city = 'Rabat' }) {
  await page.waitForSelector('.ks-root .ks-h', { timeout: 30000 });
  const put = (sel, v) => page.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  const stepNow = () => page.$eval('.ks-body', (b) => b.dataset.step).catch(() => '');
  const next = async () => {
    const before = await stepNow();
    for (let i = 0; i < 3; i++) {
      await page.$eval('[data-ks-next]', (b) => b.click());
      try { await page.waitForFunction((s) => { const b = document.querySelector('.ks-body'); return !b || b.dataset.step !== s; }, { timeout: 8000 }, before); return; }
      catch (_) { await sleep(300); }
    }
    const why = await page.$eval('[data-ks-err]', (e) => e.textContent).catch(() => '');
    throw new Error('the setup did not leave « ' + before + ' »' + (why ? ' · ' + why : ''));
  };
  await put('[data-ks-f="ownerName"]', owner);
  await put('[data-ks-f="bizName"]', business);
  /* The trade picked at sign-up arrives alone; « Changer » opens the whole grid. */
  if (!(await page.$(`[data-ks-trade="${type}"]`)) && (await page.$('[data-ks-trade-all]'))) await page.$eval('[data-ks-trade-all]', (b) => b.click());
  await page.waitForSelector(`[data-ks-trade="${type}"]`, { visible: true });
  await page.$eval(`[data-ks-trade="${type}"]`, (b) => b.click());
  await put('[data-ks-f="city"]', city);
  await next();                                            // -> how it works
  await next();                                            // -> team
  await page.waitForSelector('[data-ks-pin-code="0"]', { visible: true });
  await put('[data-ks-pin-code="0"]', code);
  await next();                                            // -> data
  await next();                                            // -> priorities
  await next();                                            // -> recap
  await page.$eval('[data-ks-next]', (b) => b.click());    // create
  await page.waitForSelector('.ks-done', { timeout: 30000 });
  await page.$eval('[data-ks-enter]', (b) => b.click());
  await page.waitForFunction(() => !document.querySelector('.ks-root'), { timeout: 30000 });
}
