import d from '../fixtures/page-template/pressing.mjs';
/* Inner views: the new item form, an item opened for editing, an item with sizes (the suit). */
export default { ...d, steps: ['[data-pxd-new-item]', async (page) => { await page.click('[data-pce-cancel]'); await page.click('[data-pce-item] [data-pce-toggle]'); }, '[data-pce-item="costume"] [data-pce-toggle]'] };
