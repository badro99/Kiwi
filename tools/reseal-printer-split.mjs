// Scelle de nouveau la preuve de découpe des transports d'impression : à lancer après un
// changement VOULU de assets/printer-bridge.js ou assets/printer/transports.js, ou après une
// fusion de deux branches qui les touchent (les deux fichiers scellés entrent toujours en conflit :
// garder l'un ou l'autre, puis relancer ceci). tools/printer-transports-split-test.mjs la relit.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import printerSource from './printer-test-source.cjs';
const dir = 'tools/fixtures/printer/transports/';
const map = JSON.parse(fs.readFileSync(dir + 'split.json', 'utf8'));
const lines = (text) => new Set(text.split('\n'));
const before = lines(gunzipSync(fs.readFileSync(dir + 'original.js.gz')).toString()), source = printerSource(), now = lines(source);
map.sha256 = createHash('sha256').update(source).digest('hex');
fs.writeFileSync(dir + 'original.js.gz', gzipSync(source, { level: 9 }));
fs.writeFileSync(dir + 'split.json', JSON.stringify(map, null, 2) + '\n');
console.log(`impression · preuve rescellée : ${[...now].filter((l) => !before.has(l)).length} lignes nouvelles, ${[...before].filter((l) => !now.has(l)).length} retirées`);
