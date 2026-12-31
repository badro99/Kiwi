import { hotelC1Source, hotelC1 } from './hotel-c1-source.mjs';
/* Les anciens tests extraient des fonctions dans leur portée lexicale d'origine.
 * Toujours lire les corps de production, jamais l'archive de référence. */
import fs from 'node:fs';
import splitFunctions from './split-functions.cjs';
const liveRead = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const read = hotelC1Source;
export const hotelParts = JSON.parse(read('tools/fixtures/hotel/split-2.json'));
export const hotelSections = JSON.parse(read('tools/fixtures/hotel/split-3.json'));
export const hotelFiles = ['assets/hotel-language.js', ...hotelParts.parts.map(p => p.file), ...hotelSections.parts.map(p => p.file), ...hotelC1.parts.filter(p => p.file !== 'assets/hotel/model.js').map(p => p.file), 'assets/hotel.js'];
/* Les échappements posés après la découpe (revue CodeRabbit, 10 déc. 2026) sont listés
 * dans split-2.json, en coordonnées du corps d'origine : chacun doit tomber sur le texte
 * d'origine. Rend le corps tel qu'il vit, à partir du corps d'origine. */
export function escapedBody(f, body) {
  for (const m of [...(f.mutations || [])].sort((a,b) => b.start-a.start)) {
    if (body.slice(m.start, m.start + m.original.length) !== m.original) throw new Error('Hotel part escape not anchored on the original text: ' + f.name);
    body = body.slice(0,m.start) + m.replacement + body.slice(m.start + m.original.length);
  }
  return body;
}
export function hotelCoreSource() {
  let core = read('assets/hotel.js');
  if (!core.includes(hotelSections.bind)) throw new Error('Hotel section binding changed');
  core = core.replace(hotelSections.bind, '');
  for (const part of hotelSections.parts) {
    const source = read(part.file);
    if (!source.startsWith(part.prefix) || !source.endsWith(part.suffix)) throw new Error('Hotel section wrapper changed: ' + part.file);
    for (const f of part.fragments) {
      let body = part.file === 'assets/hotel/views.js' ? splitFunctions.declaration(source, f.name) : source.slice(f.offset, f.offset + f.length);
      let delta = 0;
      const inverse = [...f.mutations].sort((a,b) => a.start - b.start).map(m => { const start = m.start + delta; delta += m.replacement.length - m.original.length; return { ...m, start }; });
      for (const m of inverse.reverse()) {
        if (body.slice(m.start, m.start + m.replacement.length) !== m.replacement) throw new Error('Hotel live state accessor changed');
        body = body.slice(0,m.start) + m.original + body.slice(m.start + m.replacement.length);
      }
      if (!core.includes(f.replacement)) throw new Error('Hotel section forwarding changed');
      core = core.replace(f.replacement, body);
    }
  }
  return core;
}
/* Les règles de la note vivent hors de la découpe : un test qui déplace un client ou solde un départ les charge avant le cœur. */
/* Le texte d'avant la découpe n'a pas le passage vers les sections (hotel-core/bridge.js) : ces épreuves le reçoivent avec la règle. */
export const hotelBills = () => liveRead('assets/hotel/bills.js') + "\nvar hotelSection = (name) => (hotelSection.made ||= {})[name] ||= window.__kiwiHotelSections[name] ? window.__kiwiHotelSections[name]() : new Proxy({}, { get: () => () => '' });\n";
export function hotelTestSource() {
  /* Modules d'appoint chargés à la demande (hors chaîne de découpe) : le mode runtime les lit tels quels. */
  if (process.env.KIWI_HOTEL_TEST_RUNTIME === '1') return [...hotelFiles.slice(0, -1), 'assets/hotel/page-actions.js', 'assets/hotel/demo-cards.js', 'assets/hotel/head-actions.js', 'assets/hotel/rack-toolbar.js', 'assets/hotel.js'].map(liveRead).join('\n');
  const map = JSON.parse(read('tools/fixtures/hotel/split.json'));
  const language = read('assets/hotel-language.js');
  if (!language.startsWith(map.prefix) || !language.endsWith(map.suffix)) throw new Error('Hotel language wrapper changed');
  let core = hotelCoreSource();
  if (!core.includes(hotelParts.bind)) throw new Error('Hotel namespace binding changed');
  core = core.replace(hotelParts.bind, '');
  for (const part of hotelParts.parts) {
    const source = read(part.file);
    if (!source.startsWith(part.prefix) || !source.endsWith(part.suffix)) throw new Error('Hotel part wrapper changed: ' + part.file);
    for (const f of part.fragments) {
      if (!core.includes(f.replacement)) throw new Error('Hotel forwarding function changed: ' + f.name);
      let body = part.file === 'assets/hotel/views.js' ? splitFunctions.declaration(source, f.name) : source.slice(f.offset, f.offset + f.length);
      /* Échappements posés après la découpe (revue CodeRabbit, 10 déc. 2026) : chacun est
         listé dans split-2.json, en coordonnées du corps d'origine, et retiré ici. */
      let delta = 0;
      const inverse = [...(f.mutations || [])].sort((a,b) => a.start - b.start).map(m => { const start = m.start + delta; delta += m.replacement.length - m.original.length; return { ...m, start }; });
      for (const m of inverse.reverse()) {
        if (body.slice(m.start, m.start + m.replacement.length) !== m.replacement) throw new Error('Hotel part escape changed: ' + f.name);
        body = body.slice(0,m.start) + m.original + body.slice(m.start + m.replacement.length);
      }
      core = core.replace(f.replacement, body);
    }
  }
  if (!core.includes(map.replacement)) throw new Error('Hotel language binding changed');
  return core.replace(map.replacement, language.slice(map.prefix.length, -map.suffix.length));
}
