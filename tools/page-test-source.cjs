/* A page as the suites knew it: its moved-out styles and scripts back in place.
 *
 * Some pages carried thousands of lines of inline <style> and <script>. Since
 * December 2026 that code lives in its own files under assets/<page>/, loaded
 * by a plain <link rel="stylesheet"> or <script src> standing exactly where the
 * block stood. A suite that read the page to check its code would now read only
 * the markup, and its absence checks would pass for nothing.
 *
 * pageSource(page) gives back the page with each of those tags replaced by the
 * file it loads, inline, where the tag stands, keeping the tag's indentation:
 *   <indent><style>\n<file><indent></style>     <indent><script>\n<file><indent></script>
 * For a block moved whole, that is the page before the move, byte for byte
 * (checked against git at each move: every page below came back identical, except
 * kiwi-admin.html, whose script was cut into three files sharing state through
 * window.KiwiAdminConsoleKit and window.KiwiAdminConsoleCore, and the two bank
 * demos, whose identical toast now lives once in assets/demo-banking/toast.js;
 * their styles still come back identical).
 * It throws when a tag it expects is missing, so a later rename cannot
 * quietly empty the source a suite reads.
 *
 * The real page is still what the shell suites read (stamps, precache, script
 * order): only suites about the code read this. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PAGES = {
  'kiwi-admin.html': ['assets/admin/console.css', 'assets/admin/console-crm.css', 'assets/admin/console-kit.js', 'assets/admin/console-period.js', 'assets/admin/console.js', 'assets/admin/console-dossier.js'],
  'kiwi-cuisine.html': ['assets/cuisine/screen.css', 'assets/cuisine/screen.js'],
  'wallet.html': ['assets/wallet-landing/page.css', 'assets/wallet-landing/page.js'],
  'comptable.html': ['assets/comptable/portal.css', 'assets/comptable/portal.js'],
  'demoBanking.html': ['assets/demo-banking/green.css', 'assets/demo-banking/toast.js', 'assets/demo-banking/green.js'],
  'demoBankingBlue.html': ['assets/demo-banking/blue.css', 'assets/demo-banking/toast.js', 'assets/demo-banking/blue.js'],
  'brand.html': ['assets/brand-page/page.css', 'assets/brand-page/page.js'],
  'Kiwi-Brand-Identity.html': ['assets/brand-identity/page.css', 'assets/brand-identity/page.js'],
  /* A page below the root names its files as its tags do, relative to its own folder. */
  'docs/specs/kiwi-design-2027-preview.html': ['kiwi-design-2027-preview.css', 'kiwi-design-2027-preview.js'],
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pageSource(page, root = ROOT) {
  const parts = PAGES[page];
  if (!parts) throw new Error('tools/page-test-source.cjs knows no moved code for ' + page);
  let out = fs.readFileSync(path.join(root, page), 'utf8');
  for (const rel of parts) {
    const css = rel.endsWith('.css');
    const tag = css
      ? new RegExp('^([ \\t]*)<link rel="stylesheet" href="' + esc(rel) + '\\?v=\\d+" />$', 'm')
      : new RegExp('^([ \\t]*)<script src="' + esc(rel) + '\\?v=\\d+"></script>$', 'm');
    const m = out.match(tag);
    if (!m) throw new Error(page + ' no longer loads ' + rel + ' with a plain stamped tag: update tools/page-test-source.cjs');
    const name = css ? 'style' : 'script', indent = m[1];
    const body = fs.readFileSync(path.join(root, path.dirname(page), rel), 'utf8');
    out = out.slice(0, m.index) + indent + '<' + name + '>\n' + body + indent + '</' + name + '>' + out.slice(m.index + m[0].length);
  }
  return out;
}

module.exports = pageSource;
module.exports.pageSource = pageSource;
module.exports.PAGES = PAGES;
