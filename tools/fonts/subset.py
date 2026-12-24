#!/usr/bin/env python3
"""Kiwi · les fontes d'assets/fonts, réduites à ce que Kiwi écrit.

    python3 tools/fonts/subset.py <dossier des originaux> <dossier de sortie>

Les fichiers de Google et d'IBM portaient trois choses que rien n'appelle : les graisses
fines d'Inter Tight et de JetBrains Mono (100 à 399 : aucune feuille ne les demande), les
lettres accentuées que seule une combinaison de signes peut appeler (vietnamien, langues
baltes) et, pour l'arabe, les lettres du sindhi, du pachto ou de l'ourdou. Chaque écran
les téléchargeait à la première visite. Un caractère qui n'est plus dans le fichier
passe à la fonte de l'appareil, qui le connaît toujours.

Ce qui reste est dessiné par les mêmes contours, au même endroit : fontTools retire des
glyphes et la moitié fine de l'axe, il n'en redessine aucun. Deux choses restent du fichier
d'origine : le nom des glyphes et le cadre de la fonte. Sans les noms (table « post » en version
3), Chromium sur Mac pose chaque ligne 0,16 px plus bas, et 50 écrans de référence sur 72 ne se
ressemblaient plus (24 déc. 2026) ; ils pèsent 1 à 3 Ko par fichier. Il faut fontTools (pip install
fonttools brotli). Les originaux sont dans l'historique (avant le 23 déc. 2026).
tools/font-coverage-test.mjs tient les tailles, les caractères et les fonctions."""
import os
import sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

rng = lambda *parts: {c for a, b in parts for c in range(a, b + 1)}
# L'arabe du Maroc : l'alphabet, les voyelles, les deux séries de chiffres, la ponctuation, et les
# lettres ajoutées pour écrire g, p, v et ng (ڭ گ ݢ ݣ پ ڤ ڥ ڨ چ ژ), plus celles que posent les
# claviers persans (ک ی ھ). Les formes de présentation suivent : un vieux logiciel de caisse
# exporte encore ses libellés ainsi, et elles désignent les mêmes dessins.
ARABIC = rng((0x60C, 0x60D), (0x610, 0x61C), (0x61F, 0x61F), (0x621, 0x658), (0x660, 0x66D), (0x670, 0x671), (0x6D4, 0x6D4), (0x6F0, 0x6F9), (0xFE70, 0xFEFF)) \
    | {0x67E, 0x686, 0x698, 0x6A4, 0x6A5, 0x6A7, 0x6A8, 0x6A9, 0x6AD, 0x6AF, 0x6BE, 0x6C0, 0x6CC, 0x762, 0x763} \
    | rng((0xFB56, 0xFB59), (0xFB6A, 0xFB6D), (0xFB7A, 0xFB7D), (0xFB8A, 0xFB8B), (0xFB8E, 0xFB95), (0xFBAA, 0xFBAD), (0xFBD3, 0xFBD6), (0xFBFC, 0xFBFF), (0xFDF2, 0xFDF2), (0xFDFA, 0xFDFD)) \
    | {0x0, 0xD, 0x20, 0xA0, 0x2010}
LATIN = ['kern', 'calt', 'tnum', 'pnum', 'frac', 'numr', 'dnom', 'locl']
FILES = {
    'inter-tight-latin.woff2': dict(axis=(400, 400, 900), features=LATIN),
    'inter-tight-latin-ext.woff2': dict(axis=(400, 400, 900), features=LATIN + ['ccmp', 'mark']),
    'jetbrains-mono-latin.woff2': dict(axis=(400, 400, 800), features=['calt', 'frac', 'locl']),
    **{f'plex-arabic-{w}.woff2': dict(chars=ARABIC, features=['*']) for w in (400, 500, 600, 700)},
}


def whole(font):
    """fontTools lit `gvar` à la demande : tout lire avant de renommer ou de retirer un glyphe."""
    if 'gvar' in font:
        held = font['gvar'].variations
        known = set(held)
        font['gvar'].variations = {g: (list(held[g]) if g in known else []) for g in font.getGlyphOrder()}


def cut(src, out, axis=None, chars=None, features=('*',)):
    font = TTFont(src, lazy=False, recalcBBoxes=False)
    keep = set(font.getBestCmap()) & (chars or set(font.getBestCmap()))
    whole(font)
    if axis:
        font = instancer.instantiateVariableFont(font, {'wght': axis})
        whole(font)
    options = subset.Options()
    options.flavor, options.layout_features = 'woff2', list(features)
    options.name_IDs, options.notdef_outline, options.hinting = [1, 2, 4, 6, 13, 14], True, True
    options.glyph_names = True
    job = subset.Subsetter(options)
    job.populate(unicodes=keep)
    job.subset(font)
    font.flavor = 'woff2'
    font.save(out)
    return os.path.getsize(src), os.path.getsize(out), len(keep)


if __name__ == '__main__':
    source, target = sys.argv[1:3]
    os.makedirs(target, exist_ok=True)
    for name, how in FILES.items():
        if len(sys.argv) > 3 and name not in sys.argv[3:]:
            continue
        before, after, count = cut(os.path.join(source, name), os.path.join(target, name), **how)
        print(f'{name}: {before} -> {after} octets, {count} caractères')
