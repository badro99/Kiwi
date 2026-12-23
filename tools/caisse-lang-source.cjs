/* La langue de la caisse tient en deux fichiers depuis le 24 déc. 2026 : les mots
 * (assets/caisse-lang-words.js, demandés seulement par une caisse en anglais ou en
 * arabe) et le moteur (assets/caisse-lang.js). Un banc qui lit ou exécute « la langue
 * de la caisse » prend les deux, dans l'ordre de la page. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', 'assets', file), 'utf8');
module.exports = () => read('caisse-lang.js') + '\n' + read('caisse-lang-words.js');
