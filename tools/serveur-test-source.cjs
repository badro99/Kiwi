// The serveur page as the VM benches run it: every serveur file in one inline script.
const source = require('./serveur-source.cjs');
const map = require('./fixtures/serveur/split.json');
module.exports = function serveurTestSource(html) {
  /* Chaque paquet cède la place à ses fichiers qui ne sont pas des parties
     (payment-support.js, en tête de app.js), et le noyau devient un script en
     ligne qui porte toute l'app : les parties, puis le noyau. */
  for (const [file, files] of Object.entries(map.bundles)) {
    const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const keep = files.filter((f) => !map.parts.includes(f)).map((f) => '<script src="' + f + '"></script>').join('');
    html = html.replace(new RegExp('<script src="' + escaped + '(?:\\?v=\\d+)?"></script>'), () => keep);
  }
  return html.replace(/<script src="assets\/serveur-app\.js\?v=\d+"><\/script>/,
    () => '<script>' + source() + '</script>');
};
