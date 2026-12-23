import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { applyPricing, pricingCopy, pricingFlight } from './landing-pricing.mjs';
import { rewrite } from './landing-rewrite.mjs';
import { selfHostFonts } from './landing-fonts.mjs';
import { homeContent, ctaHtml, ctaFlight, textsHtml, textsFlight, arabicFixes, applyJsonLd, headerLocale, patchMainChunk, patchHeaderChunk, mapFlight } from './landing-home.mjs';

// Since 5 Dec 2026 fr/, en/ and ar/ (and the root copy of /fr/) are the static
// site built by tools/build-site.mjs. This script only rebuilds de, es, it and
// nl, from the original English Next export kept as their source in
// content/landing-next/en/ (not served: the middleware gates /content/).
const NEXT_EN = 'content/landing-next/en';
const pageDir = locale => (locale === 'en' ? NEXT_EN : locale);

// Keep the hydrated CTA in sync with the generated HTML and selected period.
const oldPricingChunk = fs.readdirSync('_next/static/chunks').find(name => /^2c2tj5hx4r2-w-[0-9a-f]{8}\.js$/.test(name));
let pricingChunk = '_next/static/chunks/' + oldPricingChunk;
// Signup stays in the same tab (back returns to the plans); WhatsApp keeps its new tab.
// Ultra talks to an advisor first (owner ruling, 4 Nov): its card carries a prefilled
// WhatsApp message instead of a signup plan. One rewrite per card href, so the step
// recognises its own output when the generator runs again.
fs.writeFileSync(pricingChunk, rewrite(fs.readFileSync(pricingChunk, 'utf8'),
  'href:r.DEMO_HREF+(tier.name==="Plus"?"?text=plus":"")',
  'href:tier.signupPlan?"/dashboard.html?plan="+tier.signupPlan+"&period="+(annual?"annual":"monthly"):tier.contactMessage?"https://wa.me/212624495159?text="+encodeURIComponent(tier.contactMessage):r.DEMO_HREF',
  'pricing CTA href'
));
fs.writeFileSync(pricingChunk, rewrite(fs.readFileSync(pricingChunk, 'utf8'),
  ':r.DEMO_HREF,target:"_blank",',
  ':r.DEMO_HREF,target:tier.signupPlan?void 0:"_blank",',
  'pricing CTA target'
));
// Arabic groups thousands with the narrow no-break space the page uses elsewhere
// (« 26 958 درهم »), not the Latin comma (« 1,188 درهم », audit 14).
fs.writeFileSync(pricingChunk, rewrite(fs.readFileSync(pricingChunk, 'utf8'), 'en:",",ar:",",', 'en:",",ar:"\u202f",', 'Arabic thousands separator'));

fs.writeFileSync(pricingChunk, patchMainChunk(fs.readFileSync(pricingChunk, 'utf8')));

const pricingCode = fs.readFileSync(pricingChunk);
const pricingName = '2c2tj5hx4r2-w-' + createHash('sha256').update(pricingCode).digest('hex').slice(0, 8) + '.js';
if (pricingName !== oldPricingChunk) {
  fs.renameSync(pricingChunk, '_next/static/chunks/' + pricingName);
  pricingChunk = '_next/static/chunks/' + pricingName;
  for (const dir of [NEXT_EN]) {
    for (const name of fs.readdirSync(dir).filter(name => /\.(html|txt)$/.test(name))) {
      const file = dir + '/' + name;
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll(oldPricingChunk, pricingName));
    }
  }
}

