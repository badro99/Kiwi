/* Kiwi AI · le banc d'essai vit le 24 décembre 2026, 11 h 42, quel que soit le jour où on le lance : les routes, les
 * sessions et les commerces d'essai lisent la même heure. L'importer suffit ; `real()` rend l'heure du mur. */
import { NOW } from './world.mjs';
const Wall = Date, gap = NOW - Wall.now();
export const real = () => Wall.now();
globalThis.Date = class extends Wall { constructor(...a) { if (a.length) super(...a); else super(Wall.now() + gap); } static now() { return Wall.now() + gap; } };
