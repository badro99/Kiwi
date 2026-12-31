/* GET /demo · le cadre de la caisse d'essai.
 *
 * Une barre (métier, langue, créer son compte) au-dessus de la caisse, qui vit
 * dans son bac à sable (functions/demo/till.js). Rien n'est posé par-dessus
 * les écrans de la caisse. Test : tools/public-demo-browser-test.mjs. */
const LANGS = ['fr', 'en', 'ar'];
/* Le même plan conseillé que la page métier (content/site/manifest.mjs, tenu par le test). */
export const DEMO_TRADES = { restaurant: 'pro', boutique: 'plus', epicerie: 'basic', maison: 'plus', hotel: 'basic', pressing: 'basic' };

const COPY = {
  fr: {
    title: 'Essayer la caisse Kiwi, sans compte', back: 'Retour au site', trade: 'Métier', lang: 'Langue',
    note: 'Exemple. Rien n’est enregistré.', start: 'Commencer mes 15 jours', wait: 'La caisse s’ouvre…', frame: 'La caisse Kiwi, avec des données d’exemple',
    trades: { restaurant: 'Restaurant', boutique: 'Boutique', epicerie: 'Épicerie', maison: 'Déco et maison', hotel: 'Hôtel et riad', pressing: 'Pressing' },
  },
  en: {
    title: 'Try the Kiwi till, no account needed', back: 'Back to the site', trade: 'Trade', lang: 'Language',
    note: 'Sample data. Nothing is saved.', start: 'Start my 15 days', wait: 'Opening the till…', frame: 'The Kiwi till, with sample data',
    trades: { restaurant: 'Restaurant', boutique: 'Clothing shop', epicerie: 'Grocery', maison: 'Home and decor', hotel: 'Hotel and riad', pressing: 'Dry cleaner' },
  },
  ar: {
    title: 'جرّب كاشير Kiwi بلا حساب', back: 'الرجوع إلى الموقع', trade: 'النشاط', lang: 'اللغة',
    note: 'بيانات للتجربة، لا يُحفظ منها شيء.', start: 'ابدأ تجربتي لـ15 يوما', wait: 'الكاشير يُفتح الآن…', frame: 'كاشير Kiwi ببيانات للتجربة',
    trades: { restaurant: 'مطعم', boutique: 'محل ملابس', epicerie: 'بقالة', maison: 'ديكور ومنزل', hotel: 'فندق ورياض', pressing: 'مصبنة' },
  },
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function demoPage(lang, trade) {
  const c = COPY[lang];
  const option = (value, label, on) => `<option value="${value}"${on ? ' selected' : ''}>${esc(label)}</option>`;
  return `<!doctype html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(c.title)}</title>
  <meta name="robots" content="noindex">
  <meta name="theme-color" content="#000000">
  <link rel="icon" href="/assets/kiwi-favicon-new.svg?v=3" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/fonts/legacy-faces.css">
  <link rel="stylesheet" href="/assets/site/demo.css?v=2">
</head>
<body>
  <header>
    <a class="brand" href="/${lang}/" aria-label="${esc(c.back)}"><img src="/images/kiwi-logo.svg" width="855" height="455" alt="Kiwi"></a>
    <h1>${esc(c.title)}</h1>
    <form method="get" action="/demo">
      <label><span>${esc(c.trade)}</span><select name="trade">${Object.keys(DEMO_TRADES).map((t) => option(t, c.trades[t], t === trade)).join('')}</select></label>
      <label><span>${esc(c.lang)}</span><select name="lang">${[['fr', 'Français'], ['en', 'English'], ['ar', 'العربية']].map(([v, l]) => option(v, l, v === lang)).join('')}</select></label>
    </form>
    <p>${esc(c.note)}</p>
    <a class="start" href="/dashboard.html?plan=${DEMO_TRADES[trade]}&amp;period=monthly" data-track="trial">${esc(c.start)}</a>
  </header>
  <main>
    <p class="wait" role="status"><img src="/images/kiwi-logo.svg" width="855" height="455" alt=""><span>${esc(c.wait)}</span><i aria-hidden="true"></i></p>
    <iframe src="/demo/till?trade=${trade}&amp;lang=${lang}" title="${esc(c.frame)}" allow="fullscreen"></iframe>
  </main>
  <script>document.querySelector('form').addEventListener('change',function(){this.submit()});(function(f){f.className='opening';var show=function(){if(f.className){f.className='';setTimeout(function(){document.querySelector('.wait').hidden=true},400)}};addEventListener('message',function(e){if(e.source===f.contentWindow&&e.data==='kiwi-demo-ready')show()});f.addEventListener('load',function(){setTimeout(show,8000)})})(document.querySelector('iframe'));(function(n){if(n.globalPrivacyControl||n.doNotTrack==='1'||!n.sendBeacon||!/(^|\\.)kiwi-os\\.com$/.test(location.hostname))return;var c=function(e){n.sendBeacon('/api/site-event',JSON.stringify({e:e,p:'/demo'}))};c('view');document.querySelector('.start').addEventListener('click',function(){c('trial')})})(navigator)</script>
</body>
</html>`;
}

export function onRequestGet({ request }) {
  const q = new URL(request.url).searchParams;
  const wanted = q.get('lang') || '';
  const lang = LANGS.includes(wanted) ? wanted : 'fr';
  const asked = q.get('trade') || '';
  const trade = Object.hasOwn(DEMO_TRADES, asked) ? asked : 'restaurant';
  return new Response(demoPage(lang, trade), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex' },
  });
}