// The header chunk: demo links carry a message in the page language, the phone
// menu lists all seven languages. Content-hashed like the pricing chunk.
const oldHeaderChunk = fs.readdirSync('_next/static/chunks').find(name => /^216g4fzfwrgwn(?:-[0-9a-f]{8})?\.js$/.test(name));
let headerChunk = '_next/static/chunks/' + oldHeaderChunk;
fs.writeFileSync(headerChunk, patchHeaderChunk(fs.readFileSync(headerChunk, 'utf8')));
const headerName = '216g4fzfwrgwn-' + createHash('sha256').update(fs.readFileSync(headerChunk)).digest('hex').slice(0, 8) + '.js';
if (headerName !== oldHeaderChunk) {
  fs.renameSync(headerChunk, '_next/static/chunks/' + headerName);
  headerChunk = '_next/static/chunks/' + headerName;
  for (const dir of [NEXT_EN]) {
    for (const name of fs.readdirSync(dir).filter(name => /\.(html|txt)$/.test(name))) {
      const file = dir + '/' + name;
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll(oldHeaderChunk, headerName));
    }
  }
}

// Copy, CTA and structured-data pass over one built locale (see landing-home.mjs).
// First over the English source, again over it and de, es, it, nl at the end.
function polishLocale(locale, { texts = false } = {}) {
  const page = `${pageDir(locale)}/index.html`;
  let html = fs.readFileSync(page, 'utf8');
  if (texts) {
    html = textsHtml(html, locale);
    if (locale === 'ar') html = arabicFixes(html, true);
    html = mapFlight(html, flight => textsFlight(flight, locale));
  }
  html = headerLocale(ctaHtml(html, locale), locale);
  html = mapFlight(html, flight => ctaFlight(flight, locale));
  html = applyJsonLd(html, locale);
  html = rewrite(html.replace(/<link rel="stylesheet" href="\/assets\/landing-home\.css[^"]*"\/>/g, ''), '</head>', `<link rel="stylesheet" href="${assetUrl('assets/landing-home.css')}"/></head>`, 'head end (landing-home.css)');
  fs.writeFileSync(page, html);
  if (!texts) return;
  for (const name of fs.existsSync(pageDir(locale)) ? fs.readdirSync(pageDir(locale)).filter(name => name.endsWith('.txt')) : []) {
    const path = `${pageDir(locale)}/${name}`;
    let flight = fs.readFileSync(path, 'utf8');
    flight = textsFlight(flight, locale);
    if (locale === 'ar') flight = arabicFixes(flight, false);
    fs.writeFileSync(path, ctaFlight(flight, locale, false));
  }
}

for (const locale of ['en']) {
  const page = `${pageDir(locale)}/index.html`;
  fs.writeFileSync(page, applyPricing(fs.readFileSync(page, 'utf8'), locale));
  for (const name of fs.readdirSync(pageDir(locale)).filter(name => name.endsWith('.txt'))) {
    const path = `${pageDir(locale)}/${name}`;
    fs.writeFileSync(path, pricingFlight(fs.readFileSync(path, 'utf8'), locale));
  }
}

const stampManifest = JSON.parse(fs.readFileSync('tools/asset-stamps.json', 'utf8'));
const assetUrl = file => '/' + file + (stampManifest[file] ? '?v=' + stampManifest[file].v : '');
// The compiled English page gets the copy, CTA and structured-data pass first:
// de, it, nl and es are built from it below.
polishLocale('en', { texts: true });
const sourcePath = `${NEXT_EN}/index.html`;
const localePaths = ['de/index.html', 'it/index.html', 'nl/index.html'];
const source = fs.readFileSync(sourcePath, 'utf8');
const ogLocales = { fr: 'fr_MA', en: 'en_US', ar: 'ar_MA', de: 'de_DE', it: 'it_IT', nl: 'nl_NL', es: 'es_ES' };
const ogHead = (html, locale) => html.replace(/<meta property="og:locale:alternate" content="[^"]*"\/>/g, '').replace('</head>', Object.entries(ogLocales).filter(([code]) => code !== locale).map(([, value]) => `<meta property="og:locale:alternate" content="${value}"/>`).join('') + '</head>');

function visibleText(html) {
  const withoutRuntime = html
    .replace(/<section id="pricing"[\s\S]*?<\/section>/, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, '');
  return [...withoutRuntime.matchAll(/>([^<>]+)</g)]
    .map(match => match[1].trim())
    .filter(Boolean);
}

const sourceText = visibleText(source);
const dictionaries = {};

// The snapshot claimed end-to-end encryption. Kiwi encrypts in transit and at
// rest, and Kiwi IQ reads figures on the server, which end-to-end would rule
// out (2026-10-12). The snapshot is read with the accurate sentence.
const encryptionClaim = {
  de: ['End-to-End-Verschlüsselung, kein Weiterverkauf', 'Verschlüsselung während der Übertragung und im Ruhezustand, kein Weiterverkauf'],
  it: ['Crittografia end-to-end, nessuna rivendita', 'Crittografia in transito e a riposo, nessuna rivendita'],
  nl: ['End-to-end-codering, geen doorverkoop', 'Versleuteling tijdens transport en in rust, geen doorverkoop'],
};
// Product names (Kiwi Basic, Pro, Ultra, Ultimate), the currency code and the
// French dish names of the QR menu demo stay as written; "Thé à la menthe" is
// the French sample beside its translations, so it stays French everywhere.
// Keys holding {total} are templates: the runtime matches the rendered number.
const keep = { 'Basic': null, 'Plus': null, 'Pro': null, 'Ultra': null, 'Ultimate': null, 'Thé': null, 'menthe': null };
const corrections = {
  de: { ...keep,
    '68 MAD': '68 MAD',
    'Mar': 'Mär', 'Feb': 'Feb',
    'Cash': 'Bargeld', 'Takeaway': 'Zum Mitnehmen', 'Dining room': 'Gastraum',
    'Goals by service': 'Ziele nach Service',
    'Eighteen trades': 'Achtzehn Branchen', 'Your trade already has its screen.': 'Ihre Branche hat bereits ihren Bildschirm.',
    'Kiwi till': 'Kiwi Kasse', 'Table 4 · 2 covers': 'Tisch 4 · 2 Gedecke',
    'Stock': 'Lager', 'Stock that tells the truth': 'Ein Lager, das die Wahrheit sagt',
    'Your numbers stay yours.': 'Ihre Zahlen bleiben Ihre.',
    'Sucre': 'Zucker', 'Café': 'Kaffee', 'Poulet': 'Hähnchen', 'Riz': 'Reis', 'Avocat': 'Avocado',
    'Proof': 'Belege', 'Cookies': 'Cookies',
    '15 days free, then {total} MAD, billed once a year.': '15 Tage kostenlos, danach {total} MAD, einmal jährlich abgerechnet.',
  },
  it: { ...keep,
    '26,958 MAD': '26.958 MAD', '68 MAD': '68 MAD', '12,324 MAD': '12.324 MAD', '18 MAD': '18 MAD', 'MAD this month': 'MAD questo mese',
    '398,000 MAD Cards': '398.000 MAD Carte',
    'Jan': 'Gen', 'Feb': 'Feb', 'Mar': 'Mar', 'Apr': 'Apr', 'May': 'Mag', 'Jun': 'Giu', 'Jul': 'Lug', 'Aug': 'Ago', 'Sep': 'Set', 'Oct': 'Ott', 'Nov': 'Nov', 'Dec': 'Dic',
    'Revenue': 'Ricavi', 'Dining room': 'Sala', 'Goals by service': 'Obiettivi per servizio',
    'Eighteen trades, one till': 'Diciotto mestieri, una sola cassa', 'Your trade already has its screen.': 'Il tuo mestiere ha già il suo schermo.',
    'Kiwi till': 'Cassa Kiwi', 'Table 4 · 2 covers': 'Tavolo 4 · 2 coperti', 'Tables, slots, confirmations': 'Tavoli, fasce orarie, conferme',
    'Stock': 'Magazzino', 'Stock that tells the truth': 'Un magazzino che dice la verità',
    'Live': 'Dal vivo', 'Clock-in': 'Timbratura',
    'Sucre': 'Zucchero', 'Café': 'Caffè', 'Poulet': 'Pollo', 'Riz': 'Riso', 'Avocat': 'Avocado',
    'Cookies': 'Cookie',
    '15 days free, then {total} MAD, billed once a year.': "15 giorni gratuiti, poi {total} MAD, fatturati una volta all'anno.",
  },
  nl: { ...keep,
    'Jan': 'jan', 'Feb': 'feb', 'Mar': 'mrt', 'Apr': 'apr', 'May': 'mei', 'Jun': 'jun', 'Jul': 'jul', 'Aug': 'aug', 'Sep': 'sep', 'Oct': 'okt', 'Nov': 'nov', 'Dec': 'dec',
    'Home': 'Start', 'Revenue': 'Omzet', 'On premises': 'Ter plaatse', 'Dining room': 'Zaal', 'Goals by service': 'Doelen per service',
    'Eighteen trades': 'Achttien branches', 'Eighteen trades, one till': 'Achttien branches, één kassa', 'Your trade already has its screen.': 'Uw branche heeft al een eigen scherm.',
    'Kiwi till': 'Kiwi-kassa', 'Table 4 · 2 covers': 'Tafel 4 · 2 couverts',
    'Stock that tells the truth': 'Voorraad die de waarheid vertelt',
    'Your numbers stay yours.': 'Uw cijfers blijven van u.',
    'The till, live': 'De kassa, live',
    'Sucre': 'Suiker', 'Café': 'Koffie', 'Poulet': 'Kip', 'Riz': 'Rijst', 'Avocat': 'Avocado',
    'Cookies': 'Cookies',
    '15 days free, then {total} MAD, billed once a year.': '15 dagen gratis, daarna {total} MAD, eenmaal per jaar gefactureerd.',
  },
};
// Words the machine alignment got wrong, and English left in graphics, live in
// content/landing-home.json. A key is the English text as the polished en page
// has it; "~prefix" names a long sentence by its unique beginning.
const allNodes = [...source.matchAll(/>([^<>]+)</g)].map(match => match[1].trim()).filter(Boolean);
const rawText = value => value.replace(/&/g, '&amp;');
const resolveHomeKey = key => {
  if (!key.startsWith('~')) return key;
  const hits = [...new Set(allNodes.filter(node => node.startsWith(rawText(key.slice(1)))))];
  if (hits.length !== 1) throw new Error(`landing-home: "${key}" matches ${hits.length} sentences of the English page`);
  return hits[0];
};
const homeKey = entry => resolveHomeKey(entry.to.en || entry.en);
for (const locale of ['de', 'it', 'nl']) {
  for (const entry of homeContent.texts) if (entry.to[locale]) corrections[locale][rawText(homeKey(entry))] = rawText(entry.to[locale]);
}
// Article before the brand and car-dashboard words the aligner produced.
const tidyValue = (locale, value) => ({
  it: v => v.replace(/\b(?:sul|nel|dal|al|del|il|col) Kiwi\b/g, m => ({ sul: 'su', nel: 'in', dal: 'da', al: 'a', del: 'di', il: '', col: 'con' })[m.split(' ')[0]] + ' Kiwi').replace(/ {2}/g, ' ').replace(/^ Kiwi/, 'Kiwi').replace(/\bcruscotto\b/gi, 'dashboard'),
  de: v => v.replace(/Armaturenbrett/g, 'Dashboard'),
  nl: v => v,
})[locale](value);
for (const localePath of localePaths) {
  const locale = localePath.split('/')[0];
  // The first localization commit contains the original locale copy. Read
  // that immutable snapshot so repeated rebuilds never translate translations.
  // The old snapshot's entry price is normalized before aligning hero copy;
  // pricing itself comes entirely from content/landing-pricing.json.
  let translated = execFileSync('git', ['show', `bf309397:${localePath}`], { encoding: 'utf8' })
    .replace(/\b249((?:<!-- --> <!-- -->|\s*)(?:MAD|درهم))/g, '150$1');
  const [claimWas, claimIs] = encryptionClaim[locale];
  if (!translated.includes(claimWas)) throw new Error(`${localePath}: encryption claim not found in snapshot`);
  translated = translated.replace(claimWas, claimIs).replace(/\b199(?=\s*MAD)/g, '150');
  const translatedText = visibleText(translated);
  if (translatedText.length !== sourceText.length) {
    throw new Error(`${localePath}: expected ${sourceText.length} text nodes, found ${translatedText.length}`);
  }

  const replacements = new Map();
  sourceText.forEach((english, index) => {
    const localized = translatedText[index];
    if (english !== localized && !replacements.has(english)) replacements.set(english, localized);
  });
  // The snapshot is machine translated and took several words in the wrong
  // sense (2026-10-12): the currency MAD as "mad", the French dish name "Thé"
  // as an article, the tier names as adjectives, "till" as a preposition,
  // "stock" as a share, "Mar" and "May" as a verb. Corrections win over the
  // alignment; null keeps the source text as it is written.
  for (const [english, localized] of Object.entries(corrections[locale])) {
    if (!english.includes('{total}') && !(english in keep) && !allNodes.includes(english) && !source.includes(english)) throw new Error(`${localePath}: correction for missing text "${english}"`);
    if (localized === null) replacements.delete(english);
    else replacements.set(english, localized);
  }
  dictionaries[locale] = Object.fromEntries([...replacements].map(([key, value]) => [key, tidyValue(locale, value)]));

  // React re-renders <html> from the Flight payload after a hydration
  // mismatch; an English lang there undid the static one (23 Oct 2026).
  const output = rewrite(rewrite(source, '<html lang="en" dir="ltr">', `<html lang="${locale}" dir="ltr">`, 'html lang'),
      '\\"html\\",null,{\\"lang\\":\\"en\\"', `\\"html\\",null,{\\"lang\\":\\"${locale}\\"`, 'Flight html lang')
    .split('https://kiwi-os.com/en/').join(`https://kiwi-os.com/${locale}/`)
    .replace(`hrefLang="en" href="https://kiwi-os.com/${locale}/"`, 'hrefLang="en" href="https://kiwi-os.com/en/"')
    .replace(`\\"hrefLang\\":\\"en\\",\\"href\\":\\"https://kiwi-os.com/${locale}/\\"`, `\\"hrefLang\\":\\"en\\",\\"href\\":\\"https://kiwi-os.com/en/\\"`)
    .replace('</body>', `<script src="${assetUrl('assets/landing-runtime-translations.js')}" defer></script></body>`);
  if (!output.includes('landing-runtime-translations.js')) throw new Error('rebuild-landing-locales: </body> not found in ' + localePath);
  fs.writeFileSync(localePath, applyPricing(ogHead(output, locale), locale));
}

// Spanish copy is agent-edited; native-speaker review is pending.
const esDictionary = JSON.parse(fs.readFileSync('content/landing-es.json', 'utf8'));
dictionaries.es = esDictionary;
function pricingStrings(source, translated, dictionary) {
  if (typeof source === 'string') { dictionary[source] = translated; return; }
  if (source && typeof source === 'object') for (const key of Object.keys(source)) pricingStrings(source[key], translated[key], dictionary);
}
for (const locale of Object.keys(dictionaries)) pricingStrings(pricingCopy.en, pricingCopy[locale], dictionaries[locale]);
const decode = value => value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, '\u00a0').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
const normalizeKey = value => decode(value).replace(/\u00a0/g, ' ').trim();
for (const entry of homeContent.texts) if (entry.to.es) esDictionary[normalizeKey(homeKey(entry))] = entry.to.es;
const escape = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The German, Italian and Dutch dictionaries are keyed by the raw text nodes
// of the English page (entities undecoded) and hold machine-aligned raw text.
// The static pass compares decoded text and escapes what it writes, so decode
// both sides once. Templates ({total}) stay a runtime concern.
const staticDictionary = locale => {
  if (locale === 'es') return esDictionary;
  const out = {};
  for (const [english, localized] of Object.entries(dictionaries[locale])) {
    if (english.includes('{total}')) continue;
    const key = normalizeKey(english);
    const value = decode(localized);
    if (key && value && key !== value.trim()) out[key] = value;
  }
  return out;
};

