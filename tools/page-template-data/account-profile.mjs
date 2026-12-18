/* Opened from the avatar and gear menus, never from the sidebar: the checker reaches it through its handler. */
export default {
  stores: ['cafe'],
  prepare: (page) => page.evaluate(() => { const H = window.Kiwi.handlers; H['nav-account-profile'] = H['account-profile']; }),
};
