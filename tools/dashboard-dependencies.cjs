/* Inspect the explicit dashboard dependency records. eager() expands only the
 * parser-time startup list; the default also includes optional first-use owners
 * for presence/ordering contracts that do not assert eager execution. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
/* Les fichiers de la seconde vague (assets/pages/dashboard-startup.js) attendent dans la page, à leur
 * place, sous cette forme : ils s'exécutent dans cet ordre, une fois l'accueil ouvert. */
const LATER = /<script type="kiwi\/later"( data-module)? data-src="([^"]+)"><\/script>/g;
const plain = html => html.replace(LATER, '<script src="$2" defer fetchpriority="low"></script>');
function eager(html) {
  // Planning imports preserve the entry position; historical order proofs compare URLs.
  // Les preuves historiques comparent le calendrier différé, pas le mode ESM.
  // L'import statique du propriétaire de file précède désormais ce même corps.
  html = html.replace(/<script type="module" defer src="assets\/live-link\.js(\?v=\d+)"><\/script>/,
    '<script defer src="assets/live-link.js$1"></script>');
  const source = read('assets/pages/dashboard-startup.js');
  return plain(html).replace(/<script src="assets\/pages\/dashboard-startup\.js(?:\?v=\d+)?"([^>]*)><\/script>/g, (_tag, attributes) => {
    let tags = '';
    const dataset = attributes.includes('data-startup="menu"') ? { startup: 'menu' } : {};
    vm.runInNewContext(source, { document: { readyState: 'loading', currentScript: { dataset }, write(value) { tags += value; } } });
    return plain(tags);
  });
}
module.exports = function dashboardDependencies(html) {
  const loader = read('assets/pages/dashboard-loader.js');
  const block = loader.match(/workspace: \{ dependencies: \[\], scripts: \[([\s\S]*?)\n    \] \}/);
  if (!block) throw new Error('Missing first-use workspace dependency list');
  const urls = [...block[1].matchAll(/'(assets\/[^']+)'/g)].map(m => m[1]);
  const tags = urls.map(url => `<script src="${url}" defer fetchpriority="low"></script>`).join('\n');
  return eager(html).replace(/(?=<script src="assets\/pages\/dashboard-loader\.js)/, tags + '\n');
};
module.exports.eager = eager;
/* Les adresses de la seconde vague, dans l'ordre d'exécution : la page, puis la liste qu'elle écrit. */
module.exports.later = function later(html) {
  const source = read('assets/pages/dashboard-startup.js');
  const all = html.replace(/<script src="assets\/pages\/dashboard-startup\.js(?:\?v=\d+)?"([^>]*)><\/script>/g, (_tag, attributes) => {
    let tags = '';
    const dataset = attributes.includes('data-startup="menu"') ? { startup: 'menu' } : {};
    vm.runInNewContext(source, { document: { readyState: 'loading', currentScript: { dataset }, write(value) { tags += value; } } });
    return tags;
  });
  return [...all.matchAll(LATER)].map(m => ({ url: m[2], module: !!m[1] }));
};
/* La première vague s'exécute seule, avant l'ouverture : la liste de ce qu'un de ses fichiers lirait en se
 * chargeant et que seule la seconde vague définit (vide, sinon la page casse). `parsed` : adresse → analyse. */
module.exports.readTooEarly = function readTooEarly(parsed, html) {
  const late = new Set(module.exports.later(html).map(({ url }) => url)), first = new Set(), after = new Map(), out = [];
  for (const [url, { definitions }] of parsed) for (const name of definitions) late.has(url) ? after.set(name, url) : first.add(name);
  for (const [url, { reads }] of parsed) if (!late.has(url)) for (const [name, eager] of reads) {
    if (eager && after.has(name) && !first.has(name)) out.push(url + ' lit ' + name + ' en se chargeant, ' + after.get(name) + ' ne le définit qu\'en seconde vague');
  }
  return out;
};

// The home entry uses the same parser-time scheduling contract as startup.
// Expand separately so historical shell-count proofs still count their own tags.
module.exports.home = function home(html) {
  let tags = '';
  vm.runInNewContext(read('assets/daterange/renderers.js'), { window: {}, document: {
    readyState: 'loading', write(value) { tags += value; },
  } });
  return html.replace(/(<script src="assets\/daterange\/renderers\.js(?:\?v=\d+)?"><\/script>)/, '$1\n' + tags);
};
