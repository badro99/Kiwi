/* Le dessin des pages de fond (content/site/topics/) : tarifs, logiciel de
 * caisse au Maroc, facture électronique, outils. Les blocs du site (héros,
 * cartes, étapes, FAQ, appel final) viennent de tools/build-site.mjs ; ici, leur
 * ordre et ce qui n'existe nulle part ailleurs : le tableau des plans, les
 * sources, et les outils (assets/site/tools.js). */
import { TOPICS, TOPIC, topicDates } from '../content/site/topics/manifest.mjs';
import PRICING from '../content/site/topics/pricing.mjs';
import MOROCCO from '../content/site/topics/morocco.mjs';
import PRICE from '../content/site/topics/price.mjs';
import EINVOICING from '../content/site/topics/einvoicing.mjs';
import TOOLS from '../content/site/topics/tools.mjs';
import GUIDES from '../content/site/topics/guides.mjs';
import ABOUT from '../content/site/topics/about.mjs';

export const TOPIC_COPY = { pricing: PRICING, morocco: MOROCCO, price: PRICE, einvoicing: EINVOICING, ...TOOLS, ...GUIDES, about: ABOUT };
export { TOPICS };

/* k : les blocs de build-site.mjs, passés tels quels. */
export function renderTopic(topic, locale, k) {
  const { esc, icon, CHROME, HOME, TRADES, TRADE_COPY, TRADE_TIER, absolute, prices, formatPrice, pricingCopy } = k;
  const t = TOPIC_COPY[topic.id], tc = t[locale], c = CHROME[locale];
  const id = absolute(topic.routes[locale]);
  const hrefOf = (key) => (TOPIC[key] || TRADES.find((x) => x.id === key)).routes[locale];
  const parent = topic.parent ? TOPIC[topic.parent] : null, dates = topicDates(topic);
  const trail = [[c.home, HOME.routes[locale]], ...(topic.guide ? [[c.guides, k.GUIDES_HUB[locale]]] : []), ...(parent ? [[TOPIC_COPY[parent.id][locale].crumb, parent.routes[locale]]] : []), [tc.crumb, topic.routes[locale]]];
  const more = (key, label, cls = 'button--ghost') => `<div class="hero-actions topic-next">${k.arrowButton(hrefOf(key), label, cls)}</div>`;
  let n = 0;
  const section = (s, inner, cls = '') => {
    n += 1;
    return `<section class="section${cls}" aria-labelledby="s${n}-title"><div class="wrap">
        <div class="section-head"><h2 class="title" id="s${n}-title">${esc(s.title)}</h2>${s.lede ? `<p class="lede">${esc(s.lede)}</p>` : ''}</div>
        ${inner}
      </div></section>`;
  };

  const KINDS = {
    pricing: () => k.pricingSection(locale),
    /* Chaque plan reprend le précédent : une fonction est cochée du premier plan
     * qui la nomme jusqu'à Ultra. « Tout Basic » et « Un établissement » ne sont
     * pas des fonctions : la première ligne dit les établissements. */
    compare: (s) => {
      const tiers = pricingCopy[locale].tiers;
      const rows = tiers.flatMap((tier, i) => tier.features.slice(i ? 1 : 0, i < 3 ? -1 : undefined).filter((_, j) => !(i === 3 && j === 0)).map((f) => [f, i]));
      const cell = (on) => `<td>${on ? icon('check') : '<span class="cmp-no" aria-hidden="true"></span>'}<span class="visually-hidden">${esc(on ? s.yes : s.no)}</span></td>`;
      return section(s, `<div class="cmp" tabindex="0" role="region" aria-label="${esc(s.title)}"><table>
          <thead><tr><th scope="col">${esc(s.feature)}</th>${tiers.map((tier, i) => `<th scope="col">${esc(tier.name)}<small>${formatPrice(prices[i].monthly, locale)} ${esc(pricingCopy[locale].currency)}</small></th>`).join('')}</tr></thead>
          <tbody><tr><th scope="row">${esc(s.shops)}</th>${tiers.map((_, i) => `<td>${esc(i < 3 ? s.one : s.many)}</td>`).join('')}</tr>
          ${rows.map(([f, from]) => `<tr><th scope="row">${esc(f)}</th>${tiers.map((_, i) => cell(i >= from)).join('')}</tr>`).join('')}</tbody>
        </table></div>`);
    },
    cards: (s) => section(s, `<ul class="also" data-reveal>${s.items.map(([ic, title, text, claim]) => `<li${claim ? ` data-claim="${esc(claim)}"` : ''}>${icon(ic)}<h3>${esc(title)}</h3><p>${esc(text)}</p></li>`).join('')}</ul>`),
    points: (s) => { n += 1; return `<section class="section" aria-labelledby="s${n}-title"><div class="wrap split topic-split">
        <div class="row-copy"><h2 class="title" id="s${n}-title">${esc(s.title)}</h2><p class="lede">${esc(s.body)}</p></div>
        ${k.points(s.points)}
      </div></section>`; },
    text: (s) => { n += 1; return `<section class="section" aria-labelledby="s${n}-title"><div class="wrap split topic-split">
        <div class="row-copy"><h2 class="title" id="s${n}-title">${esc(s.title)}</h2></div>
        <div class="topic-text">${s.paras.map((p) => `<p>${p}</p>`).join('')}${s.link ? more(...s.link) : ''}</div>
      </div></section>`; },
    /* Un calcul posé : les nombres se lisent de gauche à droite, même en arabe.
     * `words` : un tableau de mots, dont les cases passent à la ligne. */
    table: (s) => {
      const line = (r) => `<tr>${r.map((v, i) => (i ? `<td>${s.words ? esc(v) : `<bdi>${esc(v)}</bdi>`}</td>` : `<th scope="row">${esc(v)}</th>`)).join('')}</tr>`;
      return section(s, `<div class="cmp ${s.words ? 'cmp--words' : 'sums'}" tabindex="0" role="region" aria-label="${esc(s.title)}"><table>
          <thead><tr>${s.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>${s.rows.map(line).join('')}</tbody>${s.foot ? `
          <tfoot>${line(s.foot)}</tfoot>` : ''}
        </table></div>${s.note ? `<p class="muted topic-note">${esc(s.note)}</p>` : ''}`);
    },
    steps: (s) => section(s, `<ol class="day" data-reveal>${s.items.map(([num, title, text]) => `<li><time>${esc(num)}</time><h3>${esc(title)}</h3><p>${esc(text)}</p></li>`).join('')}</ol>`),
    trades: (s) => section(s, `<ul class="topic-trades">${TRADES.map((x) => {
      const tier = TRADE_TIER(x);
      return `<li><a href="${esc(x.routes[locale])}">${icon(x.icon)}<span><b>${esc(TRADE_COPY[x.id][locale].name)}</b><small>${esc(TRADE_COPY[x.id][locale].card)}</small></span><span class="topic-plan">${esc(`Kiwi ${tier.name}`)}<small>${formatPrice(tier.monthly, locale)} ${esc(pricingCopy[locale].currency)}</small></span>${icon('arrow_forward', 'flip')}</a></li>`;
    }).join('')}</ul>`),
    more: (s) => section(s, `<div class="links topic-links"><ul>${s.links.map(([key, label]) => `<li><a href="${esc(hrefOf(key))}">${icon('arrow_forward', 'flip')}${esc(label)}</a></li>`).join('')}</ul></div>`),
    sources: (s) => section(s, `<ol class="topic-sources">${s.items.map(([label, href]) => `<li><a href="${esc(href)}" target="_blank" rel="noreferrer">${esc(label)}</a></li>`).join('')}</ol><p class="muted topic-note">${esc(s.note)}</p>`),
  };

  const page = {
    routes: topic.routes, meta: tc.meta, ogShot: t.shot || (topic.guide && TRADE_COPY[topic.guide].shots.hero) || 'epicerie-caisse', styles: [k.hashed('/assets/site/tools.css')],
    ld: { '@context': 'https://schema.org', '@graph': [
      k.ORG,
      { '@type': topic.id === 'about' ? ['WebPage', 'AboutPage'] : 'WebPage', '@id': `${id}#webpage`, url: id, name: tc.meta.title, description: tc.meta.description, inLanguage: c.language, about: { '@id': topic.id === 'about' ? k.ORG['@id'] : topic.tool ? `${id}#tool` : `${id}#software` }, breadcrumb: { '@id': `${id}#breadcrumb` }, datePublished: dates.published, dateModified: dates.modified },
      { '@type': 'BreadcrumbList', '@id': `${id}#breadcrumb`, itemListElement: trail.map(([name, route], i) => ({ '@type': 'ListItem', position: i + 1, name, item: absolute(route) })) },
      ...(topic.guide ? [{ '@type': 'Article', '@id': `${id}#article`, headline: tc.h1, description: tc.meta.description, inLanguage: c.language, mainEntityOfPage: { '@id': `${id}#webpage` }, author: { '@id': k.ORG['@id'] }, publisher: { '@id': k.ORG['@id'] }, datePublished: dates.published, dateModified: dates.modified }] : []),
      ...(topic.tool ? [{ '@type': 'WebApplication', '@id': `${id}#tool`, name: tc.crumb, url: id, description: tc.meta.description, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', isAccessibleForFree: true, inLanguage: c.language, publisher: { '@id': k.ORG['@id'] }, offers: { '@type': 'Offer', price: '0', priceCurrency: 'MAD' } }] : []),
      k.software(locale, id, tc.meta.description, prices[0].monthly),
      k.faqLd(id, tc.faq),
    ] },
  };
  const crumbs = `<nav class="crumbs" aria-label="${esc(c.breadcrumb)}"><ol>${trail.map(([name, route], i) => (i < trail.length - 1 ? `<li><a href="${esc(route)}">${esc(name)}</a></li>` : `<li aria-current="page">${esc(name)}</li>`)).join('')}</ol></nav>`;
  const offer = c.heroAny.replace('{price}', formatPrice(prices[0].monthly, locale));
  const heroNote = `<p class="hero-note">${esc(offer)}</p>`;
  const actions = `<div class="hero-actions">${k.arrowButton(k.signup('basic'), c.start)}${k.chatButton(k.wa(pricingCopy[locale].demoMessages.demo), c.heroChat, 'button--ghost')}</div>`;
  const cards = tc.items ? `<section class="section topic-tools" aria-label="${esc(tc.crumb)}"><div class="wrap"><ul class="tool-cards" data-reveal>${Object.entries(tc.items).map(([key, [ic, title, text]]) => `<li><a href="${esc(hrefOf(key))}">${icon(ic)}<h2>${esc(title)}</h2><p>${esc(text)}</p><span class="tool-go">${icon('arrow_forward', 'flip')}</span></a></li>`).join('')}</ul></div></section>` : '';

  return `${k.head(locale, page)}
<body>
  ${k.AURA}
  ${k.header(locale, topic.routes, topic.id === 'pricing' ? 'pricing' : topic.guide ? 'guides' : 'topic', false)}
  <main id="main">
    <section class="hero hero--trade hero--topic" aria-labelledby="hero-title">
      <div class="wrap">
        <div class="hero-copy">
          ${crumbs}
          <p class="eyebrow">${esc(tc.eyebrow)}</p>
          <h1 class="display display--trade" id="hero-title">${esc(tc.h1)}</h1>
          <p class="lede">${esc(tc.deck)}</p>
          ${topic.tool || tc.items || topic.guide || topic.id === 'pricing' ? '' : `${actions}${k.tryLink(locale, 'epicerie')}`}
          ${topic.tool || tc.items || topic.guide ? '' : heroNote}
        </div>
      </div>
      ${t.shot ? k.heroVisual(locale, [t.shot, tc.alt], null, k.HOME_COPY[locale].hero.demoLabel) : ''}
    </section>
    ${topic.tool ? toolBlock(topic.tool, locale, tc.ui, k) : ''}${cards}
    ${(tc.sections || []).map((s) => KINDS[s.kind](s)).join('\n    ')}
    ${k.faqBlock(tc.faq, tc.faqTitle, locale)}
    ${k.ctaBlock(locale, { ...tc.cta, body: tc.cta.body.replace('{offer}', offer) }, 'basic')}
  </main>
  ${k.footer(locale)}
  ${k.scripts()}${topic.tool ? `
  <script src="${k.hashed('/assets/site/tools.js')}" defer></script>` : ''}
</body>
</html>
`;
}

/* ── Les outils ────────────────────────────────────────────────────────────
 * Un formulaire, une réponse vivante. Les mots partent dans data-ui : le script
 * ne connaît aucune langue. */
function toolBlock(tool, locale, ui, k) {
  const { esc, icon, prices } = k;
  const field = (name, label, attrs = '', unit = '', hint = '') => `<label class="tf"><span>${esc(label)}</span><span class="tf-in"><input name="${name}" ${attrs}>${unit ? `<b>${esc(unit)}</b>` : ''}</span>${hint ? `<small id="${name}-hint">${esc(hint)}</small>` : ''}</label>`;
  const money = (name, label, unit) => field(name, label, 'type="text" inputmode="decimal" autocomplete="off" dir="ltr" placeholder="0"', unit);
  const pick = (name, label, options) => `<fieldset class="tp"><legend>${esc(label)}</legend><div>${options.map(([value, text, on]) => `<label><input type="radio" name="${name}" value="${value}"${on ? ' checked' : ''}><span>${esc(text)}</span></label>`).join('')}</div></fieldset>`;
  const mad = k.pricingCopy[locale].currency;
  const wrap = (body) => `<section class="section topic-tool" aria-labelledby="hero-title"><div class="wrap">
      <form class="tool" data-tool="${tool}" data-ui='${esc(JSON.stringify(ui))}' data-locale="${locale}" novalidate>${body}</form>
    </div></section>`;
  if (tool === 'ice') return wrap(`${field('ice', ui.label, `type="text" inputmode="numeric" autocomplete="off" spellcheck="false" dir="ltr" maxlength="24" placeholder="000000000000000" aria-describedby="ice-hint"`, '', ui.hint)}
      <div class="ice-parts" dir="ltr" aria-hidden="true">${[9, 4, 2].map((len, i) => `<div><p>${'<span></span>'.repeat(len)}</p><small>${esc(ui.parts[i])}</small></div>`).join('')}</div>
      <p class="tool-say" role="status" aria-live="polite"></p>`);
  if (tool === 'vat') return wrap(`<div class="tool-cols"><div class="tool-in">${money('amount', ui.amount, mad)}
      ${pick('from', ui.from, [['ht', ui.ht, true], ['ttc', ui.ttc]])}
      ${pick('rate', ui.rate, [['20', '20 %', true], ['10', '10 %'], ['other', ui.other]])}
      <div data-custom hidden>${money('custom', ui.custom, '%')}</div></div>
      <dl class="tool-out" aria-live="polite">${ui.out.map((label, i) => `<div${i === 2 ? ' class="is-big"' : ''}><dt>${esc(label)}</dt><dd dir="ltr"><output data-out="${i}">0,00</output> <b>${esc(mad)}</b></dd></div>`).join('')}</dl></div>`);
  if (tool === 'cost') return wrap(`<div class="tool-cols"><div class="tool-in"><h2>${esc(ui.quote)}</h2>
        ${money('upfront', ui.upfront, mad)}${money('hardware', ui.hardware, mad)}${money('monthly', ui.monthly, mad)}${money('upkeep', ui.upkeep, mad)}
        <div class="tf-pair">${money('fee', ui.fee, '%')}${money('sales', ui.sales, mad)}</div>
        <h2>${esc(ui.kiwi)}</h2>
        ${pick('plan', ui.plan, prices.slice(0, 4).map((p, i) => [`${p.monthly}:${p.total || 0}`, k.pricingCopy[locale].tiers[i].name, i === 0]))}
        ${pick('billing', ui.billing, [['year', ui.year, true], ['month', ui.month]])}
        ${money('extra', ui.extra, mad)}</div>
      <div class="tool-out cost-out" aria-live="polite"><p>${esc(ui.total)}</p>
        <dl><div><dt>${esc(ui.theirs)}</dt><dd dir="ltr"><output data-out="theirs">0</output> <b>${esc(mad)}</b></dd><span class="bar"><span data-bar="theirs"></span></span></div>
        <div class="is-kiwi"><dt>Kiwi</dt><dd dir="ltr"><output data-out="kiwi">0</output> <b>${esc(mad)}</b></dd><span class="bar"><span data-bar="kiwi"></span></span></div></dl>
        <p class="tool-say" data-say>${esc(ui.empty)}</p><small>${esc(ui.note)}</small></div></div>`);
  return wrap(`<div class="tool-cols"><div class="tool-in">${field('shop', ui.shop, `type="text" maxlength="60" autocomplete="organization" placeholder="${esc(ui.shopHint)}"`)}
      <label class="tk"><input type="checkbox" name="perCustomer" checked><span>${esc(ui.customer)}</span></label>
      ${pick('rows', ui.rows, [['16', '16'], ['22', '22', true], ['28', '28']])}
      <button class="button" type="submit">${esc(ui.print)} <span class="arrow" aria-hidden="true">${icon('print')}</span></button></div>
      <div class="sheet-wrap"><div class="sheet" data-sheet dir="${locale === 'ar' ? 'rtl' : 'ltr'}"></div></div></div>`);
}
