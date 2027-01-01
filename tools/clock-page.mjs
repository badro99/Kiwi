/* A browser page living at the moment the suite is played at (tools/clock-dates.mjs, tools/clock-pin.mjs).
 * Without KIWI_PIN_SHIFT it does nothing: the page keeps the real clock. Call it before the page's first address. */
export async function pinPage(page) {
  const shift = Number(process.env.KIWI_PIN_SHIFT); if (!shift) return;
  await page.evaluateOnNewDocument((ms) => {
    const R = Date, now = () => R.now() + ms;
    window.Date = new Proxy(R, { construct: (_, a, t) => Reflect.construct(R, a.length ? a : [now()], t), apply: () => new R(now()).toString(), get: (o, k) => (k === 'now' ? now : Reflect.get(o, k)) });
  }, shift);
}
