/* GET /api/directory/logo?slug=  ·  le logo d'une fiche d'annuaire : celui d'un
 * client Kiwi, ou celui qu'une inscription publique a envoyé (directory_logos,
 * déc. 2026).
 * Public comme les pages (functions/_public-pages.js), pour une fiche client
 * approuvée seulement ; le logo est celui que le commerce a déjà donné à Kiwi
 * (pickLogo, ./_directory.js). PNG, JPEG ou WebP uniquement, jamais de SVG ;
 * nosniff et aucune ressource tierce. Sans logo : 404, et la fiche n'affiche
 * pas d'image (clientExtras.logo). Test : tools/directory-logo-test.mjs. */
import { listingBySlug, logoFor, listingLogo } from '../_directory.js';

const notFound = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=300' } });

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB) return notFound();
  try {
    const listing = await listingBySlug(env, new URL(request.url).searchParams.get('slug') || '');
    if (!listing) return notFound();
    const logo = listing.client ? (listing.merchant ? await logoFor(env, listing.merchant) : null) : await listingLogo(env, listing.id);
    if (!logo) return notFound();
    const bin = atob(logo.b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Response(request.method === 'HEAD' ? null : bytes, { status: 200, headers: {
      'Content-Type': logo.mime, 'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'",
    } });
  } catch (_) { return notFound(); }
}
export const onRequestHead = onRequestGet;
