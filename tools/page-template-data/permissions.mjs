/* Opened from the team page ("Droits") and from the staff profile, never from the sidebar. All names invented. */
const ALL = ['sales.discount', 'sales.refund', 'sales.cancel', 'money.cash', 'money.close-day', 'stock.adjust', 'stock.count', 'customers.edit', 'catalog.edit', 'suppliers.edit', 'purchases.create', 'stock.receive', 'stock.value'];
const staff = (key, name, role, preset, perms, extra) => Object.assign({ key, name, role, preset, perms, today: perms, proposed: perms, defaultPreset: preset }, extra || {});
export default {
  stores: ['cafe'],
  routes: {
    'GET /api/permissions': {
      ok: true, configured: true, readOnly: false, freeDiscountPct: 10, heldCount: 1, unauthorizedWeek: 2,
      staff: [
        staff('staff:a1', 'Imane Berrada', 'Responsable', 'manager', ALL),
        staff('staff:a2', 'Othmane Lahlou-Benchekroun-Tazi', 'Caissier', 'cashier', ['customers.edit', 'money.cash', 'money.close-day', 'stock.count']),
        staff('staff:a3', 'Yasmine Ouazzani', 'Serveuse', 'server', ['customers.edit']),
        staff('staff:a4', 'Karim Sefrioui', 'Magasinier', 'stock', ['stock.adjust', 'stock.count', 'stock.receive'], { held: true, heldPerms: ['stock.count'], heldBy: { kind: 'account', reason: 'added' } }),
      ],
      audit: [
        { id: 'e1', ts: Date.now() - 3600000, subject: 'staff:a2', subjectLabel: 'Othmane Lahlou-Benchekroun-Tazi', change: { kind: 'preset', preset: 'cashier', presetBefore: 'server', added: ['money.cash'], removed: [] }, undoable: true },
        { id: 'e2', ts: Date.now() - 7200000, subject: 'staff:a3', subjectLabel: 'Yasmine Ouazzani', change: { kind: 'unauthorized', permission: 'sales.refund', amountCents: 12000, claimed: 'Yasmine' } },
      ],
    },
  },
  prepare: (page) => page.evaluate(() => { window.KiwiCloudDoc = window.KiwiCloudDoc || {}; window.KiwiCloudDoc.currentSlug = () => 'demo-cafe'; }),
};