// Serve each locale's own words in the HTML itself (title, meta, nav, H1, the
// dashboard mock), not only through the runtime dictionary: crawlers and
// no-JS readers got English for German, Italian and Dutch until now.
// Clone only the landing's client components. Translate their exact string
// literals too: static HTML alone disagrees with React on its first render.
// Content-addressed URLs keep these locale-specific exports cache-safe.
async function buildStaticLocale(locale, dict, { cloneUnchanged = false, nutrition = false, stylesheet = '' } = {}) {
  const lookup = value => dict[normalizeKey(value)];
  const clientPaths = ['/' + headerChunk, '/' + pricingChunk];
  const scriptPaths = new Map();
  fs.mkdirSync(`${locale}/chunks`, { recursive: true });
  for (const clientPath of clientPaths) {
    const original = fs.readFileSync(clientPath.slice(1), 'utf8');
    let localized = original.replace(/"(?:[^"\\]|\\.)*"/g, literal => {
      let value;
      try { value = JSON.parse(literal); } catch { return literal; }
      const translated = lookup(value);
      return translated ? JSON.stringify(value.replace(value.trim(), translated)) : literal;
    });
    if (nutrition && clientPath.includes('2c2tj5hx4r2-w')) localized = localized.replace(/\{k:"([PGL])",v:(\d+),cls:/g, (_, key, amount) => `{k:${JSON.stringify(dict['nutrition.' + key])},v:${amount},cls:`);
    if (localized === original && !cloneUnchanged) continue;
    const { createHash } = await import('node:crypto');
    const hash = createHash('sha256').update(localized).digest('hex').slice(0,16);
    const outputPath = `/${locale}/chunks/${clientPath.split('/').pop().replace('.js', '')}-${hash}.js`;
    scriptPaths.set(clientPath, outputPath);
    fs.writeFileSync(outputPath.slice(1), localized);
  }

  for (const name of fs.readdirSync(`${locale}/chunks`)) {
    if (/^(?:216g4fzfwrgwn|2c2tj5hx4r2-w)(?:-[0-9a-f]{8})?-[0-9a-f]{16}\.js$/.test(name) && ![...scriptPaths.values()].includes(`/${locale}/chunks/${name}`)) fs.unlinkSync(`${locale}/chunks/${name}`);
  }

  // Translate text, descriptive attributes and metadata, including French source
  // strings. Entity-decoded keys are shared by HTML, Flight and runtime DOM nodes.
  let output = source.replace(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>)|>([^<>]+)</gi, (match, runtime, text) => {
    if (runtime) return runtime;
    const trimmed = text.trim();
    const translated = lookup(trimmed);
    return translated ? '>' + text.replace(trimmed, escape(translated)) + '<' : match;
  });
  output = output.replace(/\b(aria-label|alt|placeholder|title|content)="([^"]*)"/g, (match, attr, value) => {
    const translated = lookup(value);
    return translated ? `${attr}="${escape(translated)}"` : match;
  });
  if (nutrition) output = output.replace(/(<span class="kw-nut-lbl\b[^>]*>[\s\S]*?<\/span>)([PGL])(?=<!--)/g, (_, prefix, key) => prefix + dict['nutrition.' + key]);
  output = rewrite(output, '<html lang="en" dir="ltr">', `<html lang="${locale}" dir="ltr">`, 'html lang (' + locale + ')');

  // Flight is a JSON string containing line-delimited React records. Decode both
  // layers rather than substituting fragments of escaped source text.
  function translateRecord(value) {
    if (typeof value === 'string') { const translated = lookup(value); return translated ? value.replace(value.trim(), translated) : value; }
    if (Array.isArray(value)) return value.map(translateRecord);
    if (nutrition && value?.className?.includes('kw-nut-lbl') && Array.isArray(value.children)) value = { ...value, children: value.children.map(child => typeof child === 'string' && dict['nutrition.' + child] ? dict['nutrition.' + child] : child) };
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, key === 'lang' && child === 'en' ? locale : translateRecord(child)]));
    return value;
  }
  const flightPattern = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
  const flight = [...output.matchAll(flightPattern)].map(match => JSON.parse(match[1])).join('');
  // Flight also has length-prefixed T records with no trailing newline. Consume
  // their UTF-8 byte length before parsing the next JSON record.
  const flightBytes = Buffer.from(flight);
  let cursor = 0;
  let translatedFlight = '';
  while (cursor < flightBytes.length) {
    const remaining = flightBytes.subarray(cursor).toString();
    const textRecord = remaining.match(/^([0-9a-f]+):T([0-9a-f]+),/);
    if (textRecord) {
      const headerLength = Buffer.byteLength(textRecord[0]);
      const length = parseInt(textRecord[2], 16);
      const text = flightBytes.subarray(cursor + headerLength, cursor + headerLength + length).toString();
      const localized = lookup(text) || text;
      translatedFlight += `${textRecord[1]}:T${Buffer.byteLength(localized).toString(16)},${localized}`;
      cursor += headerLength + length;
      continue;
    }
    const newline = flightBytes.indexOf(10, cursor);
    const end = newline < 0 ? flightBytes.length : newline;
    const line = flightBytes.subarray(cursor, end).toString();
    const record = line.match(/^([0-9a-f]+:)(.*)$/);
    try { translatedFlight += record ? record[1] + JSON.stringify(translateRecord(JSON.parse(record[2]))) : line; }
    catch { translatedFlight += line; }
    if (newline >= 0) translatedFlight += '\n';
    cursor = end + (newline < 0 ? 0 : 1);
  }
  let wroteFlight = false;
  output = output.replace(flightPattern, () => {
    if (wroteFlight) return '';
    wroteFlight = true;
    return `self.__next_f.push([1,${JSON.stringify(translatedFlight)}])`;
  });
  // Replace self-referential metadata only; EN guides remain an intentional fallback.
  output = output.replace(/https:\/\/kiwi-os\.com\/en\/(?!(?:guides\/))/g, `https://kiwi-os.com/${locale}/`);
  output = output.replace(`hrefLang="en" href="https://kiwi-os.com/${locale}/"`, 'hrefLang="en" href="https://kiwi-os.com/en/"');
  output = output.replaceAll(`\\"hrefLang\\":\\"en\\",\\"href\\":\\"https://kiwi-os.com/${locale}/\\"`, '\\"hrefLang\\":\\"en\\",\\"href\\":\\"https://kiwi-os.com/en/\\"');
  output = output.replaceAll('en_US', ogLocales[locale]);
  if (locale === 'es') {
    const { createHash: hashOG } = await import('node:crypto');
    const spanishOGHash = hashOG('sha256').update(fs.readFileSync('es/opengraph-image')).digest('hex').slice(0,16);
    output = output.replace(/(https:\/\/kiwi-os\.com\/es\/opengraph-image)\?[^"\\]+/g, '$1?' + spanishOGHash);
  } else {
    // Only es/, fr/, en/ and ar/ ship a rendered social image; the others
    // pointed at a /<locale>/opengraph-image that does not exist.
    output = output.replaceAll(`https://kiwi-os.com/${locale}/opengraph-image`, 'https://kiwi-os.com/en/opengraph-image');
  }
  for (const [original, localized] of scriptPaths) output = output.replaceAll(original, localized);
  output = rewrite(output, '</body>', `<script src="${assetUrl('assets/landing-runtime-translations.js')}" defer></script></body>`, 'body end (' + locale + ')');
  if (stylesheet) output = rewrite(output, '</head>', `<link rel="stylesheet" href="${assetUrl(stylesheet)}"/></head>`, 'head end (' + locale + ')');
  fs.writeFileSync(`${locale}/index.html`, applyPricing(ogHead(output, locale), locale));
}
await buildStaticLocale('es', esDictionary, { cloneUnchanged: true, nutrition: true, stylesheet: 'assets/landing-es.css' });
for (const locale of ['de', 'it', 'nl']) await buildStaticLocale(locale, staticDictionary(locale));

// Text rendered from a template ("15 days free, then 1,800 MAD, billed once a
// year.") never equals a dictionary key; match it by pattern and regroup the
// number the locale's way.
const grouping = { de: '.', it: '.', nl: '.', es: ' ' };
const escapeRegExp = part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const templatesFor = (locale, dictionary) => Object.entries(dictionary)
  .filter(([key]) => key.includes('{total}'))
  .map(([key, value]) => ['^' + key.split('{total}').map(escapeRegExp).join('([0-9][0-9,]*)') + '$', value, grouping[locale] || ',']);
const templates = Object.fromEntries(Object.entries(dictionaries).map(([locale, dictionary]) => [locale, templatesFor(locale, dictionary)]));
// The browser hands the runtime decoded text (« Pay & scheduling », never
// « Pay &amp; scheduling ») and writes nodeValue as is: a raw key never matched
// and a raw value would show « &amp; ». Decode both, as the static pass does.
const runtimeDictionaries = Object.fromEntries(Object.entries(dictionaries).map(([locale, dictionary]) => [locale,
  Object.fromEntries(Object.entries(dictionary).map(([key, value]) => (key.includes('{total}') ? [key, value] : [normalizeKey(key), decode(value)])))]));
const runtime = `(() => {
  const dictionaries = ${JSON.stringify(runtimeDictionaries)};
  const lang = document.documentElement.lang.split('-')[0];
  const dictionary = dictionaries[lang];
  if (!dictionary) return;
  const templates = (${JSON.stringify(templates)}[lang] || []).map(([pattern, value, group]) => [new RegExp(pattern), value, group]);
  const fromTemplate = text => {
    for (const [pattern, value, group] of templates) {
      const match = text.match(pattern);
      if (match) return value.replace('{total}', match[1].replace(/,/g, group));
    }
  };
  let observer;
  const observerOptions = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'alt', 'placeholder', 'title'] };
  const translate = () => {
    observer?.disconnect();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest('script, style')) continue;
      const text = node.nodeValue.trim();
      const key = text.replace(/\\u00a0/g, ' ');
      const translation = dictionary[key] || fromTemplate(key);
      if (translation && translation !== text) node.nodeValue = node.nodeValue.replace(text, translation);
    }
    const title = document.title.trim();
    if (dictionary[title] && dictionary[title] !== title) document.title = dictionary[title];
    for (const el of document.querySelectorAll('[aria-label], [alt], [placeholder], [title]')) {
      for (const attr of ['aria-label', 'alt', 'placeholder', 'title']) {
        const value = el.getAttribute(attr);
        if (dictionary[value] && dictionary[value] !== value) el.setAttribute(attr, dictionary[value]);
      }
    }
    observer?.observe(document.body, observerOptions);
  };
  const start = () => {
    observer = new MutationObserver(translate);
    translate();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
`;
fs.writeFileSync('assets/landing-runtime-translations.js', runtime);
console.log('Rebuild complete for de, it, nl, es.');

// Last step: the compiled stylesheet no longer @imports Google Fonts; Inter
// Tight is declared from assets/fonts (tools/landing-fonts.mjs). It renames the
// changed sheet with a content hash and updates every page that names it.
selfHostFonts('.');
for (const locale of ['en', 'es', 'de', 'it', 'nl']) polishLocale(locale);

// The stamps come from the sealed manifest, in the source too: this script used to
// bring back the numbers the English export was saved with, so the pages it wrote
// asked for the previous files (24 Dec 2026).
for (const locale of ['en', 'es', 'de', 'it', 'nl']) for (const name of fs.readdirSync(pageDir(locale)).filter(name => /\.(html|txt)$/.test(name))) {
  const file = `${pageDir(locale)}/${name}`, text = fs.readFileSync(file, 'utf8');
  const now = text.replace(/\/(assets\/[\w./-]+)\?v=\d+/g, (all, asset) => (stampManifest[asset] ? assetUrl(asset) : all));
  if (now !== text) fs.writeFileSync(file, now);
}
