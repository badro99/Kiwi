/* GET /demo/till · la caisse de démonstration, sans compte.
 *
 * La vraie caisse (kiwi-caisse.html, design 2027), ouverte sur ses données de
 * démonstration. Une vraie caisse vit à la même adresse, sur les mêmes
 * tablettes : la démo ne doit donc rien pouvoir lire ni écrire chez elle.
 *
 * L'en-tête `Content-Security-Policy: sandbox`, sans `allow-same-origin`, donne
 * à la page une origine à part (« null ») : ni localStorage, ni cookies, ni
 * service worker, ni base locale de kiwi-os.com. `connect-src` ferme aussi le
 * réseau : aucune requête ne part. C'est le navigateur qui le garantit, pas
 * notre code. KiwiEnv n'autorise la démo hébergée que sous cette origine
 * « null » (assets/kiwi-env.js) : un domaine normal reste sans démo.
 *
 * Le script posé en tête remplace la mémoire du navigateur, interdite ici, par
 * une mémoire qui s'efface en fermant la page.
 * Test : tools/public-demo-browser-test.mjs. */

export const DEMO_CSP = "sandbox allow-scripts allow-modals allow-forms allow-popups allow-popups-to-escape-sandbox; connect-src data: blob:; frame-ancestors 'self'";
const LANGS = new Set(['fr', 'en', 'ar']);
/* Les métiers du site et le module de caisse qui les tient ; null = la caisse
 * restaurant, celle de la page elle-même. */
const TRADES = { restaurant: null, boutique: 'boutique', epicerie: 'epicerie', maison: 'maison', hotel: 'hotel', pressing: 'pressing' };

/* Le visiteur arrive sur une caisse déjà ouverte, sur son métier : ni code, ni
 * fond de caisse à compter. Les fonctions appelées sont celles de la caisse. La page
 * autour (index.js) garde « La caisse s'ouvre… » jusqu'à ce signal : sans lui, on voyait
 * passer un écran noir, un pavé qui demandait un code, puis deux saluts. */
function start(trade) {
  return `<script>(function(){
if(!window.__kiwiPublicDemo)return;
var trade=${JSON.stringify(TRADES[trade])},tries=0;
(function go(){
if(!(window.KiwiPosDispatch&&typeof doOpenService==='function')){if(tries++<200)setTimeout(go,50);return}
doOpenService();
if(trade)window.KiwiPosDispatch.unlockById(trade);
var calm=0;(function ready(){
var greet=document.querySelector('.kiwi-greet');
calm=document.body.classList.contains('is-unlocked')&&!(greet&&greet.classList.contains('is-visible'))?calm+1:0;
if(calm>5)parent.postMessage('kiwi-demo-ready','*');else setTimeout(ready,60);
})();
})();
})();</script>`;
}

/* Les dessins de la feuille d'icônes, par nom : un bac à sable ne peut pas
 * les prendre dans un fichier (assets/kit/core.js › icon). */
export function glyphs(sprite) {
  return Object.fromEntries([...sprite.matchAll(/<symbol id="([a-z0-9_]+)"[^>]*>([\s\S]*?)<\/symbol>/g)].map((m) => [m[1], '<svg viewBox="0 -960 960 960">' + m[2] + '</svg>']));
}

function boot(lang, icons) {
  const start = { 'kiwiSkin2027:till': '1', kiwiLang: lang, kiwiCaisseLang: lang };
  return `<base href="/"><meta name="robots" content="noindex"><script>(function(){
if(self.origin!=='null')return;
window.__kiwiPublicDemo=true;
window.__kiwiIcons=${JSON.stringify(icons).replace(/</g, '\\u003c')};
function memory(seed){var m=new Map(Object.entries(seed||{}));return new Proxy({getItem:function(k){k=String(k);return m.has(k)?m.get(k):null},setItem:function(k,v){m.set(String(k),String(v))},removeItem:function(k){m.delete(String(k))},clear:function(){m.clear()},key:function(i){return Array.from(m.keys())[i]||null}},{get:function(t,k){if(k==='length')return m.size;if(k in t)return t[k];return m.has(k)?m.get(k):undefined},set:function(t,k,v){m.set(String(k),String(v));return true},deleteProperty:function(t,k){m.delete(k);return true},ownKeys:function(){return Array.from(m.keys())},getOwnPropertyDescriptor:function(t,k){return m.has(k)?{value:m.get(k),enumerable:true,configurable:true,writable:true}:undefined}})}
function put(o,k,d){try{Object.defineProperty(o,k,Object.assign({configurable:true},d))}catch(e){}}
put(window,'localStorage',{value:memory(${JSON.stringify(start)})});
put(window,'sessionStorage',{value:memory()});
put(window,'indexedDB',{value:undefined});
put(window,'caches',{value:undefined});
put(document,'cookie',{get:function(){return''},set:function(){}});
var nav=Object.getPrototypeOf(navigator);
['serviceWorker','bluetooth','usb','locks'].forEach(function(k){if(k in nav)try{delete nav[k]}catch(e){}});
})();</script>`;
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const wanted = url.searchParams.get('lang') || '', asked = url.searchParams.get('trade') || '';
  const lang = LANGS.has(wanted) ? wanted : 'fr';
  const trade = Object.hasOwn(TRADES, asked) ? asked : 'restaurant';
  const asset = (path) => env.ASSETS.fetch(new Request(new URL(path, url), { method: 'GET' }));
  const [page, sprite] = await Promise.all([asset('/kiwi-caisse'), asset('/assets/icons/material/sprite.till.svg')]);
  if (!page || !page.ok) return new Response('', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  const icons = sprite && sprite.ok ? glyphs(await sprite.text()) : {};
  const html = (await page.text()).replace(/<head[^>]*>/, (tag) => tag + boot(lang, icons)).replace(/<\/body>(?![\s\S]*<\/body>)/, () => start(trade) + '</body>');
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': DEMO_CSP,
      'Cache-Control': 'public, max-age=300',
      'X-Robots-Tag': 'noindex',
    },
  });
}
