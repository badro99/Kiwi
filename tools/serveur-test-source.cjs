// Rebuild the original classic-script position for source assertions and VM extraction.
const source = require('./serveur-source.cjs');
const map = require('./fixtures/serveur/split.json');
module.exports = function serveurTestSource(html) {
  /* La page d'avant la découpe : payment-support.js à la place du paquet app.js
     (qui le porte en tête), plus de service.js, et le noyau reconstitué. */
  const bundles = map.bundles || { [map.bundle]: [] };
  for (const [file, files] of Object.entries(bundles)) {
    const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const keep = files.filter((f) => !map.parts.includes(f)).map((f) => '<script src="' + f + '"></script>').join('');
    html = html.replace(new RegExp('<script src="' + escaped + '(?:\\?v=\\d+)?"></script>'), () => keep);
  }
  return html.replace(/<script src="assets\/serveur-app\.js\?v=\d+"><\/script>/,
    () => '<script>' + source() + '</script>');
};
