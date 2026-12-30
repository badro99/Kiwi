#!/usr/bin/env node
/* La copie d'essai : un Kiwi entier sur cette machine, avec un commerce inventé, qui reste ouvert.
 *
 * Un agent ne tape jamais le code d'un vrai commerce. Ici il peut : le serveur, la base et les
 * écrans sont ceux du produit, mais le commerce, l'équipe et les codes sont fabriqués à chaque
 * lancement. La connexion et le pavé de codes se passent donc à la main, comme chez un client.
 *
 *   npm run shop                        # un restaurant
 *   npm run shop -- --type boutique     # une boutique (ou epicerie, un supermarché ; --plan basic, --port 8794)
 *
 * L'adresse s'affiche. L'e-mail, le mot de passe et les codes sont dans le fichier indiqué
 * (.kiwi/, ignoré par git, lisible par cet utilisateur seul), jamais dans le terminal. Ils
 * n'ouvrent que cette copie et disparaissent avec elle : Ctrl-C, ou toute seule au bout de 4 h.
 *
 * Rien ne sort de la machine : le serveur refuse tout autre nom que localhost et n'a ni base
 * réelle ni secret (tools/kiwi-local-stack.mjs). Un port neuf à chaque fois, donc un navigateur
 * sans caisse appairée ni copie hors ligne d'un essai précédent. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from '../functions/auth/_lib.js';
import { startNight } from './service-night/stack.mjs';
import { ROOT, stockShop } from './shop-world.mjs';

const TYPES = ['restaurant', 'boutique', 'epicerie'], PLANS = ['basic', 'plus', 'pro', 'ultra'];
const option = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : String(process.argv[i + 1] || ''); };
const type = option('type', 'restaurant'), plan = option('plan', 'pro'), port = Number(option('port', process.env.PORT || 0));
if (!TYPES.includes(type) || !PLANS.includes(plan) || !Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`usage : node tools/test-shop.mjs [--type ${TYPES.join('|')}] [--plan ${PLANS.join('|')}] [--port n]`);
  process.exit(2);
}

const night = await startNight({ copy: false, port });
const { label, codes } = stockShop(night, { type, plan });
const password = 'Essai-' + crypto.randomBytes(9).toString('base64url'), sealed = await hashPassword(password);
night.db.prepare('UPDATE accounts SET salt = ?, hash = ? WHERE id = ?').run(sealed.salt, sealed.hash, night.accountId);
const email = night.db.prepare('SELECT email FROM accounts WHERE id = ?').get(night.accountId).email;

const file = path.join(ROOT, '.kiwi', `test-shop-${night.port}.json`);
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify({ base: night.base, shop: label, merchant: night.merchant, type, plan, email, password, codes, database: night.dbFile }, null, 2) + '\n', { mode: 0o600 });
process.once('exit', () => fs.rmSync(file, { force: true }));

console.log(`Copie d'essai ouverte · ${label} · ${type}, ${plan}`);
console.log(`  tableau de bord  ${night.base}/dashboard.html`);
console.log(`  caisse           ${night.base}/kiwi-caisse.html`);
console.log(`  connexion, codes ${path.relative(process.cwd(), file)}`);

const stop = () => { night.stop(); process.exit(0); };
night.child.once('exit', stop);
setTimeout(stop, 4 * 3600e3);
